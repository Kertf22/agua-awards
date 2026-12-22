import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createWhatsappSandbox } from "../src/whatsapp-sandbox.ts";
import { previewNomination } from "../src/nomination-preview.ts";

const group = "200@g.us";
const original = {
  key: { id: "text", remoteJid: group, participant: "1234@lid" }, pushName: "Ana",
  message: { conversation: "Hoje chego cedo!" },
};
function request(id: string, text: string, stanzaId?: string, mentionedJid?: string[]) {
  return {
    key: { id, remoteJid: group, participant: "5678@lid" }, pushName: "Beto",
    message: { extendedTextMessage: { text, contextInfo: { stanzaId, mentionedJid,
      quotedMessage: { conversation: "Citação falsa" } } } },
  };
}
const category = { id: "1", slug: "frase-do-ano", name: "Frase do ano", emoji: "🏆", nomineeType: "text" as const };
const categories = async () => [category];

test("prévia resolve citação, autor e solicitante sem enviar contexto à Luna", async () => {
  const db = new DatabaseSync(":memory:");
  const { capture } = createWhatsappSandbox(db, "100@g.us", group, true);
  const command = request("q", "!agua indica essa frase para Frase do ano", "text");
  capture([original, command, command]);
  assert.equal(db.prepare("SELECT command FROM commands").get()?.command, "preview");
  const preview = await previewNomination(db, group, "q", categories);
  assert.equal(preview.valid, true);
  assert.match(preview.text, /Nada foi cadastrado/);
  assert.match(preview.text, /Hoje chego cedo!/);
  assert.match(preview.text, /Autor: Ana/);
  assert.match(preview.text, /Solicitante: Beto/);
  assert.doesNotMatch(preview.text, /@lid|falsa/);
  db.close();
});

test("aceita uma menção real e rejeita ambiguidade, categoria ausente ou de imagem", async () => {
  const db = new DatabaseSync(":memory:");
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  const text = "!agua indica @1234 na categoria frase-do-ano";
  capture([original, request("a", text, undefined, ["1234@lid"]), request("b", text, undefined, ["1234@lid", "5678@lid"]), request("c", text)]);
  const preview = await previewNomination(db, group, "a", categories);
  assert.equal(preview.valid, true);
  assert.match(preview.text, /Indicado: Ana/);
  for (const id of ["b", "c"]) assert.equal((await previewNomination(db, group, id, categories)).valid, false);
  assert.equal((await previewNomination(db, group, "a", async () => [])).valid, false);
  assert.equal((await previewNomination(db, group, "a", async () => [category, category])).valid, false);
  assert.equal((await previewNomination(db, group, "a", async () => [{ ...category, nomineeType: "image" }])).valid, false);
  db.close();
});

test("fila não usa citação de outro grupo, corpo embutido ou IA para indicação incompleta", async () => {
  const db = new DatabaseSync(":memory:");
  const { capture, queue } = createWhatsappSandbox(db, "100@g.us", group, true);
  capture([{ ...original, key: { ...original.key, remoteJid: "100@g.us" } }, request("q", "!agua indica essa frase para Frase do ano", "text")]);
  const events: string[] = [];
  await queue.connect({ async verify() {}, async react(_, emoji) { events.push(emoji); }, async reply(_, __, text) { events.push(text); } });
  assert.equal(events[0], "🤖");
  assert.match(events[1], /Não encontrei a frase/);
  assert.doesNotMatch(events[1], /falsa|cedo/);
  assert.equal(events[2], "❌");
  assert.equal(db.prepare("SELECT count(*) AS n FROM luna_requests").get()?.n, 0);
  db.close();
});
