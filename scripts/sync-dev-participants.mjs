import { DatabaseSync } from 'node:sqlite';
import { setTimeout } from 'node:timers/promises';
import pg from 'pg';
import { readWhatsAppPanel } from '../src/lib/whatsapp-panel.ts';
import { participantSnapshot } from '../src/lib/participant-snapshot.ts';
import { loadDatabaseUrl } from './database-url.mjs';

const connectionString = loadDatabaseUrl();
if (process.env.NODE_ENV === 'production' || new URL(connectionString).pathname !== '/testing') {
  throw new Error('Sincronização de participantes restrita ao banco testing.');
}
const pool = new pg.Pool({ connectionString, max: 1, connectionTimeoutMillis: 8000, statement_timeout: 8000 });
pool.on('error', () => console.error('Participantes DEV: conexão encerrada.'));
const db = new DatabaseSync('bot/data/test-messages.sqlite', { readOnly: true });
const once = process.argv.includes('--once');
let previous;
let lastSync = 0;
async function sync() {
  const panel = readWhatsAppPanel(db);
  if (!panel) throw new Error('Grupo não validado.');
  const people = participantSnapshot.parse(panel.participants.map(person => ({
    name: person.name, suffix: person.suffix,
    status: person.id === panel.owner ? 'Titular' : person.allowed ? 'Envios liberados' : person.registered ? 'Só prévias' : 'Sem cadastro',
  })));
  const payload = JSON.stringify(people);
  if (previous === payload && Date.now() - lastSync < 120000) return;
  const client = await pool.connect();
  try {
    const result = await client.query('SELECT current_database() AS db');
    if (result.rows[0]?.db !== 'testing') throw new Error('Banco incorreto.');
    if (!previous) await client.query(`CREATE TABLE IF NOT EXISTS dev_participant_snapshot (
      singleton boolean PRIMARY KEY CHECK (singleton), people jsonb NOT NULL, synced_at timestamptz NOT NULL)`);
    await client.query(`INSERT INTO dev_participant_snapshot VALUES (true, $1::jsonb, now())
      ON CONFLICT (singleton) DO UPDATE SET people=excluded.people, synced_at=excluded.synced_at`, [payload]);
    if (previous !== payload) console.log('Participantes DEV sincronizados:', people.length);
    previous = payload;
    lastSync = Date.now();
  } finally {
    client.release();
  }
}
try {
  do {
    try { await sync(); } catch {
      console.error('Participantes DEV: falha ao sincronizar. Verifique o SQLite e o banco testing.');
      if (once) process.exitCode = 1;
    }
    if (!once) await setTimeout(15000);
  } while (!once);
} finally {
  db.close();
  await pool.end();
}
