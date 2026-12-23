import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createCommandQueue } from "../src/command-queue.ts";
import { createGroupInbox } from "../src/group-inbox.ts";
import { createWhatsappSandbox } from "../src/whatsapp-sandbox.ts";

const group = "200@g.us";
const ping = (id: string, text = "!agua ping") => ({
  key: { id, remoteJid: group, participant: "111@lid" }, message: { conversation: text },
});
const anotherSender = (id: string) => ({ ...ping(id), key: { ...ping(id).key, participant: id + "@lid" } });
const verify = async () => {};
const reply = async () => { throw new Error("ping não deve responder com texto"); };

test("fila paralela, sem reexecução por eco, duplicata, legenda ou grupo principal", async () => {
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
  assert.deepEqual(calls, ["1🤖", "1👍"]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM commands WHERE status='completed'").get()?.n, 1);
  db.close();
});

test("registra falha e tenta ❌ somente se o grupo foi verificado", async () => {
  const db = new DatabaseSync(":memory:");
  const { capture, queue } = createWhatsappSandbox(db, "100@g.us", group);
  capture([ping("1"), anotherSender("2")]);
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
  capture([ping("1"), anotherSender("2"), anotherSender("3")]);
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

test("limita a três indicações inclusive em novos lotes e preserva a ordem de acesso e criação", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const capture = createGroupInbox(db, group);
  const gate = Promise.withResolvers<void>();
  const started: string[] = [];
  const finished: string[] = [];
  const queue = createCommandQueue(db, group, undefined, undefined, undefined, async id => {
    started.push(id);
    if (id === "1") await gate.promise;
    finished.push(id);
    return { status: "created", message: "ok" };
  });
  const command = (id: string, text = "!agua indicar Fotos") =>
    ({ ...ping(id, text), messageTimestamp: Math.floor(Date.now() / 1000) });
  capture([command("1"), command("2")]);
  const initial = queue.connect({ verify, async react() {}, async reply() {} });
  capture([command("3"), command("4"), command("5", "!agua revogar"),
    command("6", '!agua criar imagem "Outras"'), command("7", "!agua indicar Outras")]);
  const added = queue.drain();
  assert.equal(db.prepare("SELECT count(*) n FROM commands WHERE status='processing'").get()?.n, 3);
  await added;
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(started, ["1", "2", "3", "4"]);
  gate.resolve();
  await initial;
  assert.deepEqual(finished, ["2", "3", "4", "1", "5", "6", "7"]);
  assert.equal(db.prepare("SELECT count(*) n FROM commands WHERE status='completed' AND attempts=1").get()?.n, 7);
});

test("bloqueia repetição durante o processamento e por 5 s após sucesso, com nova tentativa após falha", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture, queue } = createWhatsappSandbox(db, "100@g.us", group);
  const ids: string[] = [];
  capture([ping("first")]);
  await queue.connect({ verify, reply, async react(key, emoji) {
    if (emoji !== "🤖") return;
    ids.push(String(key.id));
    if (key.id === "first") capture([ping("inflight")]);
    if (key.id === "failure") throw new Error("no ACK");
  } });
  capture([ping("recent"), anotherSender("second")]);
  await queue.drain();
  assert.deepEqual(ids, ["first", "second"]);
  db.exec("UPDATE commands SET finished_at=unixepoch()-5 WHERE message_id='first'");
  capture([ping("failure")]);
  await queue.drain();
  capture([ping("retry")]);
  await queue.drain();
  assert.deepEqual(ids, ["first", "second", "failure", "retry"]);
  assert.equal(db.prepare("SELECT count(*) n FROM messages").get()?.n, 6);
});

test("distingue originais, pessoas, legendas e fotos e agrupa comandos equivalentes", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group, true);
  const quoted = (id: string, stanzaId: string, text: string, mention?: string) => ({
    key: ping(id).key, message: { extendedTextMessage: { text, contextInfo: { stanzaId, mentionedJid: mention ? [mention] : [] } } },
  });
  const photo = (id: string, hash: number) => ({
    key: ping(id).key, message: { imageMessage: { caption: "!agua indicar Fotos", fileSha256: Buffer.alloc(32, hash) } },
  });
  const text = '!agua indicar Fotos "avante"';
  capture([quoted("1", "a", text), quoted("2", "a", "!AGUA  indicar Fotos “avante”"),
    quoted("3", "b", text), quoted("4", "a", '!agua indicar Fotos "outra"'),
    quoted("5", "a", text, "123@lid"), quoted("6", "a", text, "456@lid"),
    photo("7", 1), photo("8", 1), photo("9", 2),
    ping("10", "!agua indicacoes"), ping("11", "!agua indicações"),
    ping("12", "!agua ranking"), ping("13", "!AGUA RANKING"),
    ping("14", "!agua quem ganhou?"), ping("15", "!agua quem ganhou?")]);
  assert.deepEqual(db.prepare("SELECT message_id FROM commands ORDER BY id").all().map(r => r.message_id),
    ["1", "3", "4", "5", "6", "7", "9", "10", "12", "14"]);
  assert.equal(db.prepare("SELECT count(*) n FROM luna_requests").get()?.n, 0);
});
