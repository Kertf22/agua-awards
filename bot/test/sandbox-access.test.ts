import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import type { DevSubmission } from "../../src/lib/dev-submission.ts";
import { changePanelAccess, readWhatsAppPanel, setPanelOwner } from "../../src/lib/whatsapp-panel.ts";
import { createCommandQueue } from "../src/command-queue.ts";
import { createDevWriter } from "../src/dev-whatsapp.ts";
import { createGroupInbox } from "../src/group-inbox.ts";
import { createPreviewContext } from "../src/nomination-preview.ts";
import { createRosterCompletion, registerMainSender, verifyMainGroup } from "../src/production-whatsapp.ts";
import { createParticipantRegistration } from "../src/participant-registration.ts";

const group = "111@g.us";
const owner = { id: "5511911111111@s.whatsapp.net", name: "Administrador" };
const create = "!agua criar categoria texto Categoria privada";
const guest = { participant: "111@lid", participantAlt: "5579988888888@s.whatsapp.net" };
const other = { participant: "222@lid", participantAlt: "5579977777777@s.whatsapp.net" };
const admin = { fromMe: true };

function message(id: string, sender: { fromMe?: boolean; participant?: string; participantAlt?: string }, text: string, quote?: string) {
  return { key: { ...sender, remoteJid: group, id }, messageTimestamp: Math.floor(Date.now()/1000), pushName: "Mesmo nome",
    message: { extendedTextMessage: { text, contextInfo: { stanzaId: quote, quotedMessage: { conversation: "!agua cadastro" } } } } };
}

test("completa o nome de membro pré-cadastrado apenas pelo telefone no grupo correto", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  createParticipantRegistration(db, group);
  const seen: string[] = [];
  const complete = createRosterCompletion(db, group, async (phone, name) => { seen.push(phone + name); return "user"; });
  db.prepare("INSERT INTO pending_roster_profiles VALUES (?,?)").run(group, "+5579988888888");
  const item = message("a", guest, "oi");
  await complete({ ...item, key: { ...item.key, remoteJid: "222@g.us" } });
  await complete(message("b", other, "oi"));
  await complete({ ...item, pushName: "" });
  assert.deepEqual(seen, []);
  await complete(item);
  await complete(item);
  assert.deepEqual(seen, ["+5579988888888Mesmo nome"]);
});

test("produção valida nome e ID do grupo principal", async () => {
  const subject = "GRUPO DA FALTA d’ÁGUA";
  await verifyMainGroup({ async groupMetadata() { return { id: group, subject }; } }, group);
  for (const metadata of [{ id: group, subject: "Grupo teste" }, { id: "222@g.us", subject }]) {
    await assert.rejects(verifyMainGroup({ async groupMetadata() { return metadata; } }, group));
  }
});

test("produção libera só cadastros novos, sem promover mensagens antigas ou desfazer revogações", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const capture = createGroupInbox(db, group, item => save(item));
  const participants = createParticipantRegistration(db, group);
  participants.connect(() => owner);
  setPanelOwner(db, group, participants.ownerProfile()?.phone ?? null);
  const save = createPreviewContext(db, participants);
  const registered: string[] = [];
  const submitted: string[] = [];
  const replies: string[] = [];
  const writer = createDevWriter(db, group, participants.ownerProfile, async () => false, async request => {
    submitted.push(request.input.phone);
    return { status: "created", message: "Salvo" };
  });
  const queue = createCommandQueue(db, group, undefined, undefined, undefined, writer,
    id => registerMainSender(db, group, id, async phone => { registered.push(phone); return "user"; }), async () => []);
  await queue.connect({ async verify() {}, async react() {}, async reply(_, __, text) { replies.push(text); } });
  const send = async (item: ReturnType<typeof message>) => { capture([item]); await queue.drain(); };
  await send({ ...message("old", other, "!agua cadastro"), messageTimestamp: 1 });
  await send(message("register", guest, "!agua cadastro"));
  await send(message("allowed", guest, create));
  await send(message("no-registration", other, create));
  // A panel grant takes precedence over a WhatsApp change in the same second.
  await send({ ...message("revoke", admin, "!agua revogar", "register"), messageTimestamp: Math.floor(Date.now()/1000) + 2 });
  await send(message("again", guest, "!agua cadastro"));
  await send(message("denied", guest, create));
  assert.deepEqual(registered, ["+5579988888888"]);
  assert.deepEqual(submitted, registered);
  assert.ok(replies.includes("Salvo"));
  assert.doesNotMatch(replies.join(" "), /DEV|Grupo teste/);
});

function setup(path = ":memory:", account = owner, sync?: (db: DatabaseSync) => Promise<void>) {
  const db = new DatabaseSync(path);
  const capture = createGroupInbox(db, group, message => save(message));
  const participants = createParticipantRegistration(db, group);
  participants.connect(() => account);
  const save = createPreviewContext(db, participants);
  const submissions: DevSubmission[] = [];
  const replies = new Map<string, string>();
  const writer = createDevWriter(db, group, participants.ownerProfile, async () => false, async request => {
    submissions.push(request);
    return { status: "created", message: "Salvo" };
  }, async () => [{ id: "text", slug: "frases", name: "Frases", emoji: "🏆", nomineeType: "text" }]);
  const queue = createCommandQueue(db, group, undefined, async () => assert.fail("sem IA"), undefined, writer, sync && (() => sync(db)));
  async function send(...messages: ReturnType<typeof message>[]) {
    capture(messages);
    await queue.connect({ async verify() {}, async react() {}, async reply(key, _, text) { replies.set(String(key.id), text); } });
  }
  return { db, send, submissions, replies };
}

test("autoriza pelo cadastro citado, usa o perfil correto, persiste e revoga sem publicar prévias", async t => {
  const dir = mkdtempSync(join(tmpdir(), "agua-access-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "test.sqlite");
  const first = setup(path);
  await first.send(message("request", guest, "!agua cadastro"), message("refused", guest, create),
    message("grant", admin, "!agua autorizar", "request"), message("before", guest, create));
  assert.equal(first.submissions.length, 0, "não promove pedidos já capturados no lote da autorização");
  assert.match(first.replies.get("grant") ?? "", /liberada/);
  first.db.close();
  const { db, send, submissions, replies } = setup(path);
  t.after(() => db.close());
  await send(message("status", guest, "!agua acesso"), message("allowed", guest, create), message("duplicate-name", other, create),
    message("original", other, "Minha frase"), message("nomination", guest, "!agua indica essa frase para Frases", "original"));
  assert.match(replies.get("status") ?? "", /pode cadastrar/);
  assert.deepEqual(submissions.map(s => s.operation), ["create_category", "create_nominee"]);
  assert.ok(submissions.every(s => s.input.phone === "+5579988888888" && s.input.name === "Mesmo nome"));
  await send(message("revoke", admin, "!agua revogar", "request"), message("queued", guest, create));
  await send(message("grant", admin, "!agua autorizar", "request"), message("denied", guest, create),
    message("preview", guest, "!agua indica essa frase para Frases", "missing"));
  assert.equal(submissions.length, 2);
  assert.match(replies.get("preview") ?? "", /Prévia da indicação/);
  const rows = db.prepare("SELECT * FROM sandbox_audit ORDER BY command_id").all();
  assert.deepEqual(rows.map(row => row.outcome), ["denied", "granted", "denied", "allowed", "created", "denied", "created", "revoked", "denied", "denied", "preview"]);
  assert.doesNotMatch(JSON.stringify(rows), /Mesmo nome|Categoria privada|Minha frase|@lid|5579988888888/);
});

test("uma autorização atrasada não desfaz a revogação e os acessos não migram de titular", async t => {
  const account = { ...owner };
  const { db, send, submissions, replies } = setup(":memory:", account);
  t.after(() => db.close());
  const ts = Math.floor(Date.now()/1000);
  await send(message("request", guest, "!agua cadastro"),
    { ...message("revoke", admin, "!agua revogar", "request"), messageTimestamp: ts + 2 },
    { ...message("delayed", admin, "!agua autorizar", "request"), messageTimestamp: ts + 1 });
  assert.match(replies.get("delayed") ?? "", /mais recente/);
  await send({ ...message("grant", admin, "!agua autorizar", "request"), messageTimestamp: ts + 3 });
  assert.match(replies.get("grant") ?? "", /liberada/);
  account.id = "5511999999999@s.whatsapp.net";
  await send(message("owner", admin, "!agua acesso"),
    { ...message("other-owner", guest, create), messageTimestamp: ts + 4 });
  assert.equal(submissions.length, 0);
});

test("painel e bot compartilham acesso sem permitir troca de titular, grupo ou reenvio de formulário antigo", async t => {
  const dir = mkdtempSync(join(tmpdir(), "agua-panel-"));
  const path = join(dir, "test.sqlite");
  const { db, send, submissions, replies } = setup(path);
  const web = new DatabaseSync(path);
  t.after(() => { web.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  setPanelOwner(db, group, null);
  assert.equal(readWhatsAppPanel(web), null);
  setPanelOwner(db, group, "+5511911111111");
  await send(message("reg", guest, "!agua cadastro"), message("ping", other, "!agua ping"));
  db.prepare("INSERT INTO sandbox_participants(group_id,phone,name,actor_id) VALUES (?,?,?,?)").run("777@g.us", "+12025550199", "Fora", "foreign");
  const view = readWhatsAppPanel(web);
  assert.ok(view);
  assert.equal(view.participants.length, 3);
  assert.doesNotMatch(JSON.stringify(view), /Fora|@g.us|5579988888888|5511911111111/);
  const person = view.participants.find(p => p.suffix === "8888");
  const pending = view.participants.find(p => p.suffix === "7777");
  assert.ok(person && pending);
  const change = { owner: view.owner, actor: person.id, revision: person.revision, action: "grant" as const };
  for (const actor of [view.owner, pending.id, "foreign"]) assert.equal(changePanelAccess(web, { ...change, actor }), "invalid");
  assert.equal(changePanelAccess(web, { ...change, owner: "wrong" }), "invalid");
  assert.equal(changePanelAccess(web, change), "saved");
  assert.equal(changePanelAccess(web, change), "stale");
  await send(message("allowed-web", guest, create));
  assert.equal(submissions.length, 1);
  const granted = readWhatsAppPanel(web)?.participants.find(p => p.id === person.id);
  assert.ok(granted?.allowed);
  const delayed = message("late-grant", admin, "!agua autorizar", "reg");
  assert.equal(changePanelAccess(web, { ...change, action: "revoke", revision: granted.revision }), "saved");
  assert.equal(changePanelAccess(web, change), "stale");
  await send(delayed, message("blocked-web", guest, create));
  assert.match(replies.get("late-grant") ?? "", /mais recente/);
  assert.equal(submissions.length, 1);
  const history = readWhatsAppPanel(web)?.events.filter(event => event.id < 0);
  assert.deepEqual(history?.map(event => event.outcome).sort(), ["granted", "revoked"]);
});

test("rejeita autoautorização, LID sem telefone, citação falsa, outros grupos e comandos atrasados", async t => {
  const { db, send, submissions, replies } = setup();
  t.after(() => db.close());
  const outside = message("outside", guest, "!agua cadastro");
  outside.key.remoteJid = "333@g.us";
  await send(outside, message("reg", guest, "!agua cadastro"), message("lid", { participant: "5511911111111@lid" }, "!agua cadastro"),
    message("spoof", guest, "!agua autorizar", "reg"), message("bad", admin, "!agua autorizar", "fake"),
    message("cross", admin, "!agua autorizar", "outside"), message("unknown", admin, "!agua autorizar", "lid"),
    message("args", admin, "!agua autorizar 123", "reg"), { ...message("old", admin, "!agua autorizar", "reg"), messageTimestamp: 1 },
    message("access", admin, "!agua acesso"));
  await send(message("attempt", guest, create));
  assert.match(replies.get("access") ?? "", /administra/);
  assert.equal(submissions.length, 0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM sandbox_grants").get()?.n, 0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM luna_requests").get()?.n, 0);
});

test("cadastro confirma a liberação antes da primeira criação e respeita revogação", async t => {
  let calls = 0;
  const { db, send, submissions, replies } = setup(":memory:", owner, async store => {
    calls++;
    const panel = readWhatsAppPanel(store)!;
    const person = panel.participants.find(item => item.id !== panel.owner && item.registered)!;
    assert.equal(changePanelAccess(store, { owner: panel.owner, actor: person.id, revision: 0, action: "grant" }), "saved");
  });
  t.after(() => db.close());
  setPanelOwner(db, group, "+5511911111111");
  await send(message("reg", guest, "!agua cadastro"));
  assert.match(replies.get("reg") ?? "", /consultar e criar/);
  await send(message("category", guest, create), message("original", other, "Frase do grupo"),
    message("nominee", guest, '!agua indicar "Frases"', "original"));
  assert.deepEqual(submissions.map(s => s.operation), ["create_category", "create_nominee"]);
  const panel = readWhatsAppPanel(db)!;
  const person = panel.participants.find(item => item.allowed)!;
  assert.equal(changePanelAccess(db, { owner: panel.owner, actor: person.id, revision: person.revision, action: "revoke" }), "saved");
  await send(message("again", guest, "!agua cadastro"));
  await send(message("blocked", guest, create));
  assert.match(replies.get("again") ?? "", /suspensos/);
  assert.equal(calls, 1);
  assert.equal(submissions.length, 2);
});
