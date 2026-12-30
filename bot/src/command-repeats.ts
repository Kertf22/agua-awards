import { commandText } from "./command-text.ts";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { normalizeMessageContent, type WAMessage } from "baileys";
import { parseAwardCommand } from "./award-commands.ts";
import { isNominationRequest } from "./nomination-preview.ts";

const REPEAT_SECONDS = 5;

/** Runs inside the inbox transaction, after the enqueue trigger and before any worker can claim the job. */
export function createRepeatFilter(db: DatabaseSync, group: string) {
  if (!db.prepare("SELECT 1 FROM pragma_table_info('commands') WHERE name='repeat_key'").get()) {
    db.exec("ALTER TABLE commands ADD COLUMN repeat_key TEXT");
  }
  db.exec("CREATE INDEX IF NOT EXISTS commands_repeat ON commands(group_id, repeat_key, id DESC)");
  const job = db.prepare("SELECT id,command FROM commands WHERE group_id=? AND message_id=? AND status='pending'");
  const previous = db.prepare(`SELECT 1 FROM commands WHERE group_id=? AND repeat_key=?
    AND (status IN ('pending','processing') OR (status='completed' AND finished_at > unixepoch()-?))
    LIMIT 1`);
  const discard = db.prepare("DELETE FROM commands WHERE id=? AND status='pending' AND attempts=0");
  const remember = db.prepare("UPDATE commands SET repeat_key=? WHERE id=?");

  return (message: WAMessage) => {
    const { id, participant, fromMe } = message.key;
    const sender = fromMe ? "self" : participant ?? message.participant;
    if (!id || !sender) return;
    const row = job.get(group, id);
    if (!row) return;
    const body = normalizeMessageContent(message.message);
    const image = body?.imageMessage;
    const context = (body?.extendedTextMessage ?? image)?.contextInfo;
    const raw = body?.conversation ?? body?.extendedTextMessage?.text ?? image?.caption;
    if (!raw || !/^!agua\s/iu.test(commandText(raw))) return;
    const text = commandText(raw).normalize("NFC").trim().toLowerCase().replace(/\s+/gu, " ").replace(/[“”]/gu, '"');
    // A revocation or grant can reverse an intervening decision, even within seconds.
    if (/^!agua (?:autorizar|revogar)$/u.test(text)) return;
    // A numbered reply already consumed its list. Never discard it as a repeat from an earlier list.
    if (row.command === "dev_remove" && db.prepare("SELECT 1 FROM nomination_choices WHERE group_id=? AND answer=?").get(group, id)) return;
    const nomination = isNominationRequest(text);
    const command = parseAwardCommand(text) ?? (row.command === "register" ? "register" : text);
    const key = createHash("sha256").update(JSON.stringify([
      sender, row.command, command,
      nomination ? context?.stanzaId : null,
      nomination ? context?.mentionedJid : null,
      image ? (image.fileSha256?.length ? Buffer.from(image.fileSha256).toString("hex") : id) : null,
    ])).digest("hex");
    if (previous.get(group, key, REPEAT_SECONDS)) discard.run(row.id);
    else remember.run(key, row.id);
  };
}
