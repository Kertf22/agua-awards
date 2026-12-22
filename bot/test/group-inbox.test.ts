import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createGroupInbox, parseGroupJid } from "../src/group-inbox.ts";

test("rejeita configuração ausente e conversas privadas", () => {
  for (const id of [undefined, "", "123@s.whatsapp.net", "*@g.us"]) {
    assert.throws(() => parseGroupJid(id));
  }
});

test("filtra o lote inteiro, preserva citações e ignora reentregas", () => {
  const db = new DatabaseSync(":memory:");
  const group = parseGroupJid("123-456@g.us");
  const capture = createGroupInbox(db, group);
  const batch = Array.from({ length: 1000 }, (_, i) => ({
    key: { remoteJid: group, id: String(i), participant: "123@lid" },
    messageTimestamp: 123456,
    message: { conversation: `Texto ${i}` },
  }));
  assert.deepEqual(capture(batch), { inserted: 1000, duplicates: 0 });
  assert.deepEqual(capture(batch), { inserted: 0, duplicates: 1000 });
  capture(["999@g.us", "123@s.whatsapp.net"].map(remoteJid => ({
    key: { remoteJid, id: "privado" }, message: { conversation: "fora" },
  })));
  capture([{ key: { remoteJid: group, id: "resposta", fromMe: true },
    message: { extendedTextMessage: { text: "sim", contextInfo: { stanzaId: "100" } } } }]);
  assert.equal(db.prepare("SELECT count(*) AS total FROM messages").get()?.total, 1001);
  const reply = db.prepare("SELECT * FROM messages WHERE from_me = 1").get();
  assert.equal(reply?.content, "sim");
  assert.equal(reply?.quoted_message_id, "100");
  db.close();
});
