import test from "node:test";
import assert from "node:assert/strict";
import type { WAMessage } from "baileys";
import { createSandboxSync } from "../src/sandbox-sync.ts";

const group = "123@g.us";
const key = { remoteJid: group, id: "sticker", fromMe: true };
const sticker = { key, message: { stickerMessage: {} } };
const reply = { key: { ...key, id: "command" }, message: { extendedTextMessage: {
  text: "!agua indica essa figurinha para Piores figurinhas", contextInfo: { stanzaId: key.id },
} } };

test("mantém os envios do celular durante a validação, sem capturar outro grupo", () => {
  const inbox: WAMessage[] = [];
  const sync = createSandboxSync(group, batch => inbox.push(...batch));
  const counts = sync.receive([sticker, { ...reply, key: { ...key, remoteJid: "456@g.us" } }, reply]);
  assert.deepEqual(counts, { total: 2, own: 2, stickers: 1, nominations: 1, quoted: 1, missing: 0 });
  assert.equal(inbox.length, 0);
  sync.activate();
  sync.activate();
  assert.deepEqual(inbox, [sticker, reply]);
});

test("aceita recuperação de conteúdo ausente, não edições arbitrárias", () => {
  const inbox: WAMessage[] = [];
  const sync = createSandboxSync(group, batch => inbox.push(...batch));
  sync.activate();
  assert.equal(sync.receive([{ key }])?.missing, 1);
  sync.repair([sticker, reply]);
  sync.repair([sticker]);
  assert.deepEqual(inbox, [sticker]);
});

test("descarta mensagens pendentes quando a validação falha ou a sessão cai", () => {
  const sync = createSandboxSync(group, () => assert.fail("não processar"));
  sync.receive([sticker, reply]);
  sync.close();
  sync.activate();
  sync.receive([reply]);
});
