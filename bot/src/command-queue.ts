import { isAccessRequest } from "./sandbox-access.ts";
import { isCategoryRequest, type createDevWriter } from "./dev-whatsapp.ts";
import { isParticipantRegistration } from "./participant-registration.ts";
import { isNominationRequest, previewNomination } from "./nomination-preview.ts";
import { lunaQuestion, type classifyLunaIntent } from "./luna-intent.ts";
import type { DatabaseSync } from "node:sqlite";
import type { WAMessageKey } from "baileys";
import { parseAwardCommand, queryAwards } from "./award-commands.ts";

type CommandTransport = {
  verify: () => Promise<void>;
  react: (key: WAMessageKey, emoji: "🤖" | "👍" | "❌") => Promise<void>;
  reply: (key: WAMessageKey, original: string, text: string) => Promise<void>;
};

function initializeCommands(db: DatabaseSync, group: string, enableLuna: boolean, devWrite: boolean) {
  const activatedAt = Math.floor(Date.now() / 1000);
  db.function("sandbox_group", () => group);
  db.function("award_command", (text, _own, sent) => {
    const live = devWrite && typeof sent === "number" && sent >= activatedAt;
    if (isAccessRequest(text)) return live ? "dev_access" : "access_help";
    // Pin the mode on insertion. Restarting in DEV must not publish queued previews.
    if (isCategoryRequest(text) || isNominationRequest(text)) {
      if (live) return "dev_write";
      return isCategoryRequest(text) ? "category_help" : "preview";
    }
    if (isParticipantRegistration(text)) return "register";
    return parseAwardCommand(text) ?? (enableLuna && lunaQuestion(text) ? "luna" : null);
  });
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
    CREATE INDEX IF NOT EXISTS commands_pending ON commands(group_id, status, id);
    CREATE TABLE IF NOT EXISTS luna_requests (
      command_id INTEGER PRIMARY KEY REFERENCES commands(id),
      started_at INTEGER NOT NULL DEFAULT (unixepoch()),
      elapsed_ms INTEGER, tokens INTEGER, intent TEXT
    ) STRICT;`);
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ping_commands'").get()) {
      db.exec(`INSERT INTO commands(id, group_id, message_id, command, status, attempts, created_at, started_at, finished_at, failure)
        SELECT id, group_id, message_id, 'ping', status, attempts, created_at, started_at, finished_at, failure FROM ping_commands;
        DROP TABLE ping_commands;`);
    }
    db.exec(`CREATE TEMP TRIGGER enqueue_command AFTER INSERT ON messages
      WHEN NEW.group_id = sandbox_group() AND (
        (NEW.kind IN ('conversation', 'extendedTextMessage') AND award_command(NEW.content,NEW.from_me,NEW.sent_at_seconds) IS NOT NULL)
        OR (NEW.kind='imageMessage' AND award_command(NEW.content,NEW.from_me,NEW.sent_at_seconds) IN ('preview','dev_write')))
      BEGIN
        INSERT INTO commands(group_id, message_id, command)
          VALUES (NEW.group_id, NEW.whatsapp_message_id, award_command(NEW.content,NEW.from_me,NEW.sent_at_seconds));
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
export function createCommandQueue(
  db: DatabaseSync, group: string, query = queryAwards, classify?: typeof classifyLunaIntent,
  stageMedia?: (id: string) => Promise<boolean>, devWriter?: ReturnType<typeof createDevWriter>,
) {
  initializeCommands(db, group, Boolean(classify), Boolean(devWriter));
  const recent = db.prepare("SELECT count(*) AS n FROM luna_requests WHERE started_at > unixepoch()-60");
  const reserve = db.prepare("INSERT INTO luna_requests(command_id) VALUES (?)");
  const record = db.prepare("UPDATE luna_requests SET elapsed_ms=?, tokens=?, intent=? WHERE command_id=?");
  const previous = db.prepare("SELECT intent FROM luna_requests WHERE command_id=?");

  async function resolveIntent(id: number, text: string) {
    if (isParticipantRegistration(text)) return "register";
    if (isNominationRequest(text)) return "preview";
    const direct = parseAwardCommand(text);
    if (direct) return direct;
    const question = lunaQuestion(text);
    if (!classify || !question) throw new Error("Luna desativada ou comando inválido");
    const cached = previous.get(id);
    if (cached) {
      const intent = cached.intent;
      if (intent === "categorias" || intent === "indicacoes" || intent === "ranking" || intent === "desconhecido") return intent;
      throw new Error("Classificação anterior interrompida");
    }
    if (Number(recent.get()?.n) >= 6) throw new Error("Limite local da Luna atingido");
    reserve.run(id);
    const start = Date.now();
    try {
      const result = await classify(question);
      record.run(Date.now() - start, result.tokens, result.intent, id);
      return result.intent;
    } catch (error) {
      record.run(Date.now() - start, null, null, id);
      throw error;
    }
  }
  const next = db.prepare(`
    SELECT c.id, c.command, c.message_id, m.sender_id, m.from_me, m.content FROM commands c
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
          stage = "classification";
          const command = job.command === "dev_write" || job.command === "dev_access" ||
            job.command === "access_help" || job.command === "category_help"
            ? job.command : await resolveIntent(Number(job.id), String(job.content));
          stage = "reaction";
          if (command !== "ping") {
            stage = "query";
            let response: string;
            const previewReply = async () => {
              const preview = await previewNomination(db, group, key.id, undefined, stageMedia);
              if (!preview.valid) failure = "incomplete_preview";
              return preview.text;
            };
            if ((command === "dev_write" || command === "dev_access") && devWriter) {
              stage = command;
              try {
                const result = await devWriter(key.id);
                response = result.status === "preview" ? await previewReply() : `🧪 DEV · ${result.message}`;
                if (result.status === "rejected") failure = "dev_rejected";
              } catch {
                failure = "dev_uncertain";
                response = command === "dev_access" ? "🧪 DEV · Não consegui confirmar a permissão. Consulte !agua acesso."
                  : "🧪 DEV · Não consegui confirmar o cadastro. Confira a lista antes de tentar de novo.";
              }
            } else if (command === "category_help" || command === "dev_write" || command === "dev_access" || command === "access_help") {
              response = "Cadastros e permissões exigem uma nova mensagem com o modo DEV ativo.";
              failure = "dev_disabled";
            } else if (command === "register") {
              const result = db.prepare("SELECT registered FROM registration_results WHERE group_id=? AND message_id=?").get(group, key.id);
              response = result?.registered ? "Seu perfil já foi identificado automaticamente pelo WhatsApp."
                : "O WhatsApp ainda não forneceu todos os dados do seu perfil. Não envie seu número no grupo.";
              if (!result?.registered) failure = "incomplete_registration";
            } else if (command === "preview") {
              response = await previewReply();
            } else if (command === "desconhecido") {
              failure = "unknown_intent";
              response = "Ainda não entendi esse pedido. Posso consultar categorias, indicações ou ranking.";
            } else {
              response = await query(command);
            }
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
          await channel.react(key, failure ? "❌" : "👍");
        } catch {
          failure = stage;
          if (stage !== "group_verification" && stage !== "final_reaction" && channel === transport) {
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
