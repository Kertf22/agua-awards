import type { DatabaseSync } from "node:sqlite";
import type { WAMessageKey } from "baileys";

type PingTransport = {
  verify: () => Promise<void>;
  react: (key: WAMessageKey, emoji: "🤖" | "👍" | "❌") => Promise<void>;
};

/** One worker per sandbox database. Only new message inserts can create jobs. */
export function createPingQueue(db: DatabaseSync, group: string) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ping_commands (
      id INTEGER PRIMARY KEY,
      group_id TEXT NOT NULL,
      message_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','completed','failed')),
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      started_at INTEGER, finished_at INTEGER, failure TEXT,
      UNIQUE(group_id, message_id),
      FOREIGN KEY(group_id, message_id) REFERENCES messages(group_id, whatsapp_message_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ping_pending ON ping_commands(group_id, status, id);
    CREATE TEMP TRIGGER enqueue_ping AFTER INSERT ON messages
    WHEN NEW.group_id = sandbox_group() AND NEW.kind IN ('conversation', 'extendedTextMessage')
      AND lower(trim(NEW.content)) = '!agua ping'
    BEGIN
      INSERT INTO ping_commands(group_id, message_id) VALUES (NEW.group_id, NEW.whatsapp_message_id);
    END;
  `);
  db.function("sandbox_group", () => group);
  db.prepare("UPDATE ping_commands SET status='pending' WHERE group_id=? AND status='processing'").run(group);
  const next = db.prepare(`
    SELECT c.id, c.message_id, m.sender_id, m.from_me FROM ping_commands c
    JOIN messages m ON m.group_id=c.group_id AND m.whatsapp_message_id=c.message_id
    WHERE c.group_id=? AND c.status='pending' ORDER BY c.id LIMIT 1
  `);
  const claim = db.prepare(`UPDATE ping_commands SET status='processing', started_at=unixepoch(),
    attempts=attempts+1 WHERE id=? AND status='pending'`);
  const finish = db.prepare(`UPDATE ping_commands SET status=?, finished_at=unixepoch(), failure=? WHERE id=?`);
  let transport: PingTransport | undefined;
  let running = false;

  async function drain() {
    if (running) return;
    running = true;
    try {
      while (transport) {
        const channel = transport;
        const job = next.get(group);
        if (!job) break;
        if (!claim.run(job.id).changes) continue;
        const key = {
          remoteJid: group, id: String(job.message_id), fromMe: Boolean(job.from_me),
          participant: typeof job.sender_id === "string" ? job.sender_id : undefined,
        };
        let failure: string | null = null;
        let verified = false;
        try {
          await channel.verify();
          verified = true;
          await channel.react(key, "🤖");
          await channel.react(key, "👍");
        } catch {
          failure = verified ? "reaction" : "group_verification";
          if (verified && channel === transport) {
            try { await channel.react(key, "❌"); }
            catch { failure = "reaction_and_error_feedback"; }
          }
        }
        if (channel !== transport) {
          db.prepare("UPDATE ping_commands SET status='pending' WHERE id=?").run(job.id);
          continue;
        }
        finish.run(failure ? "failed" : "completed", failure, job.id);
      }
    } finally {
      running = false;
    }
  }

  return {
    connect(channel: PingTransport) { transport = channel; return drain(); },
    disconnect() { transport = undefined; },
    drain,
  };
}
