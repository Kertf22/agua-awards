// Run only against an isolated, disposable PostgreSQL cluster, never DATABASE_URL.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import pg from 'pg';
import { applyVote, readDatabase, readDatabaseWithResults, rankNominees } from '../src/lib/db.ts';
import { buildWrapped } from '../src/lib/wrapped.ts';

const dir = mkdtempSync(join(tmpdir(), 'agua-pg-'));
const data = join(dir, 'db');
const database = new pg.Pool({ host: dir, port: 5432, database: 'postgres', user: 'tester', ssl: false });
let started = false;
try {
  execFileSync('initdb', ['-D', data, '-U', 'tester', '--auth=trust', '-E', 'UTF8', '--locale=C']);
  execFileSync('pg_ctl', ['-D', data, '-l', join(dir, 'server.log'), '-o', `-h '' -k '${dir}' -p 5432`, '-w', 'start']);
  started = true;
  const sql = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
  globalThis.__aguaAwardsPool = database;
  await database.query(sql.split('-- Keep historical star ballots')[0]);
  await database.query(`
    INSERT INTO users(id,name,name_key,phone) VALUES ('p','Ana','ana','+5511912345678'),('q','Bia','bia','+5511912345679');
    INSERT INTO seasons(id,name,active) VALUES ('s','Atual',true),('t','Anterior',false);
    INSERT INTO categories(id,season_id,slug,name,created_by) VALUES
      ('one','s','one','Frases','p'),('two','s','two','Fotos','p'),('old','t','old','Ano anterior','p');
    INSERT INTO nominees(id,category_id,title,image_url,kind,created_by,votes) VALUES
      ('a','one','Primeira','','image','p',5),('b','one','Segunda','','image','p',0),
      ('c','one','Terceira','','image','p',0),('d','two','Foto','','image','q',0),('e','old','Outra','','image','q',4);
    INSERT INTO user_votes VALUES ('p','one','a',5);
  `);
  const entries = async () => (await readDatabaseWithResults()).nominees.filter(n => n.categoryId === 'one');
  assert.equal((await entries()).every(n => n.votes === 0), true);
  assert.equal((await database.query("SELECT points FROM nominee_scores WHERE id='e'")).rows[0].points, 4);
  assert.equal((await database.query('SELECT score FROM user_votes')).rows[0].score, 5);
  assert.equal(await applyVote('e','p',3), 'missing');
  const vote = (id, score) => applyVote(id,'p',score);
  const scores = async () => Object.fromEntries((await entries()).map(n => [n.id,n.votes]));
  await vote('a',3);
  await vote('b',2);
  await vote('d',3);
  await vote('a',2);
  assert.deepEqual(await scores(), {a:2,b:3,c:0});
  await vote('c',3);
  await vote('c',3);
  assert.deepEqual(await scores(), {a:2,b:0,c:3});
  await vote('a',0);
  assert.deepEqual(await scores(), {a:0,b:0,c:3});
  await assert.rejects(vote('c',4), {code:'23514'});
  await Promise.all(['a','b','c'].map(id => vote(id,3)));
  assert.equal((await entries()).reduce((total,n) => total+n.votes,0),3);
  await vote('a',3);
  await vote('b',2);
  await vote('c',1);
  await applyVote('b','q',1);
  await database.query(sql);
  assert.deepEqual(await scores(), {a:3,b:3,c:1});
  const hidden = await readDatabase();
  assert.ok(hidden.nominees.every(n => !n.votes && !n.gold && !n.silver));
  const category = hidden.categories.filter(c => c.id === 'one');
  const slides = nominees => buildWrapped(category, nominees).filter(s => s.kind === 'winner');
  assert.deepEqual(slides(await entries()).map(s => [s.position,s.winners[0].id]), [[3,'c'],[2,'b'],[1,'a']]);
  const tie = (await entries()).map(n => ({...n, votes:3, gold:0, silver:n.id==='a'?0:1}));
  assert.deepEqual(rankNominees(tie).map(n => n.position), [1,1,3]);
  assert.deepEqual(slides(tie).map(s => s.winners.length), [1,2]);
  assert.equal(slides(hidden.nominees)[0].winners.length,0);
  await database.query("UPDATE seasons SET results_at = now() + interval '1 hour' WHERE active");
  assert.equal((await readDatabase()).resultsVisible, false);
  assert.equal(await vote('a',3), 'ok');
  await database.query("UPDATE seasons SET results_at = now() WHERE active");
  assert.equal(await applyVote('d','q',3), 'closed');
  assert.equal(await vote('a',2), 'closed');
  assert.equal(await vote('c',0), 'closed');
  const released = await readDatabase();
  assert.equal(released.resultsVisible, true);
  assert.deepEqual(slides(released.nominees.filter(n => n.categoryId === 'one')), slides(await entries()));
  assert.deepEqual(await scores(), {a:3,b:3,c:1});
  console.log('OK: encerramento, migração, sigilo, concorrência, troca, retirada, desempate e Wrapped.');
} finally {
  await database.end();
  if (started) execFileSync('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
  rmSync(dir, { recursive: true, force: true });
}
