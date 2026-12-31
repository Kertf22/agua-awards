import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { slugify, uniqueSlug } from "./db.ts";
import { isDevDatabase } from "./dev-database.ts";
import { SOUND_STICKER_IMAGE_BYTES, STICKER_AUDIO_BYTES, type DevSubmission, type DevSubmissionResult } from "./dev-submission.ts";
import { nominationImageType, stickerAudioType } from "./nomination-image.ts";
import { cleanCategoryName, participationError, submissionsClosed } from "./participation.ts";
import { MAX_NOMINEE_IMAGE_UPLOAD_BYTES } from "./types.ts";

export function devWhatsAppEnabled() {
  return isDevDatabase() && Boolean(process.env.MCP_DEV_WRITE_TOKEN?.trim()) &&
    process.env.MCP_DEV_WRITE_TOKEN !== process.env.MCP_ACCESS_TOKEN;
}

function reject(message: string): DevSubmissionResult {
  return { status: "rejected", message };
}

/** Match the Brazilian mobile format used by production login, never a WhatsApp LID. */
export function productionWhatsAppPhone(phone: string) {
  return phone.replace(/^(\+55[1-9]\d)([6-9]\d{7})$/, (_, area, number) => `${area}9${number}`);
}

/** Enroll verified group members without granting access. Empty name_key marks a pending profile. */
export async function enrollProductionRoster(pool: Pick<PoolClient, "query">, members: ReadonlyMap<string, string>) {
  const phones = [...members.keys()];
  const labels = [...members.values()];
  await pool.query(`INSERT INTO users(phone,name,name_key,id)
    SELECT phone, COALESCE(NULLIF(label,''),'Participante'), label_key, id
    FROM unnest($1::text[], $2::text[], $3::text[], $4::text[]) AS roster(phone,label,label_key,id)
    WHERE current_database()='neondb'
    ON CONFLICT (phone) DO UPDATE SET name=excluded.name, name_key=excluded.name_key
      WHERE users.id LIKE 'wa:%' AND users.name_key='' AND excluded.name_key<>''`,
    [phones, labels, labels.map(name => name.toLocaleLowerCase("pt-BR")), phones.map(() => `wa:${randomUUID()}`)]);
  const profiles = await pool.query<{ phone: string; name: string }>(`SELECT phone, CASE WHEN name_key='' THEN '' ELSE name END AS name
    FROM users WHERE current_database()='neondb' AND phone=ANY($1::text[])`, [phones]);
  return new Map(profiles.rows.map(row => [row.phone, row.name]));
}

/** Only a message from the verified main group supplies the phone. Never change an existing web profile or issue a session. */
export async function registerProductionParticipant(client: Pick<PoolClient, "query">, phone: string, name: string) {
  if (!/^\+[1-9]\d{7,14}$/.test(phone) || !name.trim() || name.length > 60) throw new Error("Perfil inválido.");
  const mobile = productionWhatsAppPhone(phone);
  const values = [mobile, name, name.toLocaleLowerCase("pt-BR"), `wa:${randomUUID()}`];
  await client.query(`INSERT INTO users(phone,name,name_key,id)
    SELECT $1,$2,$3,$4 WHERE current_database()='neondb'
    ON CONFLICT (phone) DO UPDATE SET name=excluded.name, name_key=excluded.name_key
    WHERE users.id LIKE 'wa:%' AND users.name_key=''`, values);
  const { rows } = await client.query<{id: string}>(`SELECT id FROM users WHERE phone=$1 AND current_database()='neondb'`, [mobile]);
  if (!rows[0]) throw new Error("Não foi possível confirmar o cadastro em produção.");
  return rows[0].id;
}

async function insertSubmission(client: PoolClient, submission: DevSubmission, production: boolean): Promise<DevSubmissionResult> {
  const receipts = production ? "whatsapp_receipts" : "dev_whatsapp_receipts";
  const { requestId, name, phone } = submission.input;
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 2))", [requestId]);
  const prior = await client.query(`SELECT 1 FROM ${receipts} WHERE request_id=$1`, [requestId]);
  if (prior.rowCount) return { status: "replayed", message: "Este pedido já foi processado." };
  const season = await client.query<{ id: string; closed: boolean | null }>(
    "SELECT id, results_at <= clock_timestamp() AS closed FROM seasons WHERE active FOR SHARE",
  );
  if (!season.rowCount) return reject("Sem temporada ativa.");
  const seasonId = season.rows[0].id;
  if (submission.operation === "list_own_nominees") {
    const selected = submission.input.originalRequestId;
    const { rows } = await client.query<{ requestId: string; category: string; title: string; body: Buffer | null }>(
      `SELECT r.request_id AS "requestId", c.name AS category,
        CASE WHEN c.nominee_type IN ('image','audio') THEN coalesce(nullif(n.caption,''),n.title)
          ELSE concat_ws(' — ',n.title,nullif(n.caption,'')) END AS title, m.body
       FROM ${receipts} r JOIN nominees n ON n.id=r.entry_id AND n.created_by=r.participant_id
       JOIN users u ON u.id=r.participant_id JOIN categories c ON c.id=n.category_id
       LEFT JOIN ${production ? "whatsapp_media" : "dev_whatsapp_media"} m
         ON $3::text IS NOT NULL AND m.nominee_id=n.id AND c.nominee_type='image'
       WHERE r.operation='create_nominee' AND u.phone=$1 AND c.season_id=$2
         AND ($3::text IS NULL OR r.request_id=$3)
       ORDER BY n.created_at DESC,n.id`, [production ? productionWhatsAppPhone(phone) : phone, seasonId, selected ?? null]);
    let preview;
    if (rows[0]?.body) {
      const { default: sharp } = await import("sharp");
      const image = await sharp(rows[0].body).rotate().resize(640, 640, { fit: "inside", withoutEnlargement: true })
        .flatten({ background: "white" }).jpeg().toBuffer().catch(() => null);
      if (!image) return reject("Não consegui mostrar a imagem. Nenhuma indicação foi removida.");
      preview = image.toString("base64");
    }
    return { status: "listed", message: "", items: rows.map(({ requestId, category, title }) => ({ requestId, category, title })), preview };
  }
  if (season.rows[0].closed) return reject(submissionsClosed);
  if (submission.operation === "remove_nominee" || submission.operation === "edit_nominee") {
    // Keep the creation receipt so replaying the original message cannot recreate the nominee.
    const target = await client.query<{ id: string; category: string; votes: number; participant: string; category_id: string; media: boolean }>(`SELECT n.id,c.name AS category,n.votes,r.participant_id AS participant,n.category_id,n.image_url <> '' AND c.nominee_type <> 'person' AS media
      FROM ${receipts} r JOIN nominees n ON n.id=r.entry_id AND n.created_by=r.participant_id
      JOIN users u ON u.id=r.participant_id JOIN categories c ON c.id=n.category_id
      WHERE r.request_id=$1 AND r.operation='create_nominee' AND u.phone=$2 AND c.season_id=$3
      FOR UPDATE OF n FOR SHARE OF c,u`, [submission.input.originalRequestId, production ? productionWhatsAppPhone(phone) : phone, seasonId]);
    const nominee = target.rows[0];
    if (!nominee) return reject("Não encontrei uma indicação sua nessa mensagem na temporada ativa.");
    if (nominee.votes || (await client.query("SELECT 1 FROM user_votes WHERE nominee_id=$1 UNION ALL SELECT 1 FROM podium_votes WHERE nominee_id=$1 LIMIT 1", [nominee.id])).rowCount) {
      return reject("Essa indicação já recebeu votos. Fale com a organização.");
    }
    if (submission.operation === "edit_nominee") {
      const value = submission.input.value.trim();
      if (value.length < 2 || value.length > 280) return reject("Use de 2 a 280 caracteres.");
      if (nominee.media) {
        await client.query("UPDATE nominees SET caption=$1 WHERE id=$2", [value, nominee.id]);
      } else {
        const normalized = value.normalize("NFC").toLowerCase().replace(/\s+/gu, " ");
        const duplicate = await client.query(`SELECT 1 FROM nominees WHERE category_id=$1 AND id<>$2
          AND lower(regexp_replace(normalize(trim(title), NFC), '\\s+', ' ', 'g'))=$3 LIMIT 1`, [nominee.category_id, nominee.id, normalized]);
        if (duplicate.rowCount) return reject("Essa indicação já existe na categoria.");
        const hash = createHash("sha256").update(normalized).digest("hex");
        await client.query(`UPDATE nominees SET title=$1, ${production ? "whatsapp_content_hash" : "dev_content_hash"}=$2 WHERE id=$3`, [value, hash, nominee.id]);
      }
      await client.query(`INSERT INTO ${receipts}(request_id,participant_id,operation,entry_id) VALUES ($1,$2,'edit_nominee',$3)`,
        [requestId, nominee.participant, nominee.id]);
      return { status: "edited", message: `Indicação atualizada em ${nominee.category}.` };
    }
    await client.query("DELETE FROM nominees WHERE id=$1", [nominee.id]);
    return { status: "removed", message: `Indicação removida de ${nominee.category}.` };
  }
  // A phone typed into the site is not proof of ownership. Never take over that account.
  const participant = production ? null : await client.query<{ id: string }>(`INSERT INTO users(id, phone, name, name_key)
    VALUES ($1,$2,$3,$4) ON CONFLICT (phone) DO UPDATE SET name=excluded.name, name_key=excluded.name_key
    WHERE users.id LIKE 'wa-dev:%' RETURNING id`, [`wa-dev:${randomUUID()}`, phone, name, name.toLocaleLowerCase("pt-BR")]);
  if (participant && !participant.rowCount) return reject("Este telefone já tem cadastro no site. A organização precisa verificar o vínculo.");
  const userId = participant ? participant.rows[0].id : await registerProductionParticipant(client, phone, name);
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
      WHERE id=$1 AND season_id=$2 AND (nominee_type=$3 OR (nominee_type='phrase' AND $3='text' AND $4)) FOR SHARE`,
      [categoryId, seasonId, content.type, content.type === "text" && Boolean(content.saidBy)]);
    if (!category.rowCount) return reject("Categoria indisponível ou tipo incompatível. Confira !agua categorias.");
    const bytes = content.type !== "text" && content.base64 ? Buffer.from(content.base64, "base64") : null;
    const audio = (content.type === "image" || content.type === "audio") && content.audio ? Buffer.from(content.audio, "base64") : null;
    const mime = bytes && nominationImageType(bytes, audio ? SOUND_STICKER_IMAGE_BYTES : MAX_NOMINEE_IMAGE_UPLOAD_BYTES);
    const audioMime = audio && stickerAudioType(audio);
    if (audio && (audio.length > STICKER_AUDIO_BYTES || !audioMime || mime !== "image/webp")) {
      return reject("Envie uma figurinha WebP de até 16 MB com áudio Ogg Opus ou M4A de até 1 MB.");
    }
    if (bytes && !mime) return reject("Envie JPEG, PNG ou WebP de até 4 MB.");
    const normalized = title.normalize("NFC").toLowerCase().replace(/\s+/gu, " ");
    const digest = createHash("sha256").update((content.type === "image" || content.type === "audio") && bytes ? bytes : normalized);
    if (audio) digest.update(audio);
    const hash = digest.digest("hex");
    if (content.type !== "image" && content.type !== "audio") {
      const existing = await client.query(`SELECT 1 FROM nominees WHERE category_id=$1
        AND lower(regexp_replace(normalize(trim(title), NFC), '\\s+', ' ', 'g'))=$2 LIMIT 1`, [categoryId, normalized]);
      if (existing.rowCount) return reject("Essa indicação já existe na categoria.");
    }
    await client.query(`INSERT INTO nominees(id, category_id, title, author, said_by, image_url, kind, created_by, ${production ? "whatsapp_content_hash" : "dev_content_hash"}, caption)
      VALUES ($1,$2,$3,$4,$5,$6,'image',$7,$8,$9)`, [entryId, categoryId, title, name,
      content.type === "text" ? content.saidBy : null, bytes ? `/api/${production ? "whatsapp" : "dev"}-media/${entryId}${audio ? "?sound=1" : ""}` : "", userId, hash, caption ?? null]);
    if (bytes) await client.query(`INSERT INTO ${production ? "whatsapp_media" : "dev_whatsapp_media"}(nominee_id,mime,body,audio_mime,audio) VALUES ($1,$2,$3,$4,$5)`, [entryId, mime, bytes, audioMime, audio]);
    message = `Indicação cadastrada em ${category.rows[0].name}.`;
  }
  await client.query(`INSERT INTO ${receipts}(request_id, participant_id, operation, entry_id)
    VALUES ($1,$2,$3,$4)`, [requestId, userId, submission.operation, entryId]);
  return { status: "created", message };
}

/** Guard the actual connection, not just the URL: Next dev can reuse pools during hot reload. */
export async function submitDevWhatsApp(pool: Pool, submission: DevSubmission): Promise<DevSubmissionResult> {
  if (!devWhatsAppEnabled()) return reject("Escrita DEV desativada.");
  return submitWhatsApp(pool, submission, "testing");
}

/** Called only inside the local production listener, never by the public MCP endpoint. */
export function submitProductionWhatsApp(pool: Pool, submission: DevSubmission) {
  return submitWhatsApp(pool, submission, "neondb");
}

async function submitWhatsApp(pool: Pool, submission: DevSubmission, database: "testing" | "neondb"): Promise<DevSubmissionResult> {
  const client = await pool.connect();
  let finished = false;
  try {
    await client.query("BEGIN");
    const check = await client.query("SELECT 1 WHERE current_database()=$1", [database]);
    const result = check.rowCount ? await insertSubmission(client, submission, database === "neondb") : reject(`Banco diferente de ${database}.`);
    await client.query(result.status === "created" || result.status === "removed" || result.status === "edited" ? "COMMIT" : "ROLLBACK");
    finished = true;
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    finished = true;
    if (error instanceof Error && "constraint" in error && (error.constraint === "dev_nominee_content_idx" || error.constraint === "whatsapp_nominee_content_idx")) {
      return reject("Essa indicação já existe na categoria.");
    }
    const message = participationError(error);
    if (message) return reject(message);
    throw error;
  } finally {
    client.release(!finished);
  }
}
