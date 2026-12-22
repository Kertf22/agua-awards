import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createWhatsappSandbox } from "../src/whatsapp-sandbox.ts";

const group = "200@g.us";
const ping = (id: string, text = "!agua ping") => ({
  key: { id, remoteJid: group, participant: "111@lid" }, message: { conversation: text },
});
const verify = async () => {};
const reply = async () => { throw new Error("ping não deve responder com texto"); };

test("fila serial, sem reexecução por eco, duplicata, legenda ou grupo principal", async () => {
  const db = new DatabaseSync(":memory:");
  const { capture, queue } = createWhatsappSandbox(db, "100@g.us", group);
  const first = ping("1");
  capture([first, first, ping("2", " !AGUA PING "), ping("3", "!agua ping extra"),
    { ...ping("4"), key: { id: "4", remoteJid: "100@g.us" } },
    { ...ping("5"), message: { imageMessage: { caption: "!agua ping" } } }]);
  const calls: string[] = [];
  await queue.connect({ verify, reply, async react(key, emoji) {
    assert.equal(key.remoteJid, group);
    assert.equal(key.participant, "111@lid");
    calls.push(`${key.id}${emoji}`);
    capture([first]);
    await queue.drain();
  } });
  await queue.drain();
  assert.deepEqual(calls, ["1🤖", "1👍", "2🤖", "2👍"]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM commands WHERE status='completed'").get()?.n, 2);
  db.close();
});

test("registra falha e tenta ❌ somente se o grupo foi verificado", async () => {
  const db = new DatabaseSync(":memory:");
  const { capture, queue } = createWhatsappSandbox(db, "100@g.us", group);
  capture([ping("1"), ping("2")]);
  const calls: string[] = [];
  let checks = 0;
  await queue.connect({
    reply,
    async verify() { if (++checks === 2) throw new Error("Grupo inválido"); },
    async react(_, emoji) {
      calls.push(emoji);
      if (emoji === "👍") throw new Error("sem ACK");
    },
  });
  assert.deepEqual(calls, ["🤖", "👍", "❌"]);
  assert.deepEqual(db.prepare("SELECT failure FROM commands WHERE status='failed' ORDER BY id").all()
    .map(row => row.failure), ["reaction", "group_verification"]);
  db.close();
});

test("reabre o SQLite, recupera tarefas interrompidas e preserva as concluídas", async t => {
  const dir = mkdtempSync(join(tmpdir(), "agua-ping-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "test.sqlite");
  const db = new DatabaseSync(path);
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  capture([ping("1"), ping("2"), ping("3")]);
  db.exec(`UPDATE commands SET status='completed' WHERE id=1;
    UPDATE commands SET status='processing', attempts=1 WHERE id=2;`);
  db.close();
  const reopened = new DatabaseSync(path);
  const { queue } = createWhatsappSandbox(reopened, "100@g.us", group);
  const ids: string[] = [];
  await queue.connect({ verify, reply, async react(key, emoji) { if (emoji === "👍" && key.id) ids.push(key.id); } });
  assert.deepEqual(ids, ["2", "3"]);
  assert.equal(reopened.prepare("SELECT attempts FROM commands WHERE id=2").get()?.attempts, 2);
  reopened.close();
});
