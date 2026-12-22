import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import makeWASocket, { DisconnectReason, useMultiFileAuthState as loadSession } from "baileys";
import pino from "pino";
import QRCode from "qrcode";
import { createGroupInbox, parseGroupJid } from "./group-inbox.ts";

process.umask(0o077);
const listGroups = process.argv.includes("--groups");
const group = listGroups ? undefined : parseGroupJid(process.env.WHATSAPP_GROUP_JID);
mkdirSync("data", { recursive: true });
const log = pino({ base: null, timestamp: pino.stdTimeFunctions.isoTime }, pino.multistream([
  { stream: process.stdout },
  { stream: pino.destination({ dest: "data/bot.log", sync: true }) },
]));
const capture = group ? createGroupInbox(new DatabaseSync("data/messages.sqlite"), group) : undefined;
const { state, saveCreds } = await loadSession("data/session");
let retries = 0;
let saving = Promise.resolve();

function stopListener(reason: string): never {
  log.error(reason);
  process.exit(1);
}

function connectWhatsApp() {
  const socket = makeWASocket({
    auth: state,
    logger: pino({ level: "silent" }),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
  });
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
