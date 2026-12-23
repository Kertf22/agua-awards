import { randomUUID } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout } from 'node:timers/promises';
import pg from 'pg';
import { changePanelAccess, readWhatsAppPanel } from '../src/lib/whatsapp-panel.ts';
import { participantSnapshot } from '../src/lib/participant-snapshot.ts';
import { loadDatabaseUrl } from './database-url.mjs';

const connectionString = loadDatabaseUrl();
if (process.env.NODE_ENV === 'production' || new URL(connectionString).pathname !== '/testing') {
  throw new Error('Sincronização de participantes restrita ao banco testing.');
}
const pool = new pg.Pool({ connectionString, max: 1, connectionTimeoutMillis: 8000, statement_timeout: 8000 });
pool.on('error', () => console.error('Participantes DEV: conexão encerrada.'));
const sandboxPath = 'bot/data/test-messages.sqlite';
if (!existsSync(sandboxPath)) throw new Error('Sandbox DEV ausente.');
const db = new DatabaseSync(sandboxPath);
db.exec('PRAGMA busy_timeout=2000');
const once = process.argv.includes('--once');
// Only a successful registration in the validated group qualifies, not an ordinary !agua command.
async function syncRegisteredAccess(client, { owner, participants }) {
  let inserted = false;
  const lookup = db.prepare('SELECT phone FROM sandbox_participants WHERE actor_id=?');
  for (const person of participants) {
    if (!person.registered) continue;
    const phone = lookup.get(person.id)?.phone;
    if (typeof phone !== 'string' || !/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error('Telefone inválido.');
    const legacy = /^(\+55[1-9]\d)([6-9]\d{7})$/.exec(phone);
    const modern = /^(\+55[1-9]\d)9([6-9]\d{7})$/.exec(phone);
    const alternate = legacy ? legacy[1] + '9' + legacy[2] : modern ? modern[1] + modern[2] : null;
    // Never claim a web account or shadow the login's Brazilian ninth-digit fallback.
    const created = await client.query(`INSERT INTO users(id,phone,name,name_key)
      SELECT $1,$2,$3,$4 WHERE NOT EXISTS (SELECT 1 FROM users WHERE phone IN ($2,$5))
      ON CONFLICT (phone) DO NOTHING`, [
      `wa-dev:${randomUUID()}`, phone, person.name, person.name.toLocaleLowerCase('pt-BR'), alternate,
    ]);
    if (created.rowCount) inserted = true;
    // Revision zero is checked again under the panel's write lock. Never undo a revocation.
    if (person.id === owner || person.allowed || person.revision !== 0) continue;
    const account = await client.query(`SELECT 1 FROM users WHERE phone=$1 AND id LIKE 'wa-dev:%'`, [phone]);
    if (!account.rowCount) continue;
    const result = changePanelAccess(db, { owner, actor: person.id, revision: 0, action: 'grant' });
    if (result === 'invalid') throw new Error('Cadastro ou titular alterado.');
  }
  return inserted;
}

function maskedParticipants(panel) {
  return participantSnapshot.parse(panel.participants.map(person => ({
    name: person.name, suffix: person.suffix,
    status: person.id === panel.owner ? 'Titular' : person.allowed ? 'Envios liberados' : person.registered ? 'Só prévias' : 'Sem cadastro',
  })));
}

let previous;
let lastSync = 0;
async function sync() {
  const panel = readWhatsAppPanel(db);
  if (!panel) throw new Error('Grupo não validado.');
  const state = JSON.stringify([panel.owner, panel.participants]);
  if (previous === state && Date.now() - lastSync < 120000) return;
  maskedParticipants(panel);
  const client = await pool.connect();
  try {
    const result = await client.query('SELECT current_database() AS db');
    if (result.rows[0]?.db !== 'testing') throw new Error('Banco incorreto.');
    const inserted = await syncRegisteredAccess(client, panel);
    const current = readWhatsAppPanel(db);
    if (current?.owner !== panel.owner) throw new Error('Titular alterado.');
    const people = maskedParticipants(current);
    const payload = JSON.stringify(people);
    if (!previous) await client.query(`CREATE TABLE IF NOT EXISTS dev_participant_snapshot (
      singleton boolean PRIMARY KEY CHECK (singleton), people jsonb NOT NULL, synced_at timestamptz NOT NULL)`);
    await client.query(`INSERT INTO dev_participant_snapshot VALUES (true, $1::jsonb, now())
      ON CONFLICT (singleton) DO UPDATE SET people=excluded.people, synced_at=excluded.synced_at`, [payload]);
    // The local Next process watches this marker. Never write participant data to it.
    if (inserted) writeFileSync('bot/data/participants.changed', '');
    if (previous !== state) console.log('Participantes DEV sincronizados:', people.length);
    previous = state;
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
