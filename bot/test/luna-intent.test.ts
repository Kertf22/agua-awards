import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createCommandQueue } from "../src/command-queue.ts";
import { createGroupInbox, parseGroupJid } from "../src/group-inbox.ts";
import { lunaQuestion, parseLunaResult } from "../src/luna-intent.ts";

const group = parseGroupJid("200@g.us");

test("Luna aceita só o modelo esperado e um único rótulo de consulta", () => {
  const event = (text: string, model = "gpt-6-luna") => JSON.stringify({ type: "message_end", message: {
    model, provider: "openai-codex", role: "assistant", stopReason: "stop", usage: { totalTokens: 42 },
    content: [{ type: "text", text }],
  } });
  assert.deepEqual(parseLunaResult(event("ranking")), { intent: "ranking", tokens: 42 });
  assert.throws(() => parseLunaResult(event("ranking", "outro")));
  assert.throws(() => parseLunaResult(event("ranking; criar categoria")));
  for (const input of ["!agua", "oi !agua ranking", "!aguax pergunta", "!agua " + "x".repeat(401)]) {
    assert.equal(lunaQuestion(input), null);
  }
});

test("sandbox classifica somente pedidos novos; comandos diretos e outros grupos não gastam IA", async () => {
  const db = new DatabaseSync(":memory:");
  const capture = createGroupInbox(db, group);
  const questions: string[] = [];
  const queries: string[] = [];
  const queue = createCommandQueue(db, group, async command => { queries.push(command); return "lista"; },
    async question => {
      questions.push(question);
      return { intent: question === "quem concorre?" ? "indicacoes" : "desconhecido", tokens: 20 };
    });
  const messages = ["!agua categorias", "oi", "!agua quem concorre?", "!agua apague tudo", "!agua teste"].map((text, i) => ({
    key: { id: String(i), remoteJid: i === 4 ? "300@g.us" : group }, message: { conversation: text },
  }));
  capture(messages);
  capture(messages);
  const emojis: string[][] = [[], [], [], []];
  await queue.connect({ async verify() {}, async react(key, emoji) { emojis[Number(key.id)].push(emoji); }, async reply() {} });
  assert.deepEqual(questions, ["quem concorre?", "apague tudo"]);
  assert.deepEqual(queries, ["categorias", "indicacoes"]);
  assert.deepEqual(emojis, [["🤖", "👍"], [], ["🤖", "👍"], ["🤖", "❌"]]);
  assert.equal(db.prepare("SELECT sum(tokens) AS total FROM luna_requests").get()?.total, 40);
  db.close();
});

test("limita o volume de IA por minuto e não bloqueia ping após falhas", async () => {
  const db = new DatabaseSync(":memory:");
  const capture = createGroupInbox(db, group);
  let calls = 0;
  const queue = createCommandQueue(db, group, async () => "lista", async () => {
    calls++;
    throw new Error("timeout");
  });
  capture(Array.from({ length: 8 }, (_, i) => ({ key: { id: String(i), remoteJid: group },
    message: { conversation: i === 7 ? "!agua ping" : "!agua qual o resultado?" } })));
  await queue.connect({ async verify() {}, async react() {}, async reply() {} });
  assert.equal(calls, 6);
  assert.equal(db.prepare("SELECT status FROM commands WHERE command='ping'").get()?.status, "completed");
  db.close();
});
