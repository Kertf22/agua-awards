import { createSandboxSync, summarizeSandboxBatch } from "./sandbox-sync.ts";
import { lunaQuestion } from "./luna-intent.ts";
import { parseAwardCommand } from "./award-commands.ts";
import { createInterface } from "node:readline";
import { createWhatsappSandbox } from "./whatsapp-sandbox.ts";
import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import makeWASocket, { proto, type BinaryNode, DisconnectReason, useMultiFileAuthState as loadSession } from "baileys";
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
const sandboxOnly = process.argv.includes("--sandbox-only");
if (sandboxOnly && (!process.argv.includes("--sandbox") || listGroups)) {
  throw new Error("--sandbox-only exige --sandbox e não permite --groups.");
}
const capture = group && !sandboxOnly ? createGroupInbox(new DatabaseSync("data/messages.sqlite"), group) : undefined;
const enableLuna = process.argv.includes("--luna");
const devWrite = process.argv.includes("--dev-write");
if (devWrite && (!process.env.MCP_DEV_WRITE_TOKEN || !process.argv.includes("--sandbox"))) {
  throw new Error("Escrita DEV exige sandbox e MCP_DEV_WRITE_TOKEN.");
}
const sandbox = group && process.argv.includes("--sandbox")
  ? createWhatsappSandbox(new DatabaseSync("data/test-messages.sqlite"), group, process.env.WHATSAPP_TEST_GROUP_JID, enableLuna, devWrite)
  : undefined;
let historyUntil = 0;
let currentSocket: ReturnType<typeof makeWASocket> | undefined;
if (sandbox && process.stdin.isTTY) {
  createInterface({ input: process.stdin, terminal: false }).on("line", async line => {
    const command = parseAwardCommand(`!agua ${line.trim()}`) ?? (enableLuna && lunaQuestion(line));
    if (!["teste", "simular", "diagnostico"].includes(line.trim()) && !command) return;
    if (!currentSocket) {
      console.log("Aguarde a conexão do WhatsApp.");
      return;
    }
    try {
      if (line.trim() === "diagnostico") {
        if (historyUntil > Date.now()) return;
        historyUntil = Date.now() + 60_000;
        await sandbox.diagnose(currentSocket);
        console.log("Grupo teste · histórico solicitado ao celular (somente contagens).");
        return;
      }
      if (devWrite && (line.trim() === "simular" || command && !parseAwardCommand(`!agua ${line.trim()}`))) {
        console.log("Em DEV, envie pedidos de cadastro pelo celular. Simulação desativada.");
        return;
      }
      if (line.trim() === "simular") console.log(await sandbox.simulate(currentSocket));
      else console.log(command ? await sandbox.sendCommand(currentSocket, command) : await sandbox.run(currentSocket));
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
    shouldSyncHistoryMessage: ({ syncType }) =>
      historyUntil > Date.now() && syncType === proto.HistorySync.HistorySyncType.ON_DEMAND,
  });
  let closed = false;
  socket.ev.on("creds.update", () => {
    saving = saving.then(saveCreds).catch(() => stopListener("Erro ao salvar sessão."));
  });
  const sync = sandbox && createSandboxSync(sandbox.group, messages => {
    try {
      const result = sandbox.capture(messages);
      if (result?.inserted) void sandbox.queue.drain().catch(reportQueueFailure);
    } catch (error) {
      log.warn({ code: error instanceof Error && "code" in error ? error.code : "unknown" }, "Grupo teste · falha ao gravar lote");
    }
  });
  if (sandbox && sync) {
    socket.ws.on("CB:message", ({ attrs }: BinaryNode) => {
      if (attrs.from === sandbox.group || attrs.recipient === sandbox.group) log.info("Grupo teste · pacote recebido");
    });
    socket.ev.on("messages.update", updates => {
      const stats = sync.repair(updates.map(({ key, update }) => ({ ...update, key })));
      if (stats) log.info(stats, "Grupo teste · conteúdo recuperado");
    });
    socket.ev.on("messaging-history.set", ({ messages, chats, syncType }) => {
      if (currentSocket !== socket || Date.now() > historyUntil || syncType !== proto.HistorySync.HistorySyncType.ON_DEMAND) return;
      const scoped = messages.filter(m => m.key.remoteJid === sandbox.group);
      const recent = scoped.filter(m => Number(m.messageTimestamp) >= Date.now()/1000 - 1800);
      const latest = Math.max(0, ...scoped.map(m => Number(m.messageTimestamp) || 0));
      log.info({
        groupFound: chats.some(chat => chat.id === sandbox.group),
        returned: messages.length, matching: scoped.length,
        latestSecondsAgo: latest ? Math.floor(Date.now()/1000) - latest : null,
        ...summarizeSandboxBatch(recent),
      }, "Grupo teste · histórico dos últimos 30 minutos");
    });
  }
  if (capture || sync) {
    socket.ev.on("messages.upsert", ({ messages, type }) => {
      try {
        const batch = capture?.(messages);
        if (batch) log.info(batch, "Lote do grupo processado");
      } catch {
        stopListener("Falha ao gravar mensagens. Verifique o SQLite e o espaço em disco.");
      }
      const stats = sync?.receive(messages);
      if (stats) log.info({ type, ...stats }, "Grupo teste · lote recebido");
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
        log.info(sandboxOnly ? "WhatsApp conectado. Captura principal desativada." : "WhatsApp conectado. Monitorando o grupo configurado.");
        if (sandbox) {
          try {
            await sandbox.verify(socket);
            if (closed) return;
            currentSocket = socket;
            void sandbox.startWorker(socket).catch(reportQueueFailure);
            sync?.activate();
            if (devWrite) console.log("Escrita DEV · testing · conta conectada e participantes autorizados");
            console.log("Sandbox ativa · Grupo teste ·", enableLuna ? "GPT-6 Luna low · !agua <pergunta>" : "comandos diretos");
          } catch {
            sync?.close();
            if (currentSocket === socket) currentSocket = undefined;
            console.error("Sandbox desativada: não foi possível validar o Grupo teste.");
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
    sync?.close();
    historyUntil = 0;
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
