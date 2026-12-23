import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { PassThrough } from "node:stream";
import test from "node:test";
import type { DevSubmission } from "../../src/lib/dev-submission.ts";
import { createGroupInbox } from "../src/group-inbox.ts";
import { createCommandQueue } from "../src/command-queue.ts";
import { createDevWriter } from "../src/dev-whatsapp.ts";
import { createPreviewContext } from "../src/nomination-preview.ts";
import { createParticipantRegistration } from "../src/participant-registration.ts";
import { createNominationMedia } from "../src/nomination-media.ts";

const group = "100@g.us";
const profile = { phone: "+551181111111", name: "Teste" };
const category = { id: "photos", name: "Fotos", slug: "fotos", emoji: "🏆", nomineeType: "image" as const };

test("DEV escreve uma vez por comando próprio e não promove mensagens antigas ou de terceiros", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const capture = createGroupInbox(db, group, message => {
    saveContext(message);
    media.observe(message);
  });
  const participants = createParticipantRegistration(db, group);
  participants.connect(() => ({ id: "551181111111@s.whatsapp.net", name: profile.name }));
  const saveContext = createPreviewContext(db, participants);
  const audio = Buffer.from("OggS____OpusHead");
  const webp = Buffer.concat([Buffer.from("RIFF____WEBP"), Buffer.alloc(4 * 1024 * 1024)]);
  const media = createNominationMedia(db, group, async (_, kind) => {
    const stream = new PassThrough();
    stream.end(kind === "audio" ? audio : webp);
    return stream;
  });
  const submissions: DevSubmission[] = [];
  const writer = createDevWriter(db, group, () => profile, media.stage, async submission => {
    submissions.push(submission);
    return { status: "created", message: "Salvo." };
  }, async () => [category]);
  const queue = createCommandQueue(db, group, undefined, async () => assert.fail("sem IA"), media.stage, writer);
  const messageTimestamp = Math.floor(Date.now() / 1000);
  const key = { remoteJid: group, id: "new", fromMe: true };
  const create = { key, messageTimestamp, message: { conversation: '!agua criar imagem "Melhores fotos"' } };
  const caption = '!agua indicar Fotos "andresa"';
  const sticker = Buffer.from("RIFF____WEBP");
  for (const id of ["caption"]) db.prepare("INSERT INTO preview_attachments(group_id,message_id,mime,body) VALUES (?,?,?,?)").run(group, id, "image/webp", sticker);
  capture([create, create, { ...create, key: { ...key, id: "other", fromMe: false } },
    { ...create, key: { ...key, id: "old" }, messageTimestamp: 1 },
    { ...create, key: { ...key, remoteJid: "200@g.us", id: "outside" } },
    { key: { ...key, id: "sticker" }, messageTimestamp, message: { audioStickerMessage: { message: { stickerMessage: {
      directPath: "/webp", mediaKey: new Uint8Array(32), fileLength: webp.length,
      audioMessage: { directPath: "/sound", mediaKey: new Uint8Array(32) },
    } } } } },
    { key: { ...key, id: "reply" }, messageTimestamp, message: { extendedTextMessage: { text: caption, contextInfo: { stanzaId: "sticker" } } } },
    { key: { ...key, id: "caption" }, messageTimestamp, message: { imageMessage: { caption } } },
  ]);
  for (const [index, args] of ['texto Sem aspas', 'texto "Frase" teste', 'texto "Frase" ⭐⭐', 'outro "Frase"'].entries()) {
    capture([{ key: { ...key, id: "invalid" + index }, messageTimestamp, message: { conversation: "!agua criar " + args } }]);
  }
  const replies: string[] = [];
  await queue.connect({ async verify() {}, async react() {}, async reply(_, __, text) { replies.push(text); } });
  assert.deepEqual(submissions.map(item => item.operation), ["create_category", "create_nominee", "create_nominee"]);
  assert.ok(submissions.some(s => s.operation === "create_nominee" && s.input.content.type === "image"
    && s.input.content.audio === audio.toString("base64") && s.input.content.base64 === webp.toString("base64")));
  assert.equal(replies.filter(text => text.includes("um único emoji")).length, 2);
  assert.ok(replies.some(text => text.includes("Coloque o nome entre aspas")));
  assert.ok(replies.some(text => text.includes("Escolha texto, imagem ou pessoa")));
  assert.ok(submissions.slice(1).every(s => s.operation === "create_nominee" && s.input.caption === "andresa"));
  assert.ok(submissions[0].operation === "create_category" && submissions[0].input.categoryName === "Melhores fotos");
  assert.equal(submissions[0].input.emoji, undefined);
  assert.equal(new Set(submissions.map(s => s.input.requestId)).size, 3);
  assert.ok(submissions.every(s => s.input.phone === profile.phone));
  assert.ok(replies.every(text => !text.includes(profile.phone)));
  assert.equal(replies.filter(text => text.includes("Salvo.")).length, 3);
  assert.equal(db.prepare("SELECT count(*) AS n FROM luna_requests").get()?.n, 0);
});

test("Pessoa envia nome e foto ao MCP sem JID e aceita foto privada", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const capture = createGroupInbox(db, group, message => saveContext(message));
  const participants = createParticipantRegistration(db, group);
  participants.connect(() => ({ id: "551181111111@s.whatsapp.net", name: profile.name }));
  const saveContext = createPreviewContext(db, participants);
  const submissions: DevSubmission[] = [];
  const targets: (string | null)[] = [];
  const photo = Buffer.from("RIFF____WEBP").toString("base64");
  const writer = createDevWriter(db, group, () => profile, async () => false, async submission => {
    submissions.push(submission);
    return { status: "created", message: "Salvo." };
  }, async () => [{ ...category, name: "Revelação", nomineeType: "person" }], async jid => {
    targets.push(jid);
    if (jid === "22@lid") throw new Error("private");
    return photo;
  });
  const queue = createCommandQueue(db, group, undefined, undefined, undefined, writer);
  const messageTimestamp = Math.floor(Date.now() / 1000);
  const key = { remoteJid: group, fromMe: true };
  capture([{ key: { ...key, id: "create" }, messageTimestamp, message: { conversation: '!agua criar pessoa “Revelação do ano" 👩🏾‍💻' } }]);
  for (const [id, pushName] of [["11", "Ana"], ["22", "Bia"]]) {
    capture([{ key: { remoteJid: group, id, participant: id + "@lid" }, pushName, messageTimestamp, message: { conversation: "Oi" } },
      { key: { ...key, id: "reply" + id }, messageTimestamp, message: { extendedTextMessage: {
        text: '!agua indicar revelacao "estrela"', contextInfo: { stanzaId: id },
      } } }]);
  }
  await queue.connect({ async verify() {}, async react() {}, async reply() {} });
  assert.deepEqual(targets, ["11@lid", "22@lid"]);
  assert.equal(submissions.length, 3);
  assert.ok(submissions[0].operation === "create_category" && submissions[0].input.nomineeType === "person");
  assert.equal(submissions[0].input.categoryName, "Revelação do ano");
  assert.equal(submissions[0].input.emoji, "👩🏾‍💻");
  assert.doesNotMatch(JSON.stringify(submissions), /@lid/);
  assert.deepEqual(submissions.slice(1).map(s => s.operation === "create_nominee" && s.input.content.type === "person" &&
    [s.input.title, s.input.caption, s.input.content.base64]), [["Ana", "estrela", photo], ["Bia", "estrela", undefined]]);
});

test("DEV só grava a categoria aproximada após confirmação e mantém menção e legenda", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const capture = createGroupInbox(db, group, message => saveContext(message));
  const participants = createParticipantRegistration(db, group);
  participants.connect(() => ({ id: "551181111111@s.whatsapp.net", name: profile.name }));
  const saveContext = createPreviewContext(db, participants);
  const submissions: DevSubmission[] = [];
  const writer = createDevWriter(db, group, () => profile, async () => false, async submission => {
    submissions.push(submission);
    return { status: "created", message: "Salvo." };
  }, async () => [{ ...category, id: "chico", name: "Prêmio Chico Bento", nomineeType: "person" }]);
  const queue = createCommandQueue(db, group, undefined, async () => assert.fail("sem IA"), undefined, writer);
  const messageTimestamp = Math.floor(Date.now() / 1000);
  const key = { remoteJid: group, fromMe: true };
  capture([{ key: { remoteJid: group, id: "person", participant: "11@lid" }, pushName: "Andresa", message: { conversation: "Oi" } },
    { key: { ...key, id: "ask" }, messageTimestamp, message: { extendedTextMessage: {
      text: '!agua indicar "premio chico" @11 "A própria lenda"', contextInfo: { mentionedJid: ["11@lid"] },
    } } }]);
  const replies: string[] = [];
  await queue.connect({ async verify() {}, async react() {}, async reply(_, __, text) { replies.push(text); } });
  assert.equal(submissions.length, 0);
  assert.match(replies[0], /Prêmio Chico Bento/);
  assert.match(replies[0], /sim.*não/);
  const confirmation = "sim";
  capture(["yes", "duplicate"].map(id => ({ key: { ...key, id }, messageTimestamp: Math.floor(Date.now()/1000), message: { conversation: confirmation } })));
  await queue.drain();
  assert.equal(submissions.length, 1);
  const saved = submissions[0];
  assert.ok(saved.operation === "create_nominee");
  assert.equal(saved.input.categoryId, "chico");
  assert.equal(saved.input.title, "Andresa");
  assert.equal(saved.input.caption, "A própria lenda");
});
