import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

// Load the project's local connection without printing credentials.
for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const match = line.match(/^DATABASE_URL=(.*)$/);
  if (match && !process.env.DATABASE_URL) process.env.DATABASE_URL = match[1].replace(/^['"]|['"]$/g, '');
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query('BEGIN');
  await client.query('LOCK TABLE categories, nominees IN ACCESS EXCLUSIVE MODE');
  await client.query(`CREATE TABLE IF NOT EXISTS seasons (id TEXT PRIMARY KEY, name TEXT NOT NULL, active BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await client.query('CREATE UNIQUE INDEX IF NOT EXISTS seasons_one_active_idx ON seasons (active) WHERE active');
  await client.query('ALTER TABLE categories ADD COLUMN IF NOT EXISTS season_id TEXT REFERENCES seasons(id)');
  const existing = await client.query('SELECT count(*)::int AS count FROM seasons');
  if (existing.rows[0].count) throw new Error('Temporadas já existem; nenhuma alteração foi aplicada.');
  const year = String(new Date().getFullYear());
  const archived = randomUUID();
  await client.query('INSERT INTO seasons (id, name, active) VALUES ($1, $2, false), ($3, $4, true)', [archived, `${year} — anterior`, randomUUID(), year]);
  await client.query('UPDATE categories SET season_id = $1 WHERE season_id IS NULL', [archived]);
  await client.query('ALTER TABLE categories ALTER COLUMN season_id SET NOT NULL');
  await client.query('ALTER TABLE categories DROP CONSTRAINT IF EXISTS categories_slug_key');
  await client.query('CREATE UNIQUE INDEX IF NOT EXISTS categories_season_slug_idx ON categories (season_id, slug)');
  const counts = await client.query('SELECT (SELECT count(*) FROM categories)::int AS categories, (SELECT count(*) FROM nominees)::int AS nominees');
  await client.query('COMMIT');
  console.log('Temporada anterior arquivada:', counts.rows[0]);
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally { await client.end(); }
