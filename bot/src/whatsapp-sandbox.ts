import { createRosterCompletion, registerMainSender, syncMainRoster, verifyMainGroup, type ProductionWhatsApp } from "./production-whatsapp.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { setPanelOwner } from "../../src/lib/whatsapp-panel.ts";
import { createDevWriter } from "./dev-whatsapp.ts";
import { createParticipantRegistration } from "./participant-registration.ts";
import { createNominationMedia, downloadProfilePhoto } from "./nomination-media.ts";
import { createPreviewContext } from "./nomination-preview.ts";
import { createRepeatFilter } from "./command-repeats.ts";
import { createCommandQueue } from "./command-queue.ts";
import { classifyLunaIntent, lunaQuestion } from "./luna-intent.ts";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { generateMessageIDV2, type BinaryNode, type WASocket, type WAMessage } from "baileys";
import { createGroupInbox, parseGroupJid } from "./group-inbox.ts";

/** Never fall back to the main group, even when test configuration is missing. */
export function testGroupJid(main: string, candidate: string | undefined) {
  if (!candidate || candidate === main) throw new Error("Configure WHATSAPP_TEST_GROUP_JID diferente do grupo principal.");
  return parseGroupJid(candidate);
}

/** Check both the pinned JID and the current subject before enabling real tests. */
export async function verifyTestGroup(socket: { groupMetadata(id: string): Promise<{ id: string; subject: string }> }, group: string) {
  const metadata = await socket.groupMetadata(group);
  if (metadata.id !== group || metadata.subject.trim().toLowerCase() !== "grupo teste") {
    throw new Error("Grupo de teste não corresponde ao Grupo teste.");
  }
}

/** A local echo is not proof of delivery: require the matching WhatsApp stanza ACK. */
async function sendWithAck(socket: WASocket, group: string, content: Parameters<WASocket["sendMessage"]>[1], quoted?: WAMessage) {
  const messageId = generateMessageIDV2(socket.user?.id);
  const event = "CB:ack,class:message";
  const ack = Promise.withResolvers<void>();
  function onAck({ attrs }: BinaryNode) {
    if (attrs.id !== messageId || attrs.from !== group) return;
    if (attrs.error) ack.reject(new Error("Envio rejeitado"));
    else ack.resolve();
  }
  socket.ws.on(event, onAck);
  const timer = setTimeout(() => ack.reject(new Error("ACK não confirmado")), 15_000);
  try {
    const [message] = await Promise.all([socket.sendMessage(group, content, { messageId, quoted }), ack.promise]);
    if (!message || message.key.id !== messageId) throw new Error("ID de envio inesperado");
    return message;
  } finally {
    clearTimeout(timer);
    socket.ws.off(event, onAck);
  }
}

// Reuse the same verified testing-account checks as the periodic sync before
// announcing success. Do not forward the listener's WhatsApp or MCP credentials.
async function syncRegistration() {
  await promisify(execFile)(process.execPath, [
    "--env-file=.env.development.local", "scripts/sync-dev-participants.mjs", "--once",
  ], {
    cwd: new URL("../../", import.meta.url), timeout: 20_000,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "development" },
  });
}

/** One opt-in test inbox on the existing connection, backed by a dedicated database. */
export function createWhatsappSandbox(db: DatabaseSync, main: string, candidate: string | undefined, enableLuna = false, devWrite = false) {
  return createGroupWorker(db, testGroupJid(main, candidate), enableLuna, devWrite);
}

export function createMainWorker(db: DatabaseSync, main: string, production: ProductionWhatsApp) {
  return createGroupWorker(db, parseGroupJid(main), true, true, production);
}

function createGroupWorker(db: DatabaseSync, group: ReturnType<typeof parseGroupJid>, enableLuna: boolean, devWrite: boolean, production?: ProductionWhatsApp) {
  const verify = production ? verifyMainGroup : verifyTestGroup;
  const label = production ? "Grupo principal" : "Grupo teste";
  const media = createNominationMedia(db, group);
  const completeProfile = production && createRosterCompletion(db, group, production.register);
  const capture = createGroupInbox(db, group, message => {
    filterRepeat(message);
    saveContext(message);
    media.observe(message);
    if (completeProfile) queueMicrotask(() => {
      void completeProfile(message).catch(() => console.error("Perfil pendente. Nova tentativa na próxima mensagem."));
    });
  });
  const participants = createParticipantRegistration(db, group);
  const saveContext = createPreviewContext(db, participants);
  let connected: WASocket | undefined;
  const writer = devWrite ? createDevWriter(db, group, participants.ownerProfile, media.stage, production?.submit, production?.listCategories, async (jid, own) => {
    const target = own ? connected?.user?.id : jid;
    if (!connected || !target) return;
    return downloadProfilePhoto(await connected.profilePictureUrl(target, "image", 5000));
  }) : undefined;
  const sync = production ? (id: string) => registerMainSender(db, group, id, production.register) : devWrite ? syncRegistration : undefined;
  const queue = createCommandQueue(db, group, production?.query, enableLuna ? classifyLunaIntent : undefined, media.stage, writer, sync, production?.listCategories);
  const filterRepeat = createRepeatFilter(db, group);
  const saved = db.prepare("SELECT quoted_message_id FROM messages WHERE group_id = ? AND whatsapp_message_id = ? AND from_me = 1");
  let active = false;
  return {
    group,
    capture,
    queue,
    async diagnose(socket: WASocket) {
      await verifyTestGroup(socket, group);
      const groups = Object.values(await socket.groupFetchAllParticipating());
      const matches = groups.filter(item => item.subject.toLowerCase().replace(/[^a-z]/g, "") === "grupoteste");
      console.log("Grupo teste · grupos com nome equivalente:", matches.length, "ID confirmado:", matches.some(item => item.id === group));
      const text = "🔎 Água Awards · teste de sincronização";
      const savedMarker = db.prepare(`SELECT whatsapp_message_id, sent_at_seconds FROM messages
        WHERE group_id=? AND from_me=1 AND content=? AND sent_at_seconds>unixepoch()-1800
        ORDER BY rowid DESC LIMIT 1`).get(group, text);
      if (savedMarker) {
        await socket.fetchMessageHistory(20, { remoteJid: group, fromMe: true, id: String(savedMarker.whatsapp_message_id) },
          Number(savedMarker.sent_at_seconds) * 1000);
      } else {
        const marker = await sendWithAck(socket, group, { text });
        await socket.fetchMessageHistory(20, marker.key, Number(marker.messageTimestamp) * 1000);
      }
    },
    startWorker(socket: WASocket) {
      connected = socket;
      const registered = participants.connect(() => socket.user);
      setPanelOwner(db, group, devWrite ? participants.ownerProfile()?.phone ?? null : null);
      console.log(registered ? "Perfil da conta sincronizado." : "Perfil do WhatsApp incompleto. Aguardando metadados.");
      return queue.connect({
        async verify() { await verify(socket, group); },
        async reply(key, original, text, source, preview) {
          const sent = await sendWithAck(socket, group, preview ? { image: Buffer.from(preview, "base64"), caption: text } : { text }, (source && media.quote(source)) || { key, message: { conversation: original } });
          console.log(`${label} · resposta confirmada pelo servidor`);
          return sent.key.id ?? undefined;
        },
        async react(key, text) {
          await sendWithAck(socket, group, { react: { key, text } });
          console.log(`${label} · reação ${text} confirmada pelo servidor`);
        },
      });
    },
    async sendCommand(socket: WASocket, command: string) {
      if (!lunaQuestion(`!agua ${command}`)) throw new Error("Comando inválido");
      await verifyTestGroup(socket, group);
      await sendWithAck(socket, group, { text: `!agua ${command}` });
      return "Comando enviado ao Grupo teste. Aguardando execução pela fila.";
    },
    async verify(socket: WASocket) {
      if (!production) return verifyTestGroup(socket, group);
      const metadata = await verifyMainGroup(socket, group);
      const counts = await syncMainRoster(db, group, metadata.participants,
        lid => socket.signalRepository.lidMapping.getPNForLID(lid), production.enroll);
      console.log("Cadastro do grupo principal sincronizado:", counts);
    },
    async simulate(socket: WASocket) {
      if (devWrite) return "Simulação desativada em DEV.";
      if (active) return "Teste já em andamento.";
      active = true;
      try {
        await verifyTestGroup(socket, group);
        const original = await sendWithAck(socket, group, { text: "🧪 Teste: hoje eu chego cedo!" });
        await sendWithAck(socket, group, { text: '!agua indicar "Frase do ano"' }, original);
        return "Simulação enviada à fila do Grupo teste.";
      } finally {
        active = false;
      }
    },
    async run(socket: WASocket) {
      if (active) return "Teste já em andamento.";
      active = true;
      try {
        await verifyTestGroup(socket, group);
        const original = await sendWithAck(socket, group, { text: `🧪 Água Awards · ${randomUUID().slice(0, 8)}` });
        const reply = await sendWithAck(socket, group, { text: "Teste de resposta e captura" }, original);
        await sendWithAck(socket, group, { react: { key: original.key, text: "👍" } });
        if (!original.key.id || !reply.key.id || !saved.get(group, original.key.id) ||
            saved.get(group, reply.key.id)?.quoted_message_id !== original.key.id) {
          return "Envios confirmados, mas captura ou citação não confirmada no banco de testes.";
        }
        return "Teste OK: servidor confirmou texto, resposta e reação. Citação validada no SQLite de testes.";
      } finally {
        active = false;
      }
    },
  };
}
