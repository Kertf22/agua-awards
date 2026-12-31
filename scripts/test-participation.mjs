// Run only against an isolated, disposable PostgreSQL cluster, never DATABASE_URL.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import pg from 'pg';
import { createPhoneSession } from '../src/lib/phone-login.ts';
import { cleanCategoryName, normalizeParticipantPhone } from '../src/lib/participation.ts';

const dir = mkdtempSync(join(tmpdir(), 'agua-pg-'));
const data = join(dir, 'db');
const database = new pg.Pool({ host: dir, port: 5432, database: 'postgres', user: 'tester', ssl: false });
let started = false;
try {
  execFileSync('initdb', ['-D', data, '-U', 'tester', '--auth=trust', '-E', 'UTF8', '--locale=C']);
  execFileSync('pg_ctl', ['-D', data, '-l', join(dir, 'server.log'), '-o', `-h '' -k '${dir}' -p 5432`, '-w', 'start']);
  started = true;
  const sql = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
  await database.query(sql);
  await database.query(sql);
  const phone = normalizeParticipantPhone('(11) 91234-5678');
  assert.equal(phone, '+5511912345678');
  assert.equal(normalizeParticipantPhone('55 11 91234 5678'), phone);
  assert.equal(normalizeParticipantPhone('abcd'), null);
  await database.query(`INSERT INTO users(id,name,name_key,phone) VALUES ('p','Ana','ana',$1),('q','Ana','ana','+5521912345678')`, [phone]);
  Object.assign(process.env, { NODE_ENV: 'production', VERCEL_ENV: 'production' });
  assert.equal(await createPhoneSession(database, '(11) 91234-5678', 'known'), '');
  assert.ok(await createPhoneSession(database, '+55 79 98888-7777', 'unknown'));
  assert.ok(await createPhoneSession(database, '+55 (79)', 'invalid'));
  assert.deepEqual((await database.query('SELECT token, user_id FROM user_sessions')).rows, [{ token: 'known', user_id: 'p' }]);
  assert.equal((await database.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 2);
  await assert.rejects(database.query(`INSERT INTO users(id,name,name_key,phone) VALUES ('r','Bia','bia',$1)`, [phone]), { constraint: 'users_phone_idx' });
  await database.query(`INSERT INTO seasons (id,name,active) VALUES ('s','2026',true),('t','2027',false)`);
  const category = (id, name, creator = 'p', season = 's') => database.query(`INSERT INTO categories(id,season_id,slug,name,created_by) VALUES ($1,$2,$1,$3,$4) RETURNING clean_name`, [id, season, name, creator]);
  const name = 'Fráse do Ano!! 🏆';
  const key = (await category('one', name)).rows[0].clean_name;
  assert.equal(key, 'frasedoano');
  assert.equal(key, cleanCategoryName(name));
  await assert.rejects(category('two','FRASE-doAno','q'), { constraint: 'categories_season_clean_name_idx' });
  await assert.rejects(category('bad','!!!'), { constraint: 'category_clean_name_required' });
  await category('two','Melhores fotos');
  await assert.rejects(database.query(`UPDATE categories SET name='frasedoano' WHERE id='two'`), { constraint: 'categories_season_clean_name_idx' });
  await database.query(`UPDATE categories SET name='Melhores fotos 2!' WHERE id='two'`);
  assert.equal((await database.query(`SELECT clean_name FROM categories WHERE id='two'`)).rows[0].clean_name, 'melhoresfotos2');
  async function race(jobs, expected, constraint) {
    const results = await Promise.allSettled(jobs);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, expected);
    for (const result of results) if (result.status === 'rejected') assert.equal(result.reason.constraint, constraint);
  }
  await race(Array.from({ length: 6 }, (_, i) => category(`c${i}`, `Categoria ${i}`)), 6);
  await category('new', name, 'p', 't');
  const nominate = (id, user = 'p', categoryId = 'one') => database.query(`INSERT INTO nominees(id,category_id,title,image_url,kind,created_by) VALUES ($1,$2,'teste','','image',$3)`, [id,categoryId,user]);
  await race(Array.from({ length: 7 }, (_, i) => nominate(`n${i}`)), 7);
  await assert.rejects(nominate('no-creator', null), { constraint: 'participant_required' });
  await nominate('another-person', 'q');
  await nominate('another-category', 'p', 'two');
  // Simulate the previous check constraint with live data, then run the upgrade twice.
  await database.query(`ALTER TABLE categories DROP CONSTRAINT categories_nominee_type_v2;
    ALTER TABLE categories ADD CONSTRAINT categories_nominee_type_check CHECK (nominee_type IN ('text','person','image'));
    UPDATE categories SET slug='frase-do-ano' WHERE id IN ('one','new')`);
  await category('audio-do-ano', 'Áudio do ano');
  await nominate('old-audio', 'p', 'audio-do-ano');
  await database.query(sql);
  const types = async () => (await database.query("SELECT id,nominee_type FROM categories WHERE id IN ('one','new','audio-do-ano') ORDER BY id")).rows;
  assert.deepEqual(await types(), [{ id:'audio-do-ano', nominee_type:'audio' }, { id:'new', nominee_type:'text' }, { id:'one', nominee_type:'phrase' }]);
  await database.query("UPDATE categories SET nominee_type='text' WHERE id='audio-do-ano'");
  await database.query(sql);
  assert.equal((await types())[0].nominee_type, 'text');
  assert.equal((await database.query("SELECT title FROM nominees WHERE id='old-audio'")).rows[0].title, 'teste');
  await database.query("UPDATE seasons SET results_at=clock_timestamp() WHERE active");
  const closed = { constraint: 'submissions_closed' };
  await assert.rejects(category('late', 'Categoria atrasada'), closed);
  await assert.rejects(nominate('late'), closed);
  for (const statement of [
    "UPDATE categories SET name='Alterada' WHERE id='one'",
    "DELETE FROM categories WHERE id='one'",
    "UPDATE nominees SET title='Alterada' WHERE id='n0'",
    "DELETE FROM nominees WHERE id='n0'",
  ]) await assert.rejects(database.query(statement), closed);
  await database.query(sql);
  await database.query("UPDATE seasons SET results_at=now()+interval '1 hour' WHERE active");
  await category('late', 'Categoria reaberta');
  await nominate('late');
  console.log('OK: encerramento bloqueia criação, edição e exclusão no banco e permite reabertura.');
  console.log('OK: migração preserva indicação, temporada anterior e escolha posterior do admin.');
  console.log('OK: telefone, chave normalizada, duplicatas, edições, envios concorrentes sem limite e temporadas.');
} finally {
  await database.end();
  if (started) execFileSync('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
  rmSync(dir, { recursive: true, force: true });
}
