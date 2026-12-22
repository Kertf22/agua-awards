// node --env-file=.env.development.local scripts/prepare-dev-whatsapp.mjs
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const connectionString = process.env.DATABASE_URL;
if ((process.env.NODE_ENV ?? 'development') !== 'development' || !connectionString ||
    new URL(connectionString).pathname !== '/testing') throw new Error('Use o banco testing de desenvolvimento.');
const client = new pg.Client({ connectionString });
try {
  await client.connect();
  await client.query('BEGIN');
  await client.query("SET LOCAL lock_timeout='5s'");
  if (!(await client.query("SELECT 1 WHERE current_database()='testing'")).rowCount) throw new Error('Banco incorreto.');
  for (const file of ['schema', 'dev-whatsapp']) {
    await client.query(await readFile(new URL(`../db/${file}.sql`, import.meta.url), 'utf8'));
  }
  const active = await client.query('SELECT 1 FROM seasons WHERE active');
  if (active.rowCount !== 1) throw new Error('Sem temporada ativa.');
  await client.query('COMMIT');
  console.log('DEV: esquema do WhatsApp aplicado em testing. Temporada ativa confirmada.');
} catch {
  process.exitCode = 1;
  console.error('Não foi possível confirmar a migração DEV. Confira o banco e a temporada.');
} finally {
  await client.end();
}
