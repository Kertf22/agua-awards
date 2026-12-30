import { convertMedia } from "./convert-media.ts";
import type { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { downloadContentFromMessage, type WAMessage } from "baileys";
import { MAX_NOMINEE_IMAGE_UPLOAD_BYTES } from "../../src/lib/types.ts";
import { SOUND_STICKER_IMAGE_BYTES, STICKER_AUDIO_BYTES } from "../../src/lib/dev-submission.ts";
import { nominationImageType, stickerAudioType } from "../../src/lib/nomination-image.ts";

// Only these messages may be shown in the group. Never expose transport errors.
class MediaProblem extends Error {}

export type StageMedia = ((id: string, onError?: (reason: string) => void) => Promise<boolean>) & {
  available?: (id: string) => boolean;
};

/** Only download explicitly nominated media. Never retain access keys on disk or unwrap view-once messages. */
export function createNominationMedia(db: DatabaseSync, group: string, download = downloadContentFromMessage) {
  db.exec(`CREATE TABLE IF NOT EXISTS preview_attachments (
    group_id TEXT NOT NULL, message_id TEXT NOT NULL, mime TEXT NOT NULL, body BLOB NOT NULL,
    saved_at INTEGER NOT NULL DEFAULT (unixepoch()), PRIMARY KEY(group_id, message_id)
  ) STRICT`);
  const purge = db.prepare("DELETE FROM preview_attachments WHERE saved_at <= unixepoch()-86400");
  purge.run();
  if (!db.prepare("SELECT 1 FROM pragma_table_info('preview_attachments') WHERE name='audio'").get()) {
    db.exec("ALTER TABLE preview_attachments ADD COLUMN audio BLOB");
  }
  async function read(media: { mediaKey?: Uint8Array | null; directPath?: string | null; fileSha256?: Uint8Array | null; fileLength?: unknown },
    kind: "audio" | "image" | "sticker" | "video", limit: number) {
    const { mediaKey, directPath, fileSha256 } = media;
    const label = kind === "audio" ? "O áudio" : kind === "video" ? "O GIF" : kind === "sticker" ? "A figurinha" : "A foto";
    const tooLarge = `${label} ultrapassa o limite de ${kind === "audio" ? 1 : limit / 1024 / 1024} MB. Envie um arquivo menor.`;
    if (!mediaKey || !directPath) throw new MediaProblem(`${label} chegou sem dados para download. Reenvie a mídia.`);
    if (Number(media.fileLength) > limit) throw new MediaProblem(tooLarge);
    const stream = await download({ mediaKey, directPath }, kind, {
      options: { signal: AbortSignal.timeout(15000), redirect: "error" },
    });
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      if (!Buffer.isBuffer(chunk)) return null;
      size += chunk.length;
      if (size > limit) throw new MediaProblem(tooLarge);
      chunks.push(chunk);
    }
    const data = Buffer.concat(chunks);
    if (fileSha256 && !createHash("sha256").update(data).digest().equals(fileSha256)) throw new MediaProblem(`${label} chegou com dados diferentes do original. Reenvie a mídia.`);
    return data;
  }
  const quotes = new Map<string, WAMessage>();
  const recent = new Map<string, () => Promise<{ data: Buffer; mime: string; audio: Buffer | null } | null>>();
  const cached = db.prepare("SELECT 1 FROM preview_attachments WHERE group_id=? AND message_id=? AND saved_at>unixepoch()-86400");
  function available(id: string) {
    return recent.has(id) || Boolean(cached.get(group, id));
  }
  async function stage(id: string, onError?: (reason: string) => void) {
    purge.run();
    if (cached.get(group, id)) return true;
    const attachment = await recent.get(id)?.().catch(error => {
      onError?.(error instanceof MediaProblem ? error.message : "O download da mídia falhou. Tente de novo em alguns segundos.");
      return null;
    });
    if (!attachment) return false;
    const { data, mime, audio } = attachment;
    db.prepare("INSERT INTO preview_attachments(group_id,message_id,mime,body,audio) VALUES (?,?,?,?,?) ON CONFLICT(group_id,message_id) DO NOTHING").run(group, id, mime, data, audio);
    return true;
  }
  return {
    quote(id: string) { return quotes.get(id); },
    observe(message: WAMessage) {
      const { id, remoteJid } = message.key;
      if (!id || remoteJid !== group) return;
      const body = message.message;
      const sticker = body?.audioStickerMessage?.message?.stickerMessage ?? body?.stickerMessage;
      const voice = body?.audioMessage;
      const video = body?.videoMessage;
      const media = sticker ?? body?.imageMessage ?? voice ?? video;
      const sound = sticker?.audioMessage;
      if (!media || ("viewOnce" in media && media.viewOnce) || sound?.viewOnce) return;
      quotes.set(id, message);
      recent.set(id, async () => {
        if (video || voice) {
          if (video && !video.gifPlayback) throw new MediaProblem("Envie como GIF pelo WhatsApp. Vídeos comuns não são aceitos.");
          const bytes = await read(media, video ? "video" : "audio", video ? MAX_NOMINEE_IMAGE_UPLOAD_BYTES : STICKER_AUDIO_BYTES);
          if (!bytes) return null;
          if (voice && !stickerAudioType(bytes)) throw new MediaProblem("Envie áudio Ogg Opus ou M4A.");
          const data = await convertMedia(bytes, video ? "gif" : "audio").catch(() => {
            throw new MediaProblem(video ? "Não consegui converter o GIF. Use até 12 segundos e 4 MB." : "Não consegui ler o áudio. Reenvie em Ogg Opus ou M4A.");
          });
          return { data, mime: "image/webp", audio: voice ? bytes : null };
        }
        const limit = sound ? SOUND_STICKER_IMAGE_BYTES : MAX_NOMINEE_IMAGE_UPLOAD_BYTES;
        const data = await read(media, sticker ? "sticker" : "image", limit);
        if (!data) return null;
        const mime = nominationImageType(data, limit);
        if (!mime || (sticker && mime !== "image/webp")) throw new MediaProblem(sticker
          ? "Não reconheci a figurinha. Envie uma figurinha WebP."
          : "Não reconheci a foto. Envie JPEG, PNG ou WebP.");
        const audio = sound ? await read(sound, "audio", STICKER_AUDIO_BYTES) : null;
        if (sound && (!audio || !stickerAudioType(audio))) throw new MediaProblem("Não reconheci o áudio da figurinha. Use Ogg Opus ou M4A.");
        return { data, mime, audio };
      });
      if (recent.size > 100) {
        const oldest = recent.keys().next().value ?? "";
        recent.delete(oldest);
        quotes.delete(oldest);
      }
    },
    stage: Object.assign(stage, { available }),
  };
}

/** Only fetch an authorized nominee's public WhatsApp photo. Never persist the signed URL. */
export async function downloadProfilePhoto(url: string | undefined) {
  if (!url) return;
  const target = new URL(url);
  if (target.protocol !== "https:" || !target.hostname.endsWith(".whatsapp.net")) return;
  const response = await fetch(target, { redirect: "error", signal: AbortSignal.timeout(6000) });
  if (!response.ok || !response.body) return;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_NOMINEE_IMAGE_UPLOAD_BYTES) return;
    chunks.push(chunk);
  }
  const data = Buffer.concat(chunks);
  if (nominationImageType(data, MAX_NOMINEE_IMAGE_UPLOAD_BYTES)) return data.toString("base64");
}
