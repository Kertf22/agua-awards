import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createWhatsappSandbox, testGroupJid, verifyTestGroup } from "../src/whatsapp-sandbox.ts";
import { createGroupInbox, parseGroupJid } from "../src/group-inbox.ts";

const main = parseGroupJid("100@g.us");
const sandbox = parseGroupJid("200@g.us");

test("bloqueia o grupo principal, ausência de ID, nome divergente e ID divergente", async () => {
  for (const id of [undefined, main, "123@s.whatsapp.net"]) assert.throws(() => testGroupJid(main, id));
  const verify = (id: string, subject: string) => verifyTestGroup({ groupMetadata: async () => ({ id, subject }) }, sandbox);
  await assert.rejects(verify(main, "Grupo teste"));
  await assert.rejects(verify(sandbox, "Outro grupo"));
  await assert.rejects(verify(sandbox, "Meu only"));
  await verify(sandbox, "Grupo teste");
  await verify(sandbox, " GRUPO TESTE ");
});

test("mantém os bancos isolados com lote misto e reentrega", () => {
  const production = new DatabaseSync(":memory:");
  const staging = new DatabaseSync(":memory:");
  const save = createGroupInbox(production, main);
  const { capture } = createWhatsappSandbox(staging, main, sandbox);
  const messages = [main, sandbox, "300@g.us"].map(remoteJid => ({
    key: { remoteJid, id: "1" }, message: { conversation: "teste" },
  }));
  save(messages);
  capture(messages);
  assert.deepEqual(capture(messages), { inserted: 0, duplicates: 1 });
  const groups = (db: DatabaseSync) => db.prepare("SELECT group_id FROM messages").all().map(row => row.group_id);
  assert.deepEqual(groups(production), [main]);
  assert.deepEqual(groups(staging), [sandbox]);
  production.close();
  staging.close();
});
