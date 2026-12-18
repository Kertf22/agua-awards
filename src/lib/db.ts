import { Pool } from "pg";
import type {
  Category,
  Database,
  Nominee,
  NomineeKind,
} from "./types";
import { seedDatabase } from "./seed";

/**
 * Banco: Neon Postgres via DATABASE_URL (pooler).
 * Schema é aplicado na primeira leitura (CREATE TABLE IF NOT EXISTS).
 * O seed entra só quando as tabelas são criadas pela primeira vez —
 * apagar todas as linhas depois disso mantém o banco vazio.
 * Para recriar o seed: DROP TABLE categories, nominees.
 * Ver db/schema.sql.
 */

type CategoryRow = {
  id: string;
  slug: string;
  name: string;
  description: string;
  emoji: string;
  created_at: Date;
};

type NomineeRow = {
  id: string;
  category_id: string;
  title: string;
  author: string;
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
    if (!connectionString) {
      throw new Error(
        "DATABASE_URL não definida. Copie .env.example para .env.local e preencha com a conexão do Neon.",
      );
    }
    globalForPool.__aguaAwardsPool = new Pool({
      connectionString,
      max: 5,
    });
  }
  return globalForPool.__aguaAwardsPool;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS categories (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  emoji       TEXT NOT NULL DEFAULT '🏆',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS nominees (
  id          TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  author      TEXT NOT NULL DEFAULT 'Anônimo',
  image_url   TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('gif', 'image')),
  votes       INT NOT NULL DEFAULT 0 CHECK (votes >= 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nominees_category_idx ON nominees (category_id);
CREATE INDEX IF NOT EXISTS nominees_votes_idx ON nominees (votes DESC);
`;

export function ensureDatabase(): Promise<void> {
  if (!globalForPool.__aguaAwardsReady) {
    globalForPool.__aguaAwardsReady = (async () => {
      const pool = getPool();
      // Seed só na criação das tabelas: banco vazio de propósito
      // (ex.: após TRUNCATE) continua vazio, não ressuscita o seed.
      const { rows: existing } = await pool.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public'
           AND table_name IN ('categories', 'nominees')`,
      );
      const tablesExisted = existing.length > 0;
      await pool.query(SCHEMA_SQL);
      if (tablesExisted) return;

      const seed = seedDatabase();
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        for (const c of seed.categories) {
          await client.query(
            `INSERT INTO categories (id, slug, name, description, emoji, created_at)
             VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
            [c.id, c.slug, c.name, c.description, c.emoji, c.createdAt],
          );
        }
        for (const n of seed.nominees) {
          await client.query(
            `INSERT INTO nominees (id, category_id, title, author, image_url, kind, votes, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
            [
              n.id,
              n.categoryId,
              n.title,
              n.author,
              n.imageUrl,
              n.kind,
              n.votes,
              n.createdAt,
            ],
          );
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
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
    description: row.description,
    emoji: row.emoji,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function toNominee(row: NomineeRow): Nominee {
  return {
    id: row.id,
    categoryId: row.category_id,
    title: row.title,
    author: row.author,
    imageUrl: row.image_url,
    kind: row.kind,
    votes: row.votes,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function readDatabase(): Promise<Database> {
  await ensureDatabase();
  const pool = getPool();
  const [categories, nominees] = await Promise.all([
    pool.query<CategoryRow>(
      "SELECT * FROM categories ORDER BY created_at ASC, slug ASC",
    ),
    pool.query<NomineeRow>(
      "SELECT * FROM nominees ORDER BY created_at ASC, title ASC",
    ),
  ]);
  return {
    categories: categories.rows.map(toCategory),
    nominees: nominees.rows.map(toNominee),
  };
}

export async function getNomineeById(id: string): Promise<Nominee | null> {
  await ensureDatabase();
  const { rows } = await getPool().query<NomineeRow>(
    "SELECT * FROM nominees WHERE id = $1",
    [id],
  );
  return rows[0] ? toNominee(rows[0]) : null;
}

export async function getCategoryById(id: string): Promise<Category | null> {
  await ensureDatabase();
  const { rows } = await getPool().query<CategoryRow>(
    "SELECT * FROM categories WHERE id = $1",
    [id],
  );
  return rows[0] ? toCategory(rows[0]) : null;
}

export async function listCategorySlugs(): Promise<string[]> {
  await ensureDatabase();
  const { rows } = await getPool().query<{ slug: string }>(
    "SELECT slug FROM categories",
  );
  return rows.map((r) => r.slug);
}

export async function insertCategory(category: Category): Promise<void> {
  await ensureDatabase();
  await getPool().query(
    `INSERT INTO categories (id, slug, name, description, emoji, created_at)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      category.id,
      category.slug,
      category.name,
      category.description,
      category.emoji,
      category.createdAt,
    ],
  );
}

export async function insertNominee(nominee: Nominee): Promise<void> {
  await ensureDatabase();
  await getPool().query(
    `INSERT INTO nominees (id, category_id, title, author, image_url, kind, votes, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      nominee.id,
      nominee.categoryId,
      nominee.title,
      nominee.author,
      nominee.imageUrl,
      nominee.kind,
      nominee.votes,
      nominee.createdAt,
    ],
  );
}

/**
 * Aplica 1 voto (transação): decrementa o voto anterior da mesma categoria,
 * se houver, e incrementa o novo. Retorna a categoria da figurinha votada.
 */
export async function applyVote({
  nomineeId,
  previousNomineeId,
}: {
  nomineeId: string;
  previousNomineeId?: string | null;
}): Promise<{ categoryId: string } | null> {
  await ensureDatabase();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<NomineeRow>(
      "SELECT * FROM nominees WHERE id = $1 FOR UPDATE",
      [nomineeId],
    );
    if (!rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }
    if (previousNomineeId && previousNomineeId !== nomineeId) {
      await client.query(
        "UPDATE nominees SET votes = GREATEST(votes - 1, 0) WHERE id = $1",
        [previousNomineeId],
      );
    }
    await client.query(
      "UPDATE nominees SET votes = votes + 1 WHERE id = $1",
      [nomineeId],
    );
    await client.query("COMMIT");
    return { categoryId: rows[0].category_id };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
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
