import type { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { downloadContentFromMessage, type WAMessage } from "baileys";
import { MAX_NOMINEE_IMAGE_UPLOAD_BYTES } from "../../src/lib/types.ts";
import { nominationImageType } from "../../src/lib/nomination-image.ts";

/** Only download explicitly nominated media. Never retain access keys on disk or unwrap view-once messages. */
export function createNominationMedia(db: DatabaseSync, group: string, download = downloadContentFromMessage) {
  db.exec(`CREATE TABLE IF NOT EXISTS preview_attachments (
    group_id TEXT NOT NULL, message_id TEXT NOT NULL, mime TEXT NOT NULL, body BLOB NOT NULL,
    saved_at INTEGER NOT NULL DEFAULT (unixepoch()), PRIMARY KEY(group_id, message_id)
  ) STRICT`);
  const purge = db.prepare("DELETE FROM preview_attachments WHERE saved_at <= unixepoch()-86400");
  purge.run();
  const recent = new Map<string, () => Promise<Buffer | null>>();
  return {
    observe(message: WAMessage) {
      const { id, remoteJid } = message.key;
      if (!id || remoteJid !== group) return;
      const sticker = message.message?.stickerMessage;
      const media = sticker ?? message.message?.imageMessage;
      if (!media || ("viewOnce" in media && media.viewOnce) || !media.mediaKey || !media.directPath ||
          Number(media.fileLength) > MAX_NOMINEE_IMAGE_UPLOAD_BYTES) return;
      const { mediaKey, directPath, fileSha256 } = media;
      recent.set(id, async () => {
        const stream = await download({ mediaKey, directPath }, sticker ? "sticker" : "image", {
          options: { signal: AbortSignal.timeout(15000), redirect: "error" },
        });
        let size = 0;
        const chunks: Buffer[] = [];
        for await (const chunk of stream) {
          if (!Buffer.isBuffer(chunk)) return null;
          size += chunk.length;
          if (size > MAX_NOMINEE_IMAGE_UPLOAD_BYTES) return null;
          chunks.push(chunk);
        }
        const data = Buffer.concat(chunks);
        if (fileSha256 && !createHash("sha256").update(data).digest().equals(fileSha256)) return null;
        if (sticker && nominationImageType(data, MAX_NOMINEE_IMAGE_UPLOAD_BYTES) !== "image/webp") return null;
        return data;
      });
      if (recent.size > 100) recent.delete(recent.keys().next().value ?? "");
    },
    async stage(id: string) {
      purge.run();
      if (db.prepare("SELECT 1 FROM preview_attachments WHERE group_id=? AND message_id=?").get(group, id)) return true;
      const data = await recent.get(id)?.().catch(() => null);
      if (!data) return false;
      const mime = nominationImageType(data, MAX_NOMINEE_IMAGE_UPLOAD_BYTES);
      if (!mime) return false;
      db.prepare("INSERT INTO preview_attachments(group_id,message_id,mime,body) VALUES (?,?,?,?)").run(group, id, mime, data);
      return true;
    },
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
