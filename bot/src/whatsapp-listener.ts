import { lunaQuestion } from "./luna-intent.ts";
import { parseAwardCommand } from "./award-commands.ts";
import { createInterface } from "node:readline";
import { createWhatsappSandbox } from "./whatsapp-sandbox.ts";
import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import makeWASocket, { DisconnectReason, useMultiFileAuthState as loadSession } from "baileys";
import pino from "pino";
import { createRotatingLog } from "./rotating-log.ts";
import QRCode from "qrcode";
import { createGroupInbox, parseGroupJid } from "./group-inbox.ts";

process.umask(0o077);
const listGroups = process.argv.includes("--groups");
const group = listGroups ? undefined : parseGroupJid(process.env.WHATSAPP_GROUP_JID);
mkdirSync("data", { recursive: true });
const log = pino({ base: null, timestamp: pino.stdTimeFunctions.isoTime }, pino.multistream([
  { stream: process.stdout },
  { stream: createRotatingLog("data/bot.log",
    Number(process.env.BOT_LOG_MAX_BYTES ?? 5_242_880),
    Number(process.env.BOT_LOG_KEEP ?? 3)) },
]));
const capture = group ? createGroupInbox(new DatabaseSync("data/messages.sqlite"), group) : undefined;
const enableLuna = process.argv.includes("--luna");
const sandbox = group && process.argv.includes("--sandbox")
  ? createWhatsappSandbox(new DatabaseSync("data/test-messages.sqlite"), group, process.env.WHATSAPP_TEST_GROUP_JID, enableLuna)
  : undefined;
let currentSocket: ReturnType<typeof makeWASocket> | undefined;
if (sandbox && process.stdin.isTTY) {
  createInterface({ input: process.stdin, terminal: false }).on("line", async line => {
    const command = parseAwardCommand(`!agua ${line.trim()}`) ?? (enableLuna && lunaQuestion(line));
    if (line.trim() !== "teste" && !command) return;
    if (!currentSocket) {
      console.log("Aguarde a conexão do WhatsApp.");
      return;
    }
    try {
      console.log(command ? await sandbox.sendCommand(currentSocket, command) : await sandbox.run(currentSocket));
    } catch {
      console.error("Teste inconclusivo: confira o grupo, a conexão e o ACK. Sem reenvio automático.");
    }
  });
}
const { state, saveCreds } = await loadSession("data/session");
let retries = 0;
let saving = Promise.resolve();

function stopListener(reason: string): never {
  log.error(reason);
  process.exit(1);
}

function reportQueueFailure() {
  console.error("Falha na fila de testes. Verifique o SQLite antes de reiniciar a sandbox.");
}

function connectWhatsApp() {
  const socket = makeWASocket({
    auth: state,
    logger: pino({ level: "silent" }),
    markOnlineOnConnect: false,
    emitOwnEvents: true,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
  });
  let closed = false;
  socket.ev.on("creds.update", () => {
    saving = saving.then(saveCreds).catch(() => stopListener("Erro ao salvar sessão."));
  });
  if (capture) {
    socket.ev.on("messages.upsert", ({ messages }) => {
      try {
        const batch = capture(messages);
        if (batch) log.info(batch, "Lote do grupo processado");
      } catch {
        stopListener("Falha ao gravar mensagens. Verifique o SQLite e o espaço em disco.");
      }
      try {
        const result = currentSocket === socket && sandbox?.capture(messages);
        if (result) {
          console.log("Meu only · SQLite de testes", result);
          if (result.inserted) void sandbox?.queue.drain().catch(reportQueueFailure);
        }
      } catch {
        console.error("Falha ao gravar no banco de testes.");
      }
    });
  }

  socket.ev.on("connection.update", async ({ connection, qr, lastDisconnect }) => {
    if (qr) {
      console.log("WhatsApp → Aparelhos conectados → Conectar aparelho");
      console.log(await QRCode.toString(qr, { type: "terminal", small: true }));
    }
    if (connection === "open") {
      retries = 0;
      if (!listGroups) {
        log.info("WhatsApp conectado. Monitorando o grupo configurado.");
        if (sandbox) {
          try {
            await sandbox.verify(socket);
            if (closed) return;
            currentSocket = socket;
            void sandbox.startWorker(socket).catch(reportQueueFailure);
            console.log("Sandbox ativa · Meu only ·", enableLuna ? "GPT-6 Luna low · !agua <pergunta>" : "comandos diretos");
          } catch {
            if (currentSocket === socket) currentSocket = undefined;
            console.error("Sandbox desativada: não foi possível validar o Meu only.");
          }
        }
        return;
      }
      try {
        const groups = await socket.groupFetchAllParticipating();
        for (const { id, subject } of Object.values(groups)) {
          console.log(id, JSON.stringify(subject));
        }
        await saving;
        process.exit(0);
      } catch {
        stopListener("Falha ao listar grupos. Execute npm run groups novamente.");
      }
    }
    if (connection !== "close") return;
    closed = true;
    if (currentSocket === socket) {
      sandbox?.queue.disconnect();
      currentSocket = undefined;
    }
    const error = lastDisconnect?.error;
    const output = error && "output" in error ? error.output : undefined;
    const code = output && typeof output === "object" && "statusCode" in output
      ? Number(output.statusCode) : 0;
    await saving;
    if ([DisconnectReason.loggedOut, DisconnectReason.badSession, DisconnectReason.forbidden,
      DisconnectReason.connectionReplaced, DisconnectReason.multideviceMismatch].includes(code)) {
      stopListener(`Sessão indisponível (${code}). Verifique os aparelhos conectados.`);
    }
    const delay = Math.min(30, 2 ** retries++);
    log.warn({ code }, `WhatsApp desconectado. Reconexão em ${delay}s.`);
    setTimeout(connectWhatsApp, delay * 1000);
  });
}

connectWhatsApp();
