import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { PassThrough } from "node:stream";
import test from "node:test";
import sharp from "sharp";
import { createNominationMedia } from "../src/nomination-media.ts";
import { createWhatsappSandbox } from "../src/whatsapp-sandbox.ts";
import { previewNomination } from "../src/nomination-preview.ts";

const group = "200@g.us";
const key = (id: string) => ({ remoteJid: group, participant: "11@lid", id });
const category = { id: "1", name: "Figurantes da Água", slug: "figurantes-da-agua", nomineeType: "text" as const, emoji: "🏆" };

test("frase com autor em categoria de mídia explica o tipo exigido mesmo com aspas mistas", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group, true);
  for (const nomineeType of ["image", "audio"] as const) {
    const list = async () => [{ ...category, name: "fecho do ano", nomineeType }];
    const target = nomineeType === "image" ? '"fecho do ano”' : '1';
    const conversation = `!agua indicar ${target} "Minha frase" “Autor”`;
    capture([{ key: key(nomineeType), message: { conversation } }]);
    const result = await previewNomination(db, group, nomineeType, list);
    assert.match(result.text, nomineeType === "image" ? /imagem, figurinha ou GIF/ : /áudio/);
    assert.match(result.text, /categoria de frase/);
    assert.match(result.text, /!agua indicar 1 "Minha frase"$/);
    assert.doesNotMatch(result.text, /envie sem responder/);
  }
});

test("texto livre usa o maior prefixo exato e não inventa autor", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group, true);
  const list = async () => [{ ...category, name: "Figurantes", slug: "figurantes", id: "2" }, category];
  for (const [i, args] of ['figurantes da agua Capitão Pátria', '“Figurantes da Água” Capitão Pátria', '2 "Capitão Pátria"'].entries()) {
    const now = Math.floor(Date.now()/1000);
    capture([{ key: key("ask"+i), messageTimestamp: now, message: { conversation: "!agua indicar " + args } }]);
    const result = await previewNomination(db, group, "ask"+i, list);
    assert.match(result.text, /Texto: Capitão Pátria/);
    assert.doesNotMatch(result.text, /Autor/);
    db.prepare("UPDATE nomination_choices SET opened=?").run(now);
    capture([{ key: key("yes"+i), messageTimestamp: now, message: { conversation: "sim" } }]);
    const saved = await previewNomination(db, group, "yes"+i, list);
    assert.ok("nomination" in saved && saved.nomination.type === "text");
    assert.equal(saved.nomination.saidBy, undefined);
    assert.equal(saved.nomination.categoryId, "1");
    assert.equal(saved.nomination.title, "Capitão Pátria");
  }
  capture([{ key: key("help"), message: { conversation: "!água" } }]);
  assert.equal(db.prepare("SELECT command FROM commands WHERE message_id='help'").get()?.command, "comandos");
});

test("GIF do WhatsApp mantém animação, áudio preserva bytes e vídeo comum é rejeitado", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const { capture } = createWhatsappSandbox(db, "100@g.us", group);
  const generate = (source: string, output: string[]) => execFileSync("ffmpeg",
    ["-v", "error", "-f", "lavfi", "-i", source, "-t", "0.6", ...output, "pipe:1"]);
  const gif = generate("testsrc=size=80x60:rate=10", ["-c:v", "mpeg4", "-movflags", "frag_keyframe+empty_moov", "-f", "mp4"]);
  const audio = generate("anullsrc=r=48000:cl=mono", ["-c:a", "libopus", "-f", "ogg"]);
  const media = createNominationMedia(db, group, async (_, type) => {
    const stream = new PassThrough();
    stream.end(type === "video" ? gif : audio);
    return stream;
  });
  const fields = { directPath: "/test", mediaKey: new Uint8Array(32) };
  for (const id of ["gif", "audio", "video"]) {
    const msg = { key: key(id), message: id === "audio" ? { audioMessage: fields } : { videoMessage: { ...fields, gifPlayback: id === "gif" } } };
    media.observe(msg);
    capture([msg, { key: key("reply"+id), message: { extendedTextMessage: { text: "!agua indicar 1 Título", contextInfo: { stanzaId: id } } } }]);
    const nomineeType = id === "audio" ? "audio" as const : "image" as const;
    const result = await previewNomination(db, group, "reply"+id, async () => [{ ...category, nomineeType }], media.stage);
    if (id === "video") {
      assert.match(result.text, /Vídeos comuns/);
      continue;
    }
    assert.ok("nomination" in result, result.text);
    assert.equal(result.nomination.type, nomineeType);
    assert.equal(result.nomination.caption, "Título");
    const row = db.prepare("SELECT body,audio FROM preview_attachments WHERE message_id=?").get(id)!;
    const info = await sharp(row.body as Uint8Array).metadata();
    if (id === "gif") assert.ok((info.pages ?? 1) > 1);
    else assert.deepEqual(Buffer.from(row.audio as Uint8Array), audio);
  }
});
