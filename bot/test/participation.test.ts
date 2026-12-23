import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { PassThrough } from "node:stream";
import { createParticipantRegistration } from "../src/participant-registration.ts";
import { createNominationMedia } from "../src/nomination-media.ts";
import test from "node:test";
import { cleanCategoryName, normalizeParticipantPhone } from "../../src/lib/participation.ts";
import { previewNomination } from "../src/nomination-preview.ts";
import { createWhatsappSandbox } from "../src/whatsapp-sandbox.ts";

const group = "200@g.us";
const categories = async () => [{ id: "1", name: "Piores figurinhas", slug: "pior", emoji: "🏆", nomineeType: "image" as const }];

test("nomes de categoria e números equivalentes têm a mesma chave", () => {
  for (const name of ["FrAsE do Ano", "frase-do-ano!", "Fráse 🏆 do Ano", "frasedoano"]) {
    assert.equal(cleanCategoryName(name), "frasedoano");
  }
  assert.equal(cleanCategoryName("💧 #!"), "");
  assert.equal(normalizeParticipantPhone("(11) 91234-5678"), normalizeParticipantPhone("+55 11 91234 5678"));
  assert.equal(normalizeParticipantPhone("1111@lid"), null);
});

test("prévia aceita figurinha ou foto citada e foto com legenda, sem acionar a IA", async () => {
  const db = new DatabaseSync(":memory:");
  const { capture } = createWhatsappSandbox(db, "100@g.us", group, true);
  const text = "!agua indica na categoria PioresFIGURINHAS!!";
  for (const kind of ["imageMessage", "stickerMessage"]) {
    capture([{ key: { remoteJid: group, participant: "1234@lid", id: kind }, message: { [kind]: {} } },
      { key: { remoteJid: group, participant: "1234@lid", id: `reply-${kind}` }, message: { extendedTextMessage: { text, contextInfo: { stanzaId: kind } } } }]);
    const result = await previewNomination(db, group, `reply-${kind}`, categories);
    assert.equal(result.valid, true);
    assert.match(result.text, kind === "imageMessage" ? /Mídia: imagem/ : /Mídia: figurinha/);
  }
  capture([{ key: { remoteJid: group, id: "caption" }, message: { imageMessage: { caption: text } } }]);
  assert.ok((await previewNomination(db, group, "caption", categories)).valid);
  assert.equal(db.prepare("SELECT count(*) AS n FROM commands WHERE command='preview'").get()?.n, 3);
  db.close();
});

test("baixa somente mídia indicada e limita formato, tamanho, origem e reentrega", async () => {
  const db = new DatabaseSync(":memory:");
  let downloads = 0;
  const media = createNominationMedia(db, group, async ({ directPath }) => {
    downloads++;
    const stream = new PassThrough();
    stream.end(directPath === "/big" ? Buffer.alloc(4 * 1024 * 1024 + 1) : Buffer.from(directPath === "/bad" ? "texto qualquer" : "RIFF____WEBP"));
    return stream;
  });
  for (const id of ["ok", "big", "bad", "outside"]) {
    media.observe({ key: { remoteJid: id === "outside" ? "300@g.us" : group, id },
      message: { stickerMessage: { directPath: `/${id}`, mediaKey: new Uint8Array(32) } } });
  }
  assert.equal(downloads, 0);
  assert.equal(await media.stage("outside"), false);
  assert.equal(await media.stage("ok"), true);
  assert.equal(await media.stage("ok"), true);
  assert.equal(downloads, 1);
  const errors: string[] = [];
  assert.equal(await media.stage("bad", reason => errors.push(reason)), false);
  assert.equal(await media.stage("big", reason => errors.push(reason)), false);
  assert.match(errors[0], /WebP/);
  assert.match(errors[1], /4 MB/);
  assert.equal(db.prepare("SELECT count(*) AS n FROM preview_attachments").get()?.n, 1);
  db.close();
});

test("sincroniza perfil da conta sem mensagem, aceita número antigo e atualiza sem duplicar", () => {
  const db = new DatabaseSync(":memory:");
  const participants = createParticipantRegistration(db, group);
  const account = { id: "551181234567:2@s.whatsapp.net", name: "Paulo" };
  assert.ok(participants.connect(() => account));
  assert.equal(db.prepare("SELECT name FROM sandbox_participants").get()?.name, "Paulo");
  account.name = "Paulo H.";
  participants.observe({ key: { remoteJid: group, id: "a", fromMe: true }, pushName: "Outro" }, "!agua ping");
  const rows = db.prepare("SELECT phone,name FROM sandbox_participants").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].phone, "+551181234567");
  assert.equal(rows[0].name, "Paulo H.");
  db.close();
});

test("cadastro automático no primeiro comando, sem usar LID, texto manual ou mensagens comuns", async () => {
  const db = new DatabaseSync(":memory:");
  const { capture, queue } = createWhatsappSandbox(db, "100@g.us", group, true);
  const key = { remoteJid: group, id: "m1", participant: "5511911111111@lid" };
  const sender = { ...key, participantAlt: "5511912345678:2@s.whatsapp.net" };
  const message = { conversation: "!agua ping" };
  capture([{ key, pushName: "Maria", message },
    { key: { ...sender, id: "m2" }, pushName: "Maria", message: { conversation: "oi" } }]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM sandbox_participants").get()?.n, 0);
  capture([{ key: { ...sender, id: "m3" }, pushName: "Maria", message }]);
  const rows = db.prepare("SELECT phone,name FROM sandbox_participants").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].phone, "+5511912345678");
  assert.equal(rows[0].name, "Maria");
  capture([{ key: { ...sender, id: "m4" }, pushName: "Maria", message: { conversation: "!agua cadastro Nome Falso" } }]);
  const replies: string[] = [];
  await queue.connect({ async verify() {}, async react() {}, async reply(_, __, text) { replies.push(text); } });
  assert.equal(db.prepare("SELECT name FROM sandbox_participants").get()?.name, "Maria");
  assert.equal(replies.length, 1);
  assert.match(replies[0], /automaticamente/);
  assert.doesNotMatch(replies[0], /55119/);
  assert.equal(db.prepare("SELECT count(*) AS n FROM luna_requests").get()?.n, 0);
  db.close();
});

test("avisa antes de pedir confirmação se a figurinha ficou indisponível após reinício", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  const media = createNominationMedia(db, group);
  const key = { remoteJid: group, fromMe: true };
  capture([{ key: { ...key, id: "old" }, message: { stickerMessage: {} } },
    { key: { ...key, id: "ask" }, message: { extendedTextMessage: {
      text: '!agua indicar “Piores” "melhor audio', contextInfo: { stanzaId: "old" },
    } } }]);
  const result = await previewNomination(db, group, "ask", categories, media.stage);
  assert.match(result.text, /Reenvie/);
  assert.doesNotMatch(result.text, /Confirmar/);
  assert.equal(db.prepare("SELECT count(*) AS n FROM nomination_choices").get()?.n, 0);
});
