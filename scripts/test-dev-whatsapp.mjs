// bun scripts/test-dev-whatsapp.mjs — no configured connection, credentials or WhatsApp session.
import { mock } from 'bun:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Database } from 'bun:sqlite';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import pg from 'pg';
import { readMcpSeason } from '../src/lib/db.ts';
import { submitDevWhatsApp } from '../src/lib/dev-whatsapp.ts';
import { createPhoneSession } from '../src/lib/phone-login.ts';

const dir = mkdtempSync(join(tmpdir(), 'agua-dev-'));
const data = join(dir, 'db');
const local = { host: dir, port: 5432, user: 'tester', ssl: false };
const admin = new pg.Pool({ ...local, database: 'postgres' });
const pool = new pg.Pool({ ...local, database: 'testing' });
Object.assign(process.env, { NODE_ENV: 'development', DATABASE_URL: 'postgres://localhost/testing', MCP_DEV_WRITE_TOKEN: 'test-only' });
let started = false;
try {
  execFileSync('initdb', ['-D', data, '-U', 'tester', '--auth=trust', '-E', 'UTF8', '--locale=C']);
  execFileSync('pg_ctl', ['-D', data, '-l', join(dir, 'server.log'), '-o', `-h '' -k '${dir}' -p 5432`, '-w', 'start']);
  started = true;
  await admin.query('CREATE DATABASE testing');
  for (const file of ['schema', 'dev-whatsapp']) await pool.query(readFileSync(new URL(`../db/${file}.sql`, import.meta.url), 'utf8'));
  await pool.query(`INSERT INTO seasons(id,name,active) VALUES ('season','Dev',true)`);
  const identity = { phone: '+551181111111', name: 'Teste', requestId: '1'.repeat(64) };
  const category = { operation: 'create_category', input: { ...identity, categoryName: 'Frase do ano', nomineeType: 'text' } };
  assert.equal((await submitDevWhatsApp(admin, category)).status, 'rejected');
  const target = process.env.DATABASE_URL;
  for (const url of ['not a database URL', 'postgres://localhost/other']) {
    process.env.DATABASE_URL = url;
    assert.equal((await submitDevWhatsApp(pool, category)).status, 'rejected');
    assert.ok(await createPhoneSession(pool, identity.phone, 'wrong-db'));
  }
  process.env.DATABASE_URL = target;
  process.env.NODE_ENV = 'production';
  assert.equal((await submitDevWhatsApp(pool, category)).status, 'rejected');
  assert.ok(await createPhoneSession(pool, identity.phone, 'production'));
  process.env.NODE_ENV = 'development';
  const send = submission => submitDevWhatsApp(pool, submission);
  const results = await Promise.all([send(category), send(category)]);
  assert.deepEqual(results.map(r => r.status).sort(), ['created', 'replayed']);
  assert.equal((await send({ ...category, input: { ...category.input, requestId: '2'.repeat(64), categoryName: 'Frase-do Áno!' } })).status, 'rejected');
  const catId = async type => (await pool.query('SELECT id FROM categories WHERE nominee_type=$1',[type])).rows[0].id;
  const text = { operation: 'create_nominee', input: { ...identity, categoryId: await catId('text'), requestId: '3'.repeat(64), title: 'Frase citada', content: { type: 'text', saidBy: 'Autora' } } };
  assert.equal((await send(text)).status, 'created');
  assert.equal((await send({ ...text, input: { ...text.input, requestId: '4'.repeat(64) } })).status, 'rejected');
  const images = { ...category, input: { ...identity, categoryName: 'Figurinhas', nomineeType: 'image', requestId: '5'.repeat(64) } };
  assert.equal((await send(images)).status, 'created');
  const { default: sharp } = await import('sharp');
  const body = await sharp({ create: { width: 800, height: 400, channels: 3, background: 'blue' } }).webp().toBuffer();
  const image = { operation: 'create_nominee', input: { ...identity, categoryId: await catId('image'), requestId: '6'.repeat(64), title: 'Figurinha do WhatsApp', caption: 'avante', content: { type: 'image', base64: body.toString('base64') } } };
  assert.equal((await send({ ...image, input: { ...image.input, content: text.input.content } })).status, 'rejected');
  assert.equal((await send(image)).status, 'created');
  const list = { operation: 'list_own_nominees', input: { ...identity, requestId: '0'.repeat(64) } };
  await pool.query("UPDATE seasons SET results_at=clock_timestamp() WHERE active");
  for (const submission of [
    { ...category, input: { ...category.input, categoryName: "Nova" } },
    { ...text, input: { ...text.input, title: "Outra" } },
    { operation: "edit_nominee", input: { ...identity, originalRequestId: text.input.requestId, value: "Outra" } },
    { operation: "remove_nominee", input: { ...identity, originalRequestId: text.input.requestId } },
  ]) {
    const result = await send({ ...submission, input: { ...submission.input, requestId: "fd".repeat(32) } });
    assert.equal(result.status, "rejected");
    assert.match(result.message, /temporada encerrou/);
  }
  assert.equal((await send(text)).status, "replayed");
  const own = await send(list);
  await pool.query("UPDATE seasons SET results_at=NULL WHERE active");
  assert.equal(own.status, 'listed');
  assert.equal(own.preview, undefined);
  assert.deepEqual(own.items.map(item => item.title), ['avante', 'Frase citada']);
  const selected = { ...list.input, originalRequestId: image.input.requestId };
  const preview = await send({ ...list, input: selected });
  const metadata = await sharp(Buffer.from(preview.preview, 'base64')).metadata();
  assert.equal(metadata.format, 'jpeg');
  assert.equal(metadata.width, 640);
  const other = await send({ ...list, input: { ...selected, phone: '+5511981111111' } });
  assert.deepEqual(other.items, []);
  assert.equal(other.preview, undefined);
  globalThis.__aguaAwardsPool = pool;
  const sticker = (await readMcpSeason()).nominees.find(item => item.categoryId === image.input.categoryId);
  assert.equal(sticker.title, 'avante');
  assert.equal(sticker.caption, undefined);
  assert.deepEqual((await pool.query('SELECT body FROM dev_whatsapp_media')).rows[0].body, body);
  assert.equal((await send({ ...image, input: { ...image.input, requestId: '7'.repeat(64) } })).status, 'rejected');
  await pool.query(`INSERT INTO users(id,phone,name,name_key) VALUES ('web','+5511911111111','Teste','teste')`);
  assert.equal((await send({ ...category, input: { ...category.input, categoryName: 'Outra', phone: '+5511911111111', requestId: '8'.repeat(64) } })).status, 'rejected');
  assert.equal((await pool.query('SELECT * FROM dev_whatsapp_receipts')).rowCount, 4);
  assert.ok(await createPhoneSession(pool, '+55 79 ', 'incomplete'));
  assert.ok(await createPhoneSession(pool, '+55 79 98888-7777', 'unknown'));
  assert.equal(await createPhoneSession(pool, '+55 11 8111-1111', 'original'), '');
  assert.equal(await createPhoneSession(pool, '+55 11 98111-1111', 'modern'), '');
  const sessions = await pool.query('SELECT user_id FROM user_sessions');
  assert.equal(sessions.rowCount, 2);
  assert.ok(sessions.rows.every(row => row.user_id === sessions.rows[0].user_id && row.user_id.startsWith('wa-dev:')));
  await pool.query(`INSERT INTO users(id,phone,name,name_key) VALUES ('exact','+5511981111111','Outro','outro')`);
  assert.equal(await createPhoneSession(pool, '+55 11 98111-1111', 'match'), '');
  assert.equal((await pool.query(`SELECT user_id FROM user_sessions WHERE token='match'`)).rows[0].user_id, 'exact');
  console.log('OK: login DEV por telefone, formato antigo, preferência pelo número exato e bloqueio de desconhecidos.');
  await pool.query(`DELETE FROM categories WHERE nominee_type='image'`);
  assert.equal((await pool.query('SELECT * FROM dev_whatsapp_media')).rowCount, 0);
  assert.equal((await send(image)).status, 'replayed');
  // Exercise the real MCP handler and SSE stream with only the Next runtime stubbed.
  mock.module('server-only', () => ({}));
  mock.module('next/cache', () => ({ revalidatePath() {} }));
  process.env.MCP_ACCESS_TOKEN = 'read-only-test';
  const { POST } = await import('../src/app/api/mcp/route.ts');
  const { GET } = await import('../src/app/api/change/route.ts');
  const reader = GET(new Request('http://localhost/api/change')).body.getReader();
  const frame = async () => new TextDecoder().decode((await reader.read()).value);
  assert.match(await frame(), /connected/);
  async function call(name, args) {
    const response = await POST(new Request('http://localhost/api/mcp', {
      method: 'POST', headers: { authorization: 'Bearer test-only', 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    }));
    const json = await response.json();
    assert.equal(response.status, 200, json.error?.message);
    return json.result.structuredContent.status;
  }
  const people = { ...identity, categoryName: 'Prêmio Chico Bento', nomineeType: 'person', emoji: '⭐', requestId: 'a'.repeat(64) };
  assert.equal(await call('create_category', people), 'created');
  assert.equal(await frame(), 'data: {"action":"update"}\n\n');
  assert.deepEqual((await pool.query('SELECT emoji FROM categories ORDER BY nominee_type')).rows, [{ emoji: '⭐' }, { emoji: '🏆' }]);
  const person = { ...identity, categoryId: await catId('person'), title: 'Ana', caption: 'andresa',
    requestId: 'b'.repeat(64), content: { type: 'person', base64: body.toString('base64') } };
  assert.equal(await call('create_nominee', person), 'created');
  assert.equal(await frame(), 'data: {"action":"update"}\n\n');
  assert.deepEqual((await pool.query('SELECT title, caption, body FROM nominees JOIN dev_whatsapp_media ON nominee_id=id')).rows,
    [{ title: 'Ana', caption: 'andresa', body }]);
  assert.equal(await call('create_nominee', person), 'replayed');
  assert.equal(await call('create_nominee', { ...person, requestId: 'c'.repeat(64), content: { type: 'person' } }), 'rejected');
  assert.equal(await call('list_own_nominees', { ...list.input, originalRequestId: person.requestId }), 'listed');
  const removal = { ...identity, requestId: 'f'.repeat(64), originalRequestId: person.requestId };
  assert.equal(await call('remove_nominee', { ...removal, phone: '+5511981111111' }), 'rejected');
  await pool.query("UPDATE seasons SET active=false");
  assert.equal(await call('remove_nominee', removal), 'rejected');
  await pool.query("UPDATE seasons SET active=true");
  await pool.query("UPDATE nominees SET votes=1 WHERE title='Ana'");
  assert.equal(await call('remove_nominee', removal), 'rejected');
  await pool.query("UPDATE nominees SET votes=0 WHERE title='Ana'");
  assert.equal(await call('remove_nominee', removal), 'removed');
  assert.equal(await frame(), 'data: {"action":"update"}\n\n');
  assert.equal(await call('remove_nominee', removal), 'rejected');
  assert.equal(await call('create_nominee', person), 'replayed');
  assert.equal((await pool.query('SELECT * FROM dev_whatsapp_media')).rowCount, 0);
  assert.deepEqual((await pool.query('SELECT title FROM nominees')).rows, [{ title: 'Frase citada' }]);
  const pending = reader.read();
  await reader.cancel();
  assert.equal((await pending).done, true);
  console.log('OK: MCP → pessoa com foto e legenda, um SSE por criação, nenhum em repetição ou rejeição.');
  assert.equal(await call('create_category', { ...images.input, requestId: 'd'.repeat(64) }), 'created');
  const webp = Buffer.concat([Buffer.from('RIFF____WEBP'), Buffer.alloc(4 * 1024 * 1024)]);
  const audio = Buffer.from('OggS____OpusHead');
  const sound = { ...image.input, categoryId: await catId('image'), requestId: 'e'.repeat(64),
    content: { type: 'image', base64: webp.toString('base64'), audio: audio.toString('base64') } };
  assert.equal(await call('create_nominee', { ...sound, content: { ...sound.content, audio: undefined } }), 'rejected');
  assert.equal(await call('create_nominee', sound), 'created');
  const stored = (await pool.query('SELECT image_url,body,audio,audio_mime FROM nominees JOIN dev_whatsapp_media ON nominee_id=id WHERE audio IS NOT NULL')).rows[0];
  assert.ok(stored.image_url.endsWith('?sound=1') && stored.body.equals(webp) && stored.audio.equals(audio));
  assert.equal(stored.audio_mime, 'audio/ogg');
  mock.module('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: 'original' }) }) }));
  const { GET: media } = await import('../src/app/api/dev-media/[id]/route.ts');
  const url = new URL(stored.image_url, 'http://localhost');
  const params = Promise.resolve({ id: url.pathname.split('/').pop() });
  const picture = await media(new Request(url), { params });
  assert.equal(picture.headers.get('Content-Type'), 'image/webp');
  assert.ok(Buffer.from(await picture.arrayBuffer()).equals(webp));
  url.searchParams.set('audio', '1');
  const track = await media(new Request(url), { params });
  assert.equal(track.headers.get('Content-Type'), 'audio/ogg');
  assert.ok(Buffer.from(await track.arrayBuffer()).equals(audio));
  console.log('OK: MCP → figurinha acima de 4 MB com áudio preservado.');
  const edit = { ...identity, requestId: 'ab'.repeat(32), originalRequestId: text.input.requestId, value: 'Texto revisado' };
  assert.equal(await call('edit_nominee', { ...edit, phone: '+5511981111111' }), 'rejected');
  await pool.query("UPDATE nominees SET votes=1 WHERE title='Frase citada'");
  assert.equal(await call('edit_nominee', edit), 'rejected');
  await pool.query("UPDATE nominees SET votes=0 WHERE title='Frase citada'");
  assert.equal(await call('edit_nominee', edit), 'edited');
  assert.equal(await call('edit_nominee', edit), 'replayed');
  assert.equal(await call('edit_nominee', { ...edit, originalRequestId: sound.requestId, requestId: 'ac'.repeat(32) }), 'edited');
  assert.equal((await pool.query("SELECT caption FROM nominees WHERE image_url<>''")).rows[0].caption, edit.value);
  assert.equal((await pool.query("SELECT said_by FROM nominees WHERE title=$1", [edit.value])).rows[0].said_by, 'Autora');
  assert.equal(await call('create_category', { ...identity, requestId: 'ad'.repeat(32), nomineeType: 'audio', categoryName: 'Áudio do ano' }), 'created');
  const voice = { ...identity, categoryId: await catId('audio'), title: 'Áudio do WhatsApp', requestId: 'ae'.repeat(32),
    content: { type: 'audio', base64: body.toString('base64'), audio: audio.toString('base64') } };
  assert.equal(await call('create_nominee', voice), 'created');
  assert.equal(await call('create_nominee', { ...text.input, title: 'Texto livre', requestId: 'af'.repeat(32), content: { type: 'text' } }), 'created');
  await pool.query("UPDATE categories SET nominee_type='phrase' WHERE nominee_type='text'");
  assert.equal(await call('create_nominee', { ...text.input, title: 'Sem autor', requestId: 'ba'.repeat(32), content: { type: 'text' } }), 'rejected');
  assert.equal(await call('create_nominee', { ...text.input, title: 'Com autor', requestId: 'bc'.repeat(32) }), 'created');
  console.log('OK: edição própria sem votos, repetição, legenda, áudio, texto livre e frase.');
  mkdirSync(join(dir, 'bot/data'), { recursive: true });
  const sandbox = new Database(join(dir, 'bot/data/test-messages.sqlite'));
  sandbox.exec(`
    CREATE TABLE sandbox_panel AS SELECT 1 slot, 'owner' owner_id;
    CREATE TABLE sandbox_participants(group_id,actor_id,name,phone);
    INSERT INTO sandbox_participants VALUES ('g','owner','Titular','+551182222222'),
      ('g','new','Novo','+551183333333'),('g','web','Outro nome','+5511911111111'),
      ('g','legacy','Variante','+5511983333333'),('g','failed','Falha','+551184444444');
    CREATE TABLE sandbox_grants(actor_id TEXT PRIMARY KEY,owner_id,grant_id,granted_at);
    CREATE TABLE sandbox_audit(command_id INTEGER PRIMARY KEY,updated_at DEFAULT (unixepoch()),operation,outcome,target_id,actor_id);
    CREATE TABLE sandbox_command_actors AS SELECT group_id,actor_id,actor_id message_id FROM sandbox_participants WHERE actor_id!='owner';
    CREATE TABLE registration_results AS SELECT group_id,message_id,actor_id!='failed' registered FROM sandbox_command_actors;
  `);
  sandbox.close();
  const syncScript = fileURLToPath(new URL('./sync-dev-participants.mjs', import.meta.url));
  const databaseUrl = `postgres://tester@localhost/testing?host=${encodeURIComponent(dir)}&port=5432`;
  const syncParticipants = () => execFileSync('node', [syncScript, '--once'], {
    cwd: dir, env: { PATH: process.env.PATH, DATABASE_URL: databaseUrl, NODE_ENV: 'development' },
  });
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    const stream = GET(new Request('http://localhost/api/change')).body.getReader();
    await stream.read();
    await Bun.sleep(550);
    syncParticipants();
    assert.equal(new TextDecoder().decode((await stream.read()).value), 'data: {"action":"update"}\n\n');
    syncParticipants();
    await Bun.sleep(750);
    const extra = stream.read();
    await stream.cancel();
    assert.equal((await extra).done, true);
    console.log('OK: cadastro automático em outro processo atualiza SSE apenas na inserção.');
  } finally {
    process.chdir(cwd);
  }
  const access = new Database(join(dir, 'bot/data/test-messages.sqlite'));
  assert.deepEqual(access.query('SELECT actor_id,owner_id FROM sandbox_grants').all(), [{ actor_id: 'new', owner_id: 'owner' }]);
  assert.equal(access.query('SELECT count(*) n FROM sandbox_audit').get().n, 1);
  const snapshot = (await pool.query('SELECT people FROM dev_participant_snapshot')).rows[0].people;
  assert.equal(snapshot.find(person => person.name === 'Novo').status, 'Envios liberados');
  access.exec(`DELETE FROM sandbox_grants WHERE actor_id='new';
    INSERT INTO sandbox_audit(command_id,actor_id,target_id,operation,outcome) VALUES(1,'owner','new','revogar','revoked');
    INSERT INTO sandbox_command_actors VALUES ('g','new','again');
    INSERT INTO registration_results VALUES ('g','again',1);`);
  syncParticipants();
  assert.equal(access.query('SELECT count(*) n FROM sandbox_grants').get().n, 0);
  access.close();
  assert.equal(await createPhoneSession(pool, '+55 11 98333-3333', 'registered'), '');
  assert.equal((await pool.query('SELECT count(*)::int n FROM users')).rows[0].n, 4);
  assert.equal((await pool.query(`SELECT name FROM users WHERE id='web'`)).rows[0].name, 'Teste');
  assert.equal((await pool.query(`SELECT people::text FROM dev_participant_snapshot`)).rows[0].people.includes('+5511'), false);
  console.log('OK: cadastro explícito, login antes de publicar, repetição, privacidade e conflitos.');
  Object.assign(process.env, { NODE_ENV: 'production', VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'dev', DEV_PREVIEW_ENABLED: '1' });
  assert.equal(await createPhoneSession(pool, identity.phone, 'preview'), '');
  assert.equal((await send(category)).status, 'rejected');
  for (const [key, value] of Object.entries({
    VERCEL_ENV: 'production', VERCEL_GIT_COMMIT_REF: 'main', DEV_PREVIEW_ENABLED: '0', DATABASE_URL: 'postgres://localhost/other',
  })) {
    const previous = process.env[key];
    process.env[key] = value;
    assert.ok(await createPhoneSession(pool, identity.phone, 'blocked'), key);
    process.env[key] = previous;
  }
  console.log('OK: bloqueio de produção e banco incorreto, concorrência, repetição, duplicatas, identidade, texto, imagem e exclusão.');
} finally {
  await Promise.all([pool.end(), admin.end()]);
  if (started) execFileSync('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
  rmSync(dir, { recursive: true, force: true });
}
