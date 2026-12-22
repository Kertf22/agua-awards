import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { formatAwardQuery } from "../src/award-commands.ts";
import { createCommandQueue } from "../src/command-queue.ts";
import { createGroupInbox, parseGroupJid } from "../src/group-inbox.ts";

const group = parseGroupJid("123@g.us");
const verify = async () => {};

test("consultas isoladas e serializadas, com uma resposta por comando e ranking protegido", async () => {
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
  const events: string[] = [];
  await queue.connect({ verify,
    async react(key, emoji) { events.push(`${key.id}${emoji}`); },
    async reply(key, original, text) {
      assert.equal(key.remoteJid, group);
      assert.equal(original, batch[Number(key.id)].message.extendedTextMessage.text);
      events.push(text);
    },
  });
  assert.deepEqual(events, [
    "0🤖", "*Categorias da temporada*\n1. 🏆 Melhor frase", "0👍",
    "1🤖", "*Indicações da temporada*\n1. Olá", "1👍",
    "2🤖", "🏆 O ranking desta temporada ainda não foi divulgado.", "2👍",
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
