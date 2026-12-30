import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createWhatsappSandbox } from "../src/whatsapp-sandbox.ts";
import { createRosterCompletion, syncMainRoster } from "../src/production-whatsapp.ts";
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
const category = { id: "1", slug: "frase-do-ano", name: "Frase do ano", emoji: "🏆", nomineeType: "phrase" as const };
const categories = async () => [category];

test("menção usa cadastro do grupo sem exigir mensagem prévia e mantém permissões na reconexão", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  const complete = createRosterCompletion(db, group, async () => "registered");
  const members = [{ id: "1234@lid", phoneNumber: "557988888888@s.whatsapp.net" },
    { id: "2222@lid" }, { id: "3333@lid" }];
  const sync = () => syncMainRoster(db, group, members, async lid => lid === "2222@lid" ? "5579999999999@s.whatsapp.net" : null,
    async profiles => {
      assert.deepEqual([...profiles.keys()], ["+5579988888888", "+5579999999999"]);
      return new Map([["+5579988888888", "Nome oficial"], ["+5579999999999", ""]]);
    });
  assert.deepEqual(await sync(), { registered: 2, pending: 1, unresolved: 1 });
  const actors = db.prepare("SELECT actor_id FROM sandbox_participants ORDER BY phone").all();
  await sync();
  assert.deepEqual(db.prepare("SELECT actor_id FROM sandbox_participants ORDER BY phone").all(), actors);
  assert.equal(db.prepare("SELECT count(*) AS n FROM sandbox_grants").get()?.n, 0);
  const people = async () => [{ ...category, nomineeType: "person" as const }];
  const indicate = (id: string, jid: string) => request(id, '!agua indica “Frase do ano” @1234', undefined, [jid]);
  capture([indicate("a", "1234@lid"), indicate("b", members[0].phoneNumber ?? ""), indicate("c", "2222@lid")]);
  assert.match((await previewNomination(db, group, "a", people)).text, /Indicado: Nome oficial/);
  capture([original]);
  assert.match((await previewNomination(db, group, "b", people)).text, /Indicado: Nome oficial/);
  assert.match((await previewNomination(db, group, "c", people)).text, /falta o nome/);
  await complete({ ...original, key: { ...original.key, participant: "2222@lid" } });
  assert.match((await previewNomination(db, group, "c", people)).text, /Indicado: Ana/);
});

test("prévia resolve citação e autor sem enviar contexto à Luna", async () => {
  const db = new DatabaseSync(":memory:");
  const { capture } = createWhatsappSandbox(db, "100@g.us", group, true);
  const command = request("q", "!agua indica essa frase para Frase do ano", "text");
  capture([original, command, command]);
  assert.equal(db.prepare("SELECT command FROM commands").get()?.command, "preview");
  const preview = await previewNomination(db, group, "q", categories);
  assert.equal(preview.valid, true);
  assert.match(preview.text, /Prévia da indicação/);
  assert.match(preview.text, /Hoje chego cedo!/);
  assert.match(preview.text, /Autor: Ana/);
  assert.doesNotMatch(preview.text, /Solicitante|Enviada por/);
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

test("comando curto preserva categoria, frase e legenda e valida as aspas", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group, true);
  capture([original, request("ok", '!agua indicar premio chico bento "andresa"', "text"),
    request("long", `!agua indicar premio chico bento "${"a".repeat(281)}"`, "text"),
    request("missing", '!agua indicar premio chico bento "andresa', "text")]);
  const list = async () => [{ ...category, name: "Prêmio Chico Bento" }];
  const preview = await previewNomination(db, group, "ok", list);
  assert.ok("nomination" in preview);
  assert.deepEqual(preview.nomination, { categoryId: "1", type: "text", title: "Hoje chego cedo!", saidBy: "Ana", caption: "andresa" });
  const missing = await previewNomination(db, group, "missing", list);
  assert.equal(missing.valid, false);
  assert.match(missing.text, /Legenda: andresa/);
  assert.match(missing.text, /sim.*não/);
  assert.match((await previewNomination(db, group, "long", list)).text, /280 caracteres/);
});

test("Pessoa usa autor da mídia ou menção real e nunca identifica pela legenda", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  const list = async () => [{ ...category, name: "Revelação", nomineeType: "person" as const }];
  capture([{ ...original, message: { stickerMessage: {} } }, request("reply", "!agua indicar revelacao", "text"),
    request("mention", '!agua indicar revelacao @1234 “estrela”', undefined, ["1234@lid"]),
    request("fake", '!agua indicar revelacao "Ana"')]);
  for (const id of ["reply", "mention"]) {
    const result = await previewNomination(db, group, id, list, async () => assert.fail("não baixar a figurinha"));
    assert.ok("nomination" in result && result.nomination.type === "person");
    assert.equal(result.nomination.title, "Ana");
    assert.equal(result.nomination.jid, "1234@lid");
    assert.doesNotMatch(result.text, /@lid|1234/);
  }
  assert.equal((await previewNomination(db, group, "fake", list)).valid, false);
});

test("figurinha aceita aspas retas e curvas misturadas pelo teclado", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  const list = async () => [{ ...category, name: "Piores figurinhas", nomineeType: "image" as const }];
  capture([{ ...original, key: { ...original.key, participant: "5678@lid" }, message: { stickerMessage: {} } }]);
  for (const [id, command] of [
    ["a", '!agua indicar Piores figurinhas "avante”'],
    ["b", '!agua indicar Piores figurinhas “avante"'],
    ["c", "!agua indicar Piores figurinhas “avante”"],
  ]) {
    capture([request(id, command, "text")]);
    const result = await previewNomination(db, group, id, list, async source => source === "text");
    assert.ok("nomination" in result && result.nomination.type === "image");
    assert.equal(result.nomination.caption, "avante");
  }
});

test("nome entre aspas, número da lista e legenda opcional preservam a indicação", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  const list = async () => [{ ...category, id: "abc", name: "Outra" }, category];
  capture([original, request("quoted", '!agua indicar “Frase do ano" "Top”', "text"),
    request("number", '!agua indicar 2 "Top"', "text"), request("missing", "!agua indicar 3", "text")]);
  for (const id of ["quoted", "number"]) {
    const result = await previewNomination(db, group, id, list);
    assert.ok("nomination" in result);
    assert.equal(result.nomination.categoryId, "1");
    assert.equal(result.nomination.caption, "Top");
  }
  assert.match((await previewNomination(db, group, "missing", list)).text, /não encontrada/);
});

test("sugestões por erro de digitação preservam o autor do pedido, a escolha e o modo", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  const list = async () => [{ ...category, name: "Prêmio Chico Bento" }, { ...category, id: "2", name: "Prêmio Chico Rei" }];
  capture([original, request("ask", '!agua indicar "premio chco" "Top"', "text")]);
  const ask = await previewNomination(db, group, "ask", list);
  assert.match(ask.text, /Prêmio Chico Bento/);
  assert.match(ask.text, /sim.*não/);
  const now = Math.floor(Date.now() / 1000);
  const answer = (id: string) => ({ ...request(id, "sim"), messageTimestamp: now });
  const other = answer("other");
  other.key.participant = "1234@lid";
  db.prepare("UPDATE nomination_choices SET opened=?").run(now);
  capture([other, answer("ok"), answer("again")]);
  assert.deepEqual(db.prepare("SELECT message_id FROM commands WHERE message_id!='ask'").all().map(r => r.message_id), ["ok"]);
  assert.equal((await previewNomination(db, group, "ok", list, undefined, true)).valid, false);
  const result = await previewNomination(db, group, "ok", async () => (await list()).reverse());
  assert.ok("nomination" in result);
  assert.deepEqual(result.nomination, { categoryId: "1", title: "Hoje chego cedo!", saidBy: "Ana", caption: "Top", type: "text" });
  capture([request("new", "!agua indicar chico", "text")]);
  await previewNomination(db, group, "new", list);
  db.exec("UPDATE nomination_choices SET opened=unixepoch()-120");
  capture([answer("late")]);
  assert.equal(db.prepare("SELECT 1 FROM commands WHERE message_id='late'").get(), undefined);
});

test("sem resposta, fixa a figurinha anterior à indicação e só baixa após o sim", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  const now = Math.floor(Date.now()/1000);
  const sticker = (id: string) => ({ ...original, key: { ...original.key, id }, messageTimestamp: now, message: { stickerMessage: {} } });
  const list = async () => [{ ...category, name: "Piores figurinhas", nomineeType: "image" as const }];
  const staged: string[] = [];
  const stage = async (id: string) => Boolean(staged.push(id));
  capture([{ ...sticker("first"), key: { ...original.key, id: "first", participant: "5678@lid" } },
    sticker("other"), { ...request("ask", '!agua indicar “Piores” "melhor audio'), messageTimestamp: now }]);
  const ask = await previewNomination(db, group, "ask", list, stage);
  assert.match(ask.text, /Piores figurinhas/);
  assert.match(ask.text, /Legenda: melhor audio/);
  assert.doesNotMatch(ask.text, /Solicitante|Enviada por|Mídia:/);
  assert.equal(staged.length, 0);
  db.prepare("UPDATE nomination_choices SET opened=?").run(now);
  capture([sticker("later"), { ...request("yes", "Sim!"), messageTimestamp: now }]);
  const result = await previewNomination(db, group, "yes", list, stage);
  assert.ok("nomination" in result && result.nomination.type === "image");
  assert.equal(result.nomination.caption, "melhor audio");
  capture([request("explicit", "!agua indicar 1", "other")]);
  const rejected = await previewNomination(db, group, "explicit", list, stage);
  assert.match(rejected.text, /que você enviou/);
  assert.deepEqual(staged, ["first"]);
});

test("ignora comandos e respostas alheias ao inferir frase e cancela com não", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  const now = Math.floor(Date.now()/1000);
  capture([{ ...original, messageTimestamp: now - 60 },
    { ...request("query", "!agua categorias"), messageTimestamp: now - 10 },
    { ...request("response", "Categorias", "query"), messageTimestamp: now - 9 },
    { ...request("ask", "!agua indicar 1"), messageTimestamp: now }]);
  const ask = await previewNomination(db, group, "ask", categories);
  assert.match(ask.text, /Hoje chego cedo!/);
  db.prepare("UPDATE nomination_choices SET opened=?,prompt='question'").run(now);
  capture([{ ...request("unrelated", "sim", "text"), messageTimestamp: now },
    { ...request("cancel", "não", "question"), messageTimestamp: now }]);
  const result = await previewNomination(db, group, "cancel", async () => assert.fail("sem consulta"));
  assert.match(result.text, /cancelada/);
  capture([{ ...request("late", "sim"), messageTimestamp: now }]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM commands WHERE message_id IN ('late','unrelated')").get()?.n, 0);
});

test("feedback identifica comando citado, preserva legenda e diferencia categoria inválida de falha de consulta", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  const list = async () => [category, { ...category, id: "2", name: "Piores figurinhas", nomineeType: "image" as const }];
  capture([request("command", "!agua indicar 2"), request("reply", '!agua indicar “Piores” "melhor audio', "command"),
    request("bad", "!agua indicar 99"), request("quote", '!agua indicar “Piores')]);
  const reply = await previewNomination(db, group, "reply", list);
  assert.match(reply.text, /respondeu a outro comando/);
  assert.match(reply.text, /!agua indicar 2 "melhor audio"/);
  assert.match((await previewNomination(db, group, "bad", list)).text, /1 a 2/);
  assert.match((await previewNomination(db, group, "quote", list)).text, /fechar as aspas/);
  const failed = await previewNomination(db, group, "bad", async () => { throw new Error("private"); });
  assert.match(failed.text, /Não consegui consultar as categorias/);
  assert.doesNotMatch(failed.text, /private/);
});

test("frase manual não usa a mensagem anterior e exige confirmação do autor do pedido", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group, true);
  const now = Math.floor(Date.now()/1000);
  capture([{ ...original, messageTimestamp: now }]);
  for (const [index, args] of ['“Frase do ano” "Boa noite!" “José”', '1 "Boa noite! - José"'].entries()) {
    const id = "manual" + index;
    capture([{ ...request(id, "! água indicar " + args), messageTimestamp: now }]);
    const result = await previewNomination(db, group, id, categories);
    assert.match(result.text, /Boa noite!.*\nAutor: José/);
    assert.doesNotMatch(result.text, /Legenda|chego cedo/);
    db.prepare("UPDATE nomination_choices SET opened=?").run(now);
    capture([{ ...request("sim" + index, "sim"), messageTimestamp: now }]);
    const saved = await previewNomination(db, group, "sim" + index, categories);
    assert.ok("nomination" in saved);
    assert.deepEqual(saved.nomination, { categoryId: "1", title: "Boa noite!", saidBy: "José", type: "text", caption: undefined });
  }
  capture([request("missing", '!agua indicar 1 "Boa noite!"')]);
  assert.match((await previewNomination(db, group, "missing", categories)).text, /Informe o autor/);
});

test("texto citado ausente requer confirmação e fica isolado por grupo e comando", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  const quote = (id: string, remoteJid: string) => {
    const msg = request(id, "!água indicar 1", "old");
    Object.assign(msg.message.extendedTextMessage.contextInfo, { remoteJid, participant: "1234@lid",
      quotedMessage: { extendedTextMessage: { text: "Mensagem antiga" } } });
    return msg;
  };
  capture([original, quote("outside", "100@g.us"), quote("inside", group)]);
  assert.match((await previewNomination(db, group, "outside", categories)).text, /Não encontrei/);
  const preview = await previewNomination(db, group, "inside", categories);
  assert.match(preview.text, /Mensagem antiga.*\nAutor: Ana/);
  assert.match(preview.text, /sim.*não/);
  const now = Math.floor(Date.now()/1000);
  db.prepare("UPDATE nomination_choices SET opened=?").run(now);
  capture([{ ...request("yes", "sim"), messageTimestamp: now }]);
  const saved = await previewNomination(db, group, "yes", categories);
  assert.ok("nomination" in saved);
  assert.equal(saved.nomination.title, "Mensagem antiga");
  assert.equal(db.prepare("SELECT 1 FROM messages WHERE whatsapp_message_id='old'").get(), undefined);
});

test("menção antes da categoria usa JID alternativo observado e mantém legenda", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  const people = async () => [{ ...category, nomineeType: "person" as const }];
  const text = '!ÁGUA indicar @Ana “Frase do ano” "Destaque"';
  capture([{ ...original, key: { ...original.key, participantAlt: "5511999999999@s.whatsapp.net" } },
    request("mention", text, undefined, ["5511999999999@s.whatsapp.net"]), request("fake", text)]);
  const result = await previewNomination(db, group, "mention", people);
  assert.ok("nomination" in result);
  assert.equal(result.nomination.title, "Ana");
  assert.equal(result.nomination.caption, "Destaque");
  assert.equal((await previewNomination(db, group, "fake", people)).valid, false);
});

test("aliases são locais, preservam texto original e bloqueiam repetições equivalentes", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group, true);
  const inputs = ["!água link", "! agua app", "!agua site", "! ÁGUA help", "!água cadastrar", "! agua quais categorias temos?"];
  capture(inputs.map((text, i) => request(String(i), text)));
  assert.deepEqual(db.prepare("SELECT command FROM commands ORDER BY id").all().map(r => r.command),
    ["site", "comandos", "register", "luna"]);
  assert.equal(db.prepare("SELECT content FROM messages WHERE whatsapp_message_id='0'").get()?.content, inputs[0]);
});
