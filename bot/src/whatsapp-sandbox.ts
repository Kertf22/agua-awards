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
  if (metadata.id !== group || metadata.subject.trim().toLowerCase() !== "meu only") {
    throw new Error("Grupo de teste não corresponde ao Meu only.");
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

/** One opt-in test inbox on the existing connection, backed by a dedicated database. */
export function createWhatsappSandbox(db: DatabaseSync, main: string, candidate: string | undefined, enableLuna = false) {
  const group = testGroupJid(main, candidate);
  const capture = createGroupInbox(db, group);
  const queue = createCommandQueue(db, group, undefined, enableLuna ? classifyLunaIntent : undefined);
  const saved = db.prepare("SELECT quoted_message_id FROM messages WHERE group_id = ? AND whatsapp_message_id = ? AND from_me = 1");
  let active = false;
  return {
    capture,
    queue,
    startWorker(socket: WASocket) {
      return queue.connect({
        verify: () => verifyTestGroup(socket, group),
        async reply(key, original, text) {
          await sendWithAck(socket, group, { text }, { key, message: { conversation: original } });
          console.log("Meu only · resposta confirmada pelo servidor");
        },
        async react(key, text) {
          await sendWithAck(socket, group, { react: { key, text } });
          console.log(`Meu only · reação ${text} confirmada pelo servidor`);
        },
      });
    },
    async sendCommand(socket: WASocket, command: string) {
      if (!lunaQuestion(`!agua ${command}`)) throw new Error("Comando inválido");
      await verifyTestGroup(socket, group);
      await sendWithAck(socket, group, { text: `!agua ${command}` });
      return "Comando enviado ao Meu only. Aguardando execução pela fila.";
    },
    verify: (socket: WASocket) => verifyTestGroup(socket, group),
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
