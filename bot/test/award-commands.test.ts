import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { formatAwardHelp, formatAwardQuery } from "../src/award-commands.ts";
import { createCommandQueue } from "../src/command-queue.ts";
import { createGroupInbox, parseGroupJid } from "../src/group-inbox.ts";

const group = parseGroupJid("123@g.us");
const verify = async () => {};

test("consultas isoladas e paralelas, com uma resposta por comando e ranking protegido", async () => {
  const db = new DatabaseSync(":memory:");
  const capture = createGroupInbox(db, group);
  const queue = createCommandQueue(db, group, command => formatAwardQuery(command, {
    listCategories: async () => [{ id: "1", name: "Melhor frase", slug: "frase", emoji: "🏆" }],
    listNominees: async () => [{ id: "2", categoryId: "1", title: "Olá", author: "Privado" }],
    getRankings: async () => ({ resultsVisible: false, resultsAt: null }),
  }));
  const batch = ["categorias", "indicações", "ranking", "apagar", "ranking extra"].map((text, index) => ({
    key: { remoteJid: group, id: String(index), fromMe: true },
    message: { extendedTextMessage: { text: `!agua ${text}` } },
  }));
  capture(batch);
  capture(batch);
  const events: string[][] = [[], [], []];
  await queue.connect({ verify,
    async react(key, emoji) { events[Number(key.id)].push(emoji); },
    async reply(key, original, text) {
      assert.equal(key.remoteJid, group);
      assert.equal(original, batch[Number(key.id)].message.extendedTextMessage.text);
      events[Number(key.id)].push(text);
    },
  });
  assert.deepEqual(events, [
    ["🤖", "*Categorias da temporada*\n1. 🏆 Melhor frase\n\nUse o número ou o nome. Ex.: !agua indicar 1", "👍"],
    ["🤖", "*Indicações da temporada*\n1. Olá", "👍"],
    ["🤖", "🏆 O ranking desta temporada ainda não foi divulgado.", "👍"],
  ]);
  db.close();
});

test("migra o histórico de ping sem reexecutar e não repete resposta de entrega incerta", async () => {
  const db = new DatabaseSync(":memory:");
  const capture = createGroupInbox(db, group);
  capture([{ key: { remoteJid: group, id: "antigo" }, message: { conversation: "!agua ping" } }]);
  db.exec(`CREATE TABLE ping_commands AS SELECT 1 AS id,'123@g.us' AS group_id,'antigo' AS message_id,
    'completed' AS status, 1 AS attempts, 10 AS created_at, 11 AS started_at, 12 AS finished_at, NULL AS failure`);
  const queue = createCommandQueue(db, group, async () => "Resposta");
  capture([{ key: { remoteJid: group, id: "novo" }, message: { conversation: "!agua categorias" } }]);
  let sends = 0;
  const transport = { verify, async react() {}, async reply() { sends++; throw new Error("ACK ausente"); } };
  await queue.connect(transport);
  await queue.connect(transport);
  assert.equal(sends, 1);
  assert.deepEqual(db.prepare("SELECT command,status,failure FROM commands ORDER BY id").all().map(row => [row.command, row.status, row.failure]),
    [["ping", "completed", null], ["categorias", "failed", "reply_uncertain"]]);
  db.close();
});

test("consulta indisponível devolve o comando para nova tentativa sem expor detalhes internos", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const capture = createGroupInbox(db, group);
  const queue = createCommandQueue(db, group, async () => { throw new Error("private"); });
  capture([{ key: { remoteJid: group, id: "ranking" }, message: { conversation: "!agua ranking" } }]);
  const replies: string[] = [];
  await queue.connect({ verify, async react() {}, async reply(_, __, text) { replies.push(text); } });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /!agua ranking/);
  assert.doesNotMatch(replies[0], /private/);
  assert.equal(db.prepare("SELECT failure FROM commands").get()?.failure, "query");
});

test("ajuda DEV inclui criação, acesso e Luna sem administração", () => {
  const help = formatAwardHelp(true, true);
  for (const command of ["acesso", "criar texto", "criar imagem", "criar pessoa"]) {
    assert.ok(help.includes(`!agua ${command}`));
  }
  assert.match(help, /Luna/);
  assert.doesNotMatch(help, /administra|autorizar|revogar|npm run|Modo de prévia/i);
});

for (const command of ["!agua comandos", "!agua ajuda"]) {
  test(`${command} mostra ajuda pública local sem comandos administrativos`, async t => {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    const capture = createGroupInbox(db, group);
    const queue = createCommandQueue(db, group, async () => assert.fail("sem MCP"), async () => assert.fail("sem Luna"));
    capture([{ key: { remoteJid: group, id: "help" }, message: { conversation: command } }]);
    const replies: string[] = [];
    await queue.connect({ verify, async react() {}, async reply(_, __, text) { replies.push(text); } });
    assert.equal(replies.length, 1);
    assert.match(replies[0], /!agua categorias/);
    assert.match(replies[0], /!agua indicar/);
    assert.match(replies[0], /Modo de prévia/);
    assert.doesNotMatch(replies[0], /administra|autorizar|revogar|npm run|!agua criar/i);
  });
}

test("!agua site responde só com a URL pública, sem MCP nem Luna", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const capture = createGroupInbox(db, group);
  const queue = createCommandQueue(db, group, async () => assert.fail("sem MCP"), async () => assert.fail("sem Luna"));
  capture([{ key: { remoteJid: group, id: "site" }, message: { conversation: " !Agua SITE " } }]);
  const replies: string[] = [];
  await queue.connect({ verify, async react() {}, async reply(_, __, text) { replies.push(text); } });
  assert.deepEqual(replies, ["https://agua-awards.vercel.app"]);
  assert.equal(db.prepare("SELECT status FROM commands WHERE command='site'").get()?.status, "completed");
});
