import type { DatabaseSync } from "node:sqlite";
import type { WAMessageKey } from "baileys";
import { parseAwardCommand, queryAwards } from "./award-commands.ts";

type CommandTransport = {
  verify: () => Promise<void>;
  react: (key: WAMessageKey, emoji: "🤖" | "👍" | "❌") => Promise<void>;
  reply: (key: WAMessageKey, original: string, text: string) => Promise<void>;
};

function initializeCommands(db: DatabaseSync, group: string) {
  db.function("sandbox_group", () => group);
  db.function("award_command", parseAwardCommand);
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS commands (
      id INTEGER PRIMARY KEY,
      group_id TEXT NOT NULL, message_id TEXT NOT NULL, command TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','completed','failed')),
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      started_at INTEGER, finished_at INTEGER, failure TEXT, reply_started_at INTEGER,
      UNIQUE(group_id, message_id),
      FOREIGN KEY(group_id, message_id) REFERENCES messages(group_id, whatsapp_message_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS commands_pending ON commands(group_id, status, id);`);
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ping_commands'").get()) {
      db.exec(`INSERT INTO commands(id, group_id, message_id, command, status, attempts, created_at, started_at, finished_at, failure)
        SELECT id, group_id, message_id, 'ping', status, attempts, created_at, started_at, finished_at, failure FROM ping_commands;
        DROP TABLE ping_commands;`);
    }
    db.exec(`CREATE TEMP TRIGGER enqueue_command AFTER INSERT ON messages
      WHEN NEW.group_id = sandbox_group() AND NEW.kind IN ('conversation', 'extendedTextMessage')
        AND award_command(NEW.content) IS NOT NULL
      BEGIN
        INSERT INTO commands(group_id, message_id, command)
          VALUES (NEW.group_id, NEW.whatsapp_message_id, award_command(NEW.content));
      END;`);
    db.prepare(`UPDATE commands SET status='failed', failure='reply_uncertain', finished_at=unixepoch()
      WHERE group_id=? AND status='processing' AND reply_started_at IS NOT NULL`).run(group);
    db.prepare("UPDATE commands SET status='pending' WHERE group_id=? AND status='processing'").run(group);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** One serial worker per sandbox. Never automatically resend a possibly delivered reply. */
export function createCommandQueue(db: DatabaseSync, group: string, query = queryAwards) {
  initializeCommands(db, group);
  const next = db.prepare(`
    SELECT c.id, c.message_id, m.sender_id, m.from_me, m.content FROM commands c
    JOIN messages m ON m.group_id=c.group_id AND m.whatsapp_message_id=c.message_id
    WHERE c.group_id=? AND c.status='pending' ORDER BY c.id LIMIT 1
  `);
  const claim = db.prepare(`UPDATE commands SET status='processing', started_at=unixepoch(),
    attempts=attempts+1 WHERE id=? AND status='pending'`);
  const finish = db.prepare(`UPDATE commands SET status=?, finished_at=unixepoch(), failure=? WHERE id=?`);
  const markReply = db.prepare("UPDATE commands SET reply_started_at=unixepoch() WHERE id=?");
  const retry = db.prepare("UPDATE commands SET status='pending' WHERE id=?");
  let transport: CommandTransport | undefined;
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
        let stage = "group_verification";
        let replyStarted = false;
        let failure: string | null = null;
        try {
          await channel.verify();
          stage = "reaction";
          await channel.react(key, "🤖");
          const command = parseAwardCommand(job.content);
          if (!command) throw new Error("Comando não reconhecido");
          if (command !== "ping") {
            stage = "query";
            const response = await query(command);
            if (channel !== transport) {
              retry.run(job.id);
              continue;
            }
            stage = "reply_uncertain";
            markReply.run(job.id);
            replyStarted = true;
            await channel.reply(key, String(job.content), response);
            stage = "final_reaction";
          }
          await channel.react(key, "👍");
        } catch {
          failure = stage;
          if (stage !== "group_verification" && channel === transport) {
            try { await channel.react(key, "❌"); }
            catch { failure = `${stage}_and_error_feedback`; }
          }
        }
        if (channel !== transport && !replyStarted) retry.run(job.id);
        else finish.run(failure ? "failed" : "completed", failure, job.id);
      }
    } finally {
      running = false;
    }
  }

  return {
    connect(channel: CommandTransport) { transport = channel; return drain(); },
    disconnect() { transport = undefined; },
    drain,
  };
}
