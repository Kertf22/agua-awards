import type { DatabaseSync } from "node:sqlite";
import { getContentType, normalizeMessageContent, type WAMessage } from "baileys";

/** Accept only an exact WhatsApp group JID, including legacy group IDs. */
export function parseGroupJid(value: string | undefined) {
  if (!value || !/^\d+(-\d+)?@g\.us$/.test(value)) {
    throw new Error("Defina WHATSAPP_GROUP_JID em bot/.env. Liste os IDs com npm run groups.");
  }
  return value as `${string}@g.us`;
}

/** Persist one delivery batch atomically; replaying the same IDs is safe. */
export function createGroupInbox(db: DatabaseSync, group: ReturnType<typeof parseGroupJid>, onInsert?: (message: WAMessage) => void) {
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS messages (
      group_id TEXT NOT NULL, whatsapp_message_id TEXT NOT NULL,
      sender_id TEXT, from_me INTEGER NOT NULL, sent_at_seconds INTEGER,
      kind TEXT NOT NULL, content TEXT, quoted_message_id TEXT,
      PRIMARY KEY (group_id, whatsapp_message_id)
    ) STRICT;
  `);
  const insert = db.prepare(`INSERT INTO messages
    (group_id, whatsapp_message_id, sender_id, from_me, sent_at_seconds, kind, content, quoted_message_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(group_id, whatsapp_message_id) DO NOTHING`);

  return (messages: readonly WAMessage[]) => {
    const selected = messages.filter(m => m.key.remoteJid === group && m.key.id && m.message);
    if (!selected.length) return;
    let inserted = 0;
    let duplicates = 0;
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const message of selected) {
        const { key, messageTimestamp } = message;
        const body = normalizeMessageContent(message.message);
        if (!body || !key.id) continue;
        const details = body.extendedTextMessage ?? body.imageMessage ??
          body.videoMessage ?? body.documentMessage;
        const content = body.conversation ?? body.extendedTextMessage?.text ??
          body.imageMessage?.caption ?? body.videoMessage?.caption ?? body.documentMessage?.caption;
        const result = insert.run(group, key.id, key.participant ?? message.participant ?? null,
          Number(Boolean(key.fromMe)), messageTimestamp == null ? null : Number(messageTimestamp),
          getContentType(body) ?? "unknown", content ?? null, details?.contextInfo?.stanzaId ?? null);
        if (result.changes) {
          onInsert?.(message);
          inserted++;
        } else duplicates++;
      }
      db.exec("COMMIT");
      return { inserted, duplicates };
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };
}
