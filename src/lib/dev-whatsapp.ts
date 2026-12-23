import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { slugify, uniqueSlug } from "./db";
import { isDevDatabase } from "./dev-database";
import { SOUND_STICKER_IMAGE_BYTES, STICKER_AUDIO_BYTES, type DevSubmission, type DevSubmissionResult } from "./dev-submission";
import { nominationImageType, stickerAudioType } from "./nomination-image";
import { cleanCategoryName, participationError } from "./participation";
import { MAX_NOMINEE_IMAGE_UPLOAD_BYTES } from "./types";

export function devWhatsAppEnabled() {
  return isDevDatabase() && Boolean(process.env.MCP_DEV_WRITE_TOKEN?.trim()) &&
    process.env.MCP_DEV_WRITE_TOKEN !== process.env.MCP_ACCESS_TOKEN;
}

function reject(message: string): DevSubmissionResult {
  return { status: "rejected", message };
}

async function insertSubmission(client: PoolClient, submission: DevSubmission): Promise<DevSubmissionResult> {
  const { requestId, name, phone } = submission.input;
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 2))", [requestId]);
  const prior = await client.query("SELECT 1 FROM dev_whatsapp_receipts WHERE request_id=$1", [requestId]);
  if (prior.rowCount) return { status: "replayed", message: "Este pedido já foi processado." };
  const season = await client.query<{ id: string }>("SELECT id FROM seasons WHERE active FOR SHARE");
  if (!season.rowCount) return reject("Sem temporada ativa.");
  const seasonId = season.rows[0].id;
  // A phone typed into the site is not proof of ownership. Never take over that account.
  const participant = await client.query<{ id: string }>(`INSERT INTO users(id, phone, name, name_key)
    VALUES ($1,$2,$3,$4) ON CONFLICT (phone) DO UPDATE SET name=excluded.name, name_key=excluded.name_key
    WHERE users.id LIKE 'wa-dev:%' RETURNING id`, [`wa-dev:${randomUUID()}`, phone, name, name.toLocaleLowerCase("pt-BR")]);
  if (!participant.rowCount) return reject("Este telefone já tem cadastro no site. A organização precisa verificar o vínculo.");
  const userId = participant.rows[0].id;
  const entryId = randomUUID();
  let message: string;
  if (submission.operation === "create_category") {
    const { categoryName, nomineeType, emoji = "🏆" } = submission.input;
    if (!cleanCategoryName(categoryName)) return reject("Use letras ou números no nome da categoria.");
    const slugs = await client.query<{ slug: string }>("SELECT slug FROM categories WHERE season_id=$1", [seasonId]);
    const slug = uniqueSlug(slugify(categoryName), slugs.rows.map(row => row.slug));
    await client.query(`INSERT INTO categories(id, season_id, slug, name, nominee_type, created_by, emoji)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`, [entryId, seasonId, slug, categoryName, nomineeType, userId, emoji]);
    message = `Categoria criada: ${emoji} ${categoryName}.`;
  } else {
    const { categoryId, title, caption, content } = submission.input;
    const category = await client.query<{ name: string }>(`SELECT name FROM categories
      WHERE id=$1 AND season_id=$2 AND nominee_type=$3 FOR SHARE`, [categoryId, seasonId, content.type]);
    if (!category.rowCount) return reject("Categoria indisponível ou tipo incompatível. Confira !agua categorias.");
    const bytes = content.type !== "text" && content.base64 ? Buffer.from(content.base64, "base64") : null;
    const audio = content.type === "image" && content.audio ? Buffer.from(content.audio, "base64") : null;
    const mime = bytes && nominationImageType(bytes, audio ? SOUND_STICKER_IMAGE_BYTES : MAX_NOMINEE_IMAGE_UPLOAD_BYTES);
    const audioMime = audio && stickerAudioType(audio);
    if (audio && (audio.length > STICKER_AUDIO_BYTES || !audioMime || mime !== "image/webp")) {
      return reject("Envie uma figurinha WebP de até 16 MB com áudio Ogg Opus ou M4A de até 1 MB.");
    }
    if (bytes && !mime) return reject("Envie JPEG, PNG ou WebP de até 4 MB.");
    const normalized = title.normalize("NFC").toLowerCase().replace(/\s+/gu, " ");
    const digest = createHash("sha256").update(content.type === "image" && bytes ? bytes : normalized);
    if (audio) digest.update(audio);
    const hash = digest.digest("hex");
    if (content.type !== "image") {
      const existing = await client.query(`SELECT 1 FROM nominees WHERE category_id=$1
        AND lower(regexp_replace(normalize(trim(title), NFC), '\\s+', ' ', 'g'))=$2 LIMIT 1`, [categoryId, normalized]);
      if (existing.rowCount) return reject("Essa indicação já existe na categoria.");
    }
    await client.query(`INSERT INTO nominees(id, category_id, title, author, said_by, image_url, kind, created_by, dev_content_hash, caption)
      VALUES ($1,$2,$3,$4,$5,$6,'image',$7,$8,$9)`, [entryId, categoryId, title, name,
      content.type === "text" ? content.saidBy : null, bytes ? `/api/dev-media/${entryId}${audio ? "?sound=1" : ""}` : "", userId, hash, caption ?? null]);
    if (bytes) await client.query("INSERT INTO dev_whatsapp_media(nominee_id,mime,body,audio_mime,audio) VALUES ($1,$2,$3,$4,$5)", [entryId, mime, bytes, audioMime, audio]);
    message = `Indicação cadastrada em ${category.rows[0].name}.`;
  }
  await client.query(`INSERT INTO dev_whatsapp_receipts(request_id, participant_id, operation, entry_id)
    VALUES ($1,$2,$3,$4)`, [requestId, userId, submission.operation, entryId]);
  return { status: "created", message };
}

/** Guard the actual connection, not just the URL: Next dev can reuse pools during hot reload. */
export async function submitDevWhatsApp(pool: Pool, submission: DevSubmission): Promise<DevSubmissionResult> {
  if (!devWhatsAppEnabled()) return reject("Escrita DEV desativada.");
  const client = await pool.connect();
  let finished = false;
  try {
    await client.query("BEGIN");
    const check = await client.query("SELECT 1 WHERE current_database()='testing'");
    const result = check.rowCount ? await insertSubmission(client, submission) : reject("Banco diferente de testing.");
    await client.query(result.status === "created" ? "COMMIT" : "ROLLBACK");
    finished = true;
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    finished = true;
    if (error instanceof Error && "constraint" in error && error.constraint === "dev_nominee_content_idx") {
      return reject("Essa indicação já existe na categoria.");
    }
    const message = participationError(error);
    if (message) return reject(message);
    throw error;
  } finally {
    client.release(!finished);
  }
}
