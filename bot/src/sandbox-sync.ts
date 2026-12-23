import { getContentType, normalizeMessageContent, type WAMessage } from "baileys";
import { isNominationRequest } from "./nomination-preview.ts";

/** Count only sandbox events. Never log message bodies, phone numbers, IDs or media keys. */
export function summarizeSandboxBatch(messages: readonly WAMessage[]) {
  const counts = { total: messages.length, own: 0, stickers: 0, nominations: 0, quoted: 0, missing: 0 };
  for (const item of messages) {
    if (item.key.fromMe) counts.own++;
    const body = normalizeMessageContent(item.message);
    if (!body || !getContentType(body)) counts.missing++;
    if (body?.stickerMessage) counts.stickers++;
    if (isNominationRequest(body?.conversation ?? body?.extendedTextMessage?.text ?? body?.imageMessage?.caption)) counts.nominations++;
    if (body?.extendedTextMessage?.contextInfo?.stanzaId) counts.quoted++;
  }
  return counts;
}

/** One buffer per socket. Do not execute anything until the pinned group is verified. */
export function createSandboxSync(group: string, accept: (messages: WAMessage[]) => void) {
  let ready = false;
  let closed = false;
  const pending: WAMessage[] = [];
  const incomplete = new Set<string>();
  function receive(batch: WAMessage[]) {
    if (closed) return;
    const messages = batch.filter(item => item.key.remoteJid === group && item.key.id);
    if (!messages.length) return;
    const complete: WAMessage[] = [];
    for (const item of messages) {
      const id = item.key.id;
      if (!id) continue;
      if (!item.message || !getContentType(normalizeMessageContent(item.message) ?? {})) {
        incomplete.add(id);
        if (incomplete.size > 500) incomplete.delete(incomplete.values().next().value ?? "");
      } else {
        incomplete.delete(id);
        complete.push(item);
      }
    }
    if (ready) {
      if (complete.length) accept(complete);
    }
    else {
      pending.push(...complete);
      if (pending.length > 500) {
        console.warn("Grupo teste: limite de eventos durante validação atingido.");
        pending.splice(0, pending.length - 500);
      }
    }
    return summarizeSandboxBatch(messages);
  }
  return {
    receive,
    repair(messages: WAMessage[]) {
      // An edit to a previously stored message must never create a new command.
      return receive(messages.filter(m => m.key.id && m.message && incomplete.has(m.key.id)));
    },
    activate() {
      if (closed) return;
      ready = true;
      if (pending.length) accept(pending.splice(0));
    },
    close() { closed = true; pending.length = 0; incomplete.clear(); },
  };
}
