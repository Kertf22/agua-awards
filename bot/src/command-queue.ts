import { commandText } from "./command-text.ts";
import type { StageMedia } from "./nomination-media.ts";
import { initializeConfirmations } from "./nomination-confirmation.ts";
import { isAccessRequest, isRemovalRequest } from "./sandbox-access.ts";
import { isCategoryRequest, type createDevWriter } from "./dev-whatsapp.ts";
import { isParticipantRegistration } from "./participant-registration.ts";
import { isNominationRequest, previewNomination } from "./nomination-preview.ts";
import { diagnoseNomination, lunaQuestion, type classifyLunaIntent } from "./luna-intent.ts";
import type { DatabaseSync } from "node:sqlite";
import type { WAMessageKey } from "baileys";
import { formatAwardHelp, parseAwardCommand, queryAwards } from "./award-commands.ts";

type CommandTransport = {
  verify: () => Promise<void>;
  react: (key: WAMessageKey, emoji: "🤖" | "👍" | "❌") => Promise<void>;
  reply: (key: WAMessageKey, original: string, text: string, source?: string, preview?: string) => Promise<void | string>;
};

function initializeCommands(db: DatabaseSync, group: string, enableLuna: boolean, devWrite: boolean, production: boolean) {
  const activatedAt = Math.floor(Date.now() / 1000);
  db.function("is_bot_command", text => Number(typeof text === "string" && /^!agua\s/iu.test(commandText(text))));
  db.function("sandbox_group", () => group);
  db.function("award_command", (text, _own, sent) => {
    if (typeof text === "string") text = commandText(text);
    const live = devWrite && typeof sent === "number" && sent >= activatedAt;
    if (production && !live) return null;
    if (typeof text === "string" && /^!agua\s+editar(?:\s|$)/iu.test(text)) return live ? "dev_edit" : "access_help";
    if (isRemovalRequest(text)) return live ? "dev_remove" : "access_help";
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
    initializeConfirmations(db);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

const MAX_CONCURRENT_COMMANDS = 3;

/** Share one connection. Never automatically resend a possibly delivered reply. */
export function createCommandQueue(
  db: DatabaseSync, group: string, query = queryAwards, classify?: typeof classifyLunaIntent,
  stageMedia?: StageMedia, devWriter?: ReturnType<typeof createDevWriter>, syncRegistration?: (id: string) => Promise<void>,
  productionCategories?: Parameters<typeof previewNomination>[3],
  diagnose = diagnoseNomination,
) {
  const production = Boolean(productionCategories);
  const prefix = production ? "" : "🧪 DEV · ";
  initializeCommands(db, group, Boolean(classify), Boolean(devWriter), production);
  const access = () => db.prepare(`SELECT
      (s.owner_id=a.actor_id OR g.grant_id IS NOT NULL) AS allowed,
      EXISTS(SELECT 1 FROM sandbox_audit h WHERE h.target_id=a.actor_id AND h.outcome IN ('granted','revoked')) AS decided
    FROM sandbox_command_actors a JOIN sandbox_panel s ON s.slot=1
    LEFT JOIN sandbox_grants g ON g.actor_id=a.actor_id AND g.owner_id=s.owner_id
    WHERE a.group_id=? AND a.message_id=?`);
  const recent = db.prepare("SELECT count(*) AS n FROM luna_requests WHERE started_at > unixepoch()-60");
  const reserve = db.prepare("INSERT INTO luna_requests(command_id) VALUES (?)");
  const record = db.prepare("UPDATE luna_requests SET elapsed_ms=?, tokens=?, intent=? WHERE command_id=?");
  const previous = db.prepare("SELECT intent FROM luna_requests WHERE command_id=?");

  async function diagnosisHint(id: number, text: string, message: string) {
    if (!classify || !isNominationRequest(text) || previous.get(id) || Number(recent.get()?.n) >= 6) return "";
    const reason = message.startsWith("Não consegui separar") || message.startsWith("Faltou fechar") ? "formato"
      : message.includes("não aceita autor separado") || message.includes("é uma categoria de pessoa") || message.startsWith("Texto livre usa") ? "tipo"
      : message.startsWith("Para informar o autor") ? "resposta" : null;
    if (!reason) return "";
    const shape = text.trim().replace(/^\S+\s+\S+\s*/u, "").replace(/[^"“”\s]+/gu, word =>
      word.startsWith("@") ? "@" : /^\d+$/u.test(word) ? "N" : "x").replace(/\s+/gu, " ").slice(0, 120);
    reserve.run(id);
    const start = Date.now();
    try {
      const result = await diagnose(`${reason}: ${shape}`);
      record.run(Date.now() - start, result.tokens, result.intent, id);
      if (reason === "formato" && result.intent === "autor") return '\nPara uma frase, coloque o autor entre aspas: !agua indicar 1 "Frase" "Autor".';
      if (reason === "formato" && result.intent === "aspas") return "\nConfira se cada campo tem aspas de abertura e fechamento.";
      if (reason === "tipo" && result.intent === "tipo") return "\nEm !agua categorias, procure o tipo Frase ao lado do nome.";
      if (reason === "resposta" && result.intent === "resposta") return "\nSe estiver respondendo à frase original, informe só a categoria.";
    } catch {
      record.run(Date.now() - start, null, null, id);
    }
    return "";
  }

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
  let active = 0;
  let exclusive = false;

  async function worker() {
    while (transport && !exclusive && active < MAX_CONCURRENT_COMMANDS) {
      const channel = transport;
      const job = next.get(group);
      if (!job) return;
      // Access changes and category creation affect the meaning of subsequent commands.
      const barrier = job.command === "dev_access" || job.command === "dev_remove" || job.command === "dev_edit" ||
        (job.command === "dev_write" && isCategoryRequest(job.content));
      if (barrier && active) return;
      if (!claim.run(job.id).changes) continue;
      active++;
      exclusive = barrier;
      try {
        const key = {
          remoteJid: group, id: String(job.message_id), fromMe: Boolean(job.from_me),
          participant: typeof job.sender_id === "string" ? job.sender_id : undefined,
        };
        let stage = "group_verification";
        let replyStarted = false;
        let failure: string | null = null;
        try {
          await channel.verify();
          if (channel !== transport) {
            retry.run(job.id);
            continue;
          }
          stage = "reaction";
          await channel.react(key, "🤖");
          if (channel !== transport) {
            retry.run(job.id);
            continue;
          }
          stage = "classification";
          const command = job.command === "dev_remove" || job.command === "dev_edit" || job.command === "preview" || job.command === "dev_write" || job.command === "dev_access" ||
            job.command === "access_help" || job.command === "category_help"
            ? job.command : await resolveIntent(Number(job.id), String(job.content)).catch(() => "classification_failed" as const);
          stage = "reaction";
          if (command !== "ping") {
            stage = "query";
            let response: string;
            let imagePreview: string | undefined;
            const previewReply = async () => {
              const preview = await previewNomination(db, group, key.id, productionCategories, stageMedia);
              if (!preview.valid && !("pending" in preview && preview.pending)) failure = "incomplete_preview";
              return preview.text;
            };
            if ((command === "dev_remove" || command === "dev_edit" || command === "dev_write" || command === "dev_access") && devWriter) {
              stage = command;
              try {
                const result = await devWriter(key.id);
                if ("preview" in result) imagePreview = result.preview;
                response = result.status === "preview" ? await previewReply() : prefix + result.message;
                if (result.status === "rejected") {
                  failure = "dev_rejected";
                  response += await diagnosisHint(Number(job.id), String(job.content), result.message).catch(() => "");
                }
              } catch {
                failure = "dev_uncertain";
                response = command === "dev_access" ? prefix + "Não consegui confirmar a permissão. Consulte !agua acesso."
                  : command === "dev_edit" ? prefix + "Não consegui confirmar a edição. Confira !agua indicacoes."
                  : command === "dev_remove" ? prefix + "Não consegui confirmar a remoção. Confira !agua indicacoes."
                  : `${prefix}Não consegui confirmar se o cadastro foi salvo. Confira ${isCategoryRequest(job.content) ? "!agua categorias" : "!agua indicacoes"} antes de repetir.`;
              }
            } else if (command === "category_help" || command === "dev_edit" || command === "dev_remove" || command === "dev_write" || command === "dev_access" || command === "access_help") {
              response = "Cadastros e permissões exigem uma nova mensagem com o modo DEV ativo.";
              failure = "dev_disabled";
            } else if (command === "comandos") {
              response = formatAwardHelp(Boolean(devWriter), Boolean(classify), production);
            } else if (command === "site") {
              response = "https://agua-awards.vercel.app";
            } else if (command === "register") {
              const result = db.prepare("SELECT registered FROM registration_results WHERE group_id=? AND message_id=?").get(group, key.id);
              response = result?.registered ? "Seu perfil já foi identificado automaticamente pelo WhatsApp."
                : "O WhatsApp ainda não forneceu todos os dados do seu perfil. Não envie seu número no grupo.";
              if (!result?.registered) failure = "incomplete_registration";
              else if (devWriter && syncRegistration) {
                const status = access();
                let participant = status.get(group, key.id);
                if (participant && (production ? participant.allowed || !participant.decided : !participant.allowed && !participant.decided)) {
                  try {
                    await syncRegistration(key.id);
                  } catch {
                    failure = "registration_sync";
                  }
                  participant = status.get(group, key.id);
                }
                if (production && failure === "registration_sync") {
                  response = "Não consegui confirmar o cadastro no site. Tente !agua cadastro novamente.";
                } else if (participant?.allowed) {
                  failure = null;
                  response = "Cadastro confirmado! Você já pode consultar e criar categorias e indicações. Use !agua site para acessar o app.";
                } else if (participant?.decided) {
                  response = "Cadastro identificado. Seus envios pelo bot estão suspensos. Fale com a organização.";
                } else {
                  response = failure ? "Seu cadastro está em sincronização. Confira !agua acesso em alguns segundos."
                    : "Cadastro identificado. A organização precisa conferir o vínculo da sua conta antes de liberar envios.";
                  failure ??= "registration_unlinked";
                }
              }
            } else if (command === "preview") {
              response = await previewReply();
            } else if (command === "classification_failed") {
              failure = "classification";
              response = "Não consegui interpretar a pergunta agora. Tente !agua site, !agua categorias, !agua indicacoes ou !agua ranking.";
            } else if (command === "desconhecido") {
              failure = "unknown_intent";
              response = "Não reconheci o pedido. Envie !agua comandos para ver a lista completa.";
            } else {
              try {
                response = await query(command);
              } catch {
                failure = "query";
                response = `A consulta falhou. Tente novamente em alguns segundos com !agua ${command}.`;
              }
            }
            if (channel !== transport) {
              retry.run(job.id);
              continue;
            }
            stage = "reply_uncertain";
            markReply.run(job.id);
            replyStarted = true;
            const proposal = db.prepare("SELECT source FROM nomination_choices WHERE group_id=? AND original=?").get(group, key.id);
            const prompt = await channel.reply(key, String(job.content), response, typeof proposal?.source === "string" ? proposal.source : undefined, imagePreview);
            if (proposal) db.prepare("UPDATE nomination_choices SET opened=unixepoch(),prompt=? WHERE group_id=? AND original=?").run(prompt || null, group, key.id);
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
      } finally {
        active--;
        exclusive = false;
      }
      // A barrier can leave just this worker running. Refill the other slots.
      if (barrier) return drain();
    }
  }

  async function drain(): Promise<void> {
    const slots = MAX_CONCURRENT_COMMANDS - active;
    await Promise.all(Array.from({ length: slots }, () => worker()));
  }

  return {
    connect(channel: CommandTransport) { transport = channel; return drain(); },
    disconnect() { transport = undefined; },
    drain,
  };
}
