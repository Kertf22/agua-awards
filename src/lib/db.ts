import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Pool, type PoolClient } from "pg";
import { isDevPreviewDatabase } from "./dev-database";
import { cleanCategoryName } from "./participation";
import type {
  Category,
  Database,
  Nominee,
  NomineeKind,
  NomineeType,
} from "./types";

/** Banco Neon Postgres. Categorias e indicações são limitadas à temporada ativa. */

type CategoryRow = {
  id: string;
  slug: string;
  name: string;
  clean_name?: string;
  description: string;
  emoji: string;
  nominee_type: NomineeType;
  created_at: Date;
};

type NomineeRow = {
  id: string;
  category_id: string;
  title: string;
  author: string;
  caption: string | null;
  said_by: string | null;
  image_url: string;
  kind: NomineeKind;
  votes: number;
  created_at: Date;
};

const globalForPool = globalThis as typeof globalThis & {
  __aguaAwardsPool?: Pool;
  __aguaAwardsReady?: Promise<void>;
};

export function getPool(): Pool {
  if (!globalForPool.__aguaAwardsPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL não definida.");
    // A Vercel herda a URL geral de Preview se faltar a variável da branch.
    if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "dev" && !isDevPreviewDatabase()) {
      throw new Error("Preview dev exige o banco testing e DEV_PREVIEW_ENABLED=1.");
    }
    globalForPool.__aguaAwardsPool = new Pool({
      connectionString,
      max: 5,
    });
  }
  return globalForPool.__aguaAwardsPool;
}

export function ensureDatabase(): Promise<void> {
  if (!globalForPool.__aguaAwardsReady) {
    globalForPool.__aguaAwardsReady = (async () => {
      const pool = getPool();
      // Um banco novo começa com uma temporada vazia.
      const { rows: existing } = await pool.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public'
           AND table_name IN ('categories', 'nominees')`,
      );
      const tablesExisted = existing.length > 0;
      const schema = await readFile(join(process.cwd(), "db/schema.sql"), "utf8");
      await pool.query(schema);
      if (tablesExisted) return;
      await pool.query(`INSERT INTO seasons (id, name, active, results_at) VALUES ('initial', EXTRACT(YEAR FROM CURRENT_DATE)::int::text, true, '2026-12-31T22:30:00-03:00') ON CONFLICT DO NOTHING`);


    })().catch((error) => {
      // permite tentar de novo na próxima leitura se a conexão falhar
      globalForPool.__aguaAwardsReady = undefined;
      throw error;
    });
  }
  return globalForPool.__aguaAwardsReady;
}

function toCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    cleanName: row.clean_name ?? cleanCategoryName(row.name),
    description: row.description,
    emoji: row.emoji,
    nomineeType: row.nominee_type,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function toNominee(row: NomineeRow): Nominee {
  // WhatsApp supplies a placeholder title for media, including older submissions.
  const automaticTitle = /^\/api\/(dev|whatsapp)-media\//.test(row.image_url) &&
    (row.title === "Figurinha do WhatsApp" || row.title === "Imagem do WhatsApp");
  const title = automaticTitle ? row.caption?.trim() || row.title.replace(" do WhatsApp", "") : row.title;
  return {
    id: row.id,
    categoryId: row.category_id,
    title,
    author: row.author,
    caption: automaticTitle ? undefined : row.caption ?? undefined,
    saidBy: row.said_by ?? undefined,
    imageUrl: row.image_url,
    kind: row.kind,
    votes: row.votes,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function readDatabase(): Promise<Database & { resultsAt: Date | null; resultsVisible: boolean }> {
  await ensureDatabase();
  return readActiveSeason(getPool());
}

/** A nomination needs only the active category list, never the media or votes. */
export async function readMcpCategories() {
  const { rows } = await getPool().query<CategoryRow>(
    "SELECT * FROM categories WHERE season_id=(SELECT id FROM seasons WHERE active) ORDER BY created_at, slug",
  );
  return rows.map(toCategory);
}

/** Real scores even before the reveal date: callers must check admin access. */
export async function readDatabaseWithResults() {
  await ensureDatabase();
  return readActiveSeason(getPool(), true);
}

/** MCP reads require an existing schema and must never run initialization or migrations. */
export async function readMcpSeason() {
  const client = await getPool().connect();
  let completed = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const season = await readActiveSeason(client);
    await client.query("COMMIT");
    completed = true;
    return season;
  } finally {
    // Discard a connection with an unfinished transaction rather than reusing it.
    client.release(!completed);
  }
}

async function readActiveSeason(pool: Pick<PoolClient, "query">, revealVotes = false) {
  const { rows: [season] } = await pool.query<{ id: string; results_at: Date | null; results_visible: boolean }>(
    "SELECT id, results_at, COALESCE(results_at <= now(), false) AS results_visible FROM seasons WHERE active",
  );
  const resultsVisible = season?.results_visible ?? false;
  const categories = await pool.query<CategoryRow>(
    "SELECT * FROM categories WHERE season_id = $1 ORDER BY created_at ASC, slug ASC", [season?.id],
  );
  const nominees = await pool.query<NomineeRow>(
    "SELECT * FROM nominees WHERE category_id IN (SELECT id FROM categories WHERE season_id = $1) ORDER BY created_at ASC, title ASC", [season?.id],
  );
  return {
    resultsAt: season?.results_at ?? null,
    resultsVisible,
    categories: categories.rows.map(toCategory),
    nominees: nominees.rows.map(row => toNominee(resultsVisible || revealVotes ? row : { ...row, votes: 0 })),
  };
}

export async function getNomineeById(id: string): Promise<Nominee | null> {
  await ensureDatabase();
  const { rows } = await getPool().query<NomineeRow>(
    "SELECT * FROM nominees WHERE id = $1 AND category_id IN (SELECT id FROM categories WHERE season_id = (SELECT id FROM seasons WHERE active))",
    [id],
  );
  return rows[0] ? toNominee(rows[0]) : null;
}

export async function getCategoryById(id: string): Promise<Category | null> {
  await ensureDatabase();
  const { rows } = await getPool().query<CategoryRow>(
    "SELECT * FROM categories WHERE id = $1 AND season_id = (SELECT id FROM seasons WHERE active)",
    [id],
  );
  return rows[0] ? toCategory(rows[0]) : null;
}

export async function listCategorySlugs(): Promise<string[]> {
  await ensureDatabase();
  const { rows } = await getPool().query<{ slug: string }>(
    "SELECT slug FROM categories WHERE season_id = (SELECT id FROM seasons WHERE active)",
  );
  return rows.map((r) => r.slug);
}

export async function insertCategory(category: Category, userId: string): Promise<void> {
  await ensureDatabase();
  await getPool().query(
    `INSERT INTO categories (id, slug, name, description, emoji, created_at, season_id, created_by, nominee_type)
     VALUES ($1,$2,$3,$4,$5,$6, (SELECT id FROM seasons WHERE active), $7, $8)`,
    [
      category.id,
      category.slug,
      category.name,
      category.description,
      category.emoji,
      category.createdAt,
      userId,
      category.nomineeType,
    ],
  );
}

export async function insertNominee(nominee: Nominee, userId: string, nomineeType: NomineeType): Promise<boolean> {
  await ensureDatabase();
  const { rowCount } = await getPool().query(
    `INSERT INTO nominees (id, category_id, title, author, image_url, kind, votes, created_at, created_by, said_by, caption)
     SELECT $1, id, $3, $4, $5, $6, $7, $8, $9, $11, $12 FROM categories
     WHERE id = $2 AND nominee_type = $10 AND season_id = (SELECT id FROM seasons WHERE active)
     FOR SHARE`,
    [
      nominee.id,
      nominee.categoryId,
      nominee.title,
      nominee.author,
      nominee.imageUrl,
      nominee.kind,
      nominee.votes,
      nominee.createdAt,
      userId,
      nomineeType,
      nominee.saidBy ?? null,
      nominee.caption ?? null,
    ],
  );
  return rowCount === 1;
}

/** Registra ou altera a nota de uma indicação. */
export async function applyVote(nomineeId: string, userId: string, score: number): Promise<"ok" | "missing"> {
  await ensureDatabase();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [userId]);
    const { rows } = await client.query<{ category_id: string }>(
      "SELECT category_id FROM nominees WHERE id=$1 AND category_id IN (SELECT id FROM categories WHERE season_id=(SELECT id FROM seasons WHERE active)) FOR UPDATE", [nomineeId]);
    if (!rows[0]) { await client.query("ROLLBACK"); return "missing"; }
    const previous = await client.query<{ score: number }>("SELECT score FROM user_votes WHERE user_id=$1 AND nominee_id=$2", [userId, nomineeId]);
    await client.query("INSERT INTO user_votes (user_id, category_id, nominee_id, score) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id, nominee_id) DO UPDATE SET score=EXCLUDED.score", [userId, rows[0].category_id, nomineeId, score]);
    await client.query("UPDATE nominees SET votes=votes+$2 WHERE id=$1", [nomineeId, score - (previous.rows[0]?.score ?? 0)]);
    await client.query("COMMIT");
    return "ok";
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
}

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function uniqueSlug(base: string, taken: string[]): string {
  const stem = base || "categoria";
  if (!taken.includes(stem)) return stem;
  let n = 2;
  while (taken.includes(`${stem}-${n}`)) n += 1;
  return `${stem}-${n}`;
}

export function detectKind(imageUrl: string): "gif" | "image" {
  // Upload de arquivo é gravado como data URL (ex.: "data:image/gif;base64,…")
  if (imageUrl.startsWith("data:image/gif")) return "gif";
  try {
    const pathname = new URL(imageUrl).pathname.toLowerCase();
    return pathname.endsWith(".gif") ? "gif" : "image";
  } catch {
    return "image";
  }
}

/** Ordena por votos (desempate: mais antiga primeiro). Não muta o array. */
export function rankNominees<T extends { votes: number; createdAt: string }>(
  nominees: T[],
): T[] {
  return [...nominees].sort(
    (a, b) => b.votes - a.votes || a.createdAt.localeCompare(b.createdAt),
  );
}
