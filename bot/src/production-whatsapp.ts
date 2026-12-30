import { readFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { parseEnv } from "node:util";
import { Pool } from "pg";
import { rankNominees, readMcpSeason } from "../../src/lib/db.ts";
import { enrollProductionRoster, productionWhatsAppPhone, registerProductionParticipant, submitProductionWhatsApp } from "../../src/lib/dev-whatsapp.ts";
import { changePanelAccess } from "../../src/lib/whatsapp-panel.ts";
import type { Contact, WAMessage } from "baileys";
import { profileName, whatsappPhone } from "./participant-registration.ts";
import { formatAwardQuery } from "./award-commands.ts";

/** Only the configured main group can supply production roster data. */
export async function verifyMainGroup<T extends { id: string; subject: string }>(socket: { groupMetadata(id: string): Promise<T> }, group: string) {
  const metadata = await socket.groupMetadata(group);
  const subject = metadata.subject.normalize("NFC").trim().toLowerCase().replace(/’/g, "'");
  if (metadata.id !== group || subject !== "grupo da falta d'água") throw new Error("Grupo principal não confirmado.");
  return metadata;
}

/** Refresh mention aliases only after enrollment succeeds. Never create grants from membership. */
export async function syncMainRoster(db: DatabaseSync, group: string, members: readonly Contact[],
  resolvePhone: (lid: string) => Promise<string | null>, enroll: ProductionWhatsApp["enroll"]) {
  const aliases = new Map<string, string>();
  const profiles = new Map<string, string>();
  const observed = db.prepare(`SELECT ctx.sender_name FROM messages m JOIN preview_context ctx
    ON ctx.group_id=m.group_id AND ctx.message_id=m.whatsapp_message_id
    WHERE m.group_id=? AND m.sender_id IN (?,?) AND ctx.sender_name<>'' ORDER BY m.rowid DESC LIMIT 1`);
  let unresolved = 0;
  for (const member of members) {
    const lid = member.id.endsWith("@lid") ? member.id : member.lid;
    const phone = whatsappPhone(member.id) ?? whatsappPhone(member.phoneNumber) ?? (lid && whatsappPhone(await resolvePhone(lid)));
    if (!phone) { unresolved++; continue; }
    const jid = `${phone.slice(1)}@s.whatsapp.net`;
    aliases.set(jid, phone);
    if (lid) aliases.set(lid, phone);
    const previous = observed.get(group, jid, lid ?? null)?.sender_name;
    const name = profileName(member.notify) ?? profileName(typeof previous === "string" ? previous : null);
    const mobile = productionWhatsAppPhone(phone);
    profiles.set(mobile, name ?? profiles.get(mobile) ?? "");
  }
  const names = await enroll(profiles);
  if (names.size !== profiles.size) throw new Error("Cadastro incompleto do grupo principal.");
  const alias = db.prepare("INSERT INTO roster_mentions(group_id,jid,phone,name) VALUES (?,?,?,?)");
  const participant = db.prepare(`INSERT INTO sandbox_participants(group_id,phone,name,actor_id) VALUES (?,?,?,lower(hex(randomblob(16))))
    ON CONFLICT(group_id,phone) DO UPDATE SET name=excluded.name WHERE excluded.name<>''`);
  const pending = db.prepare("INSERT OR IGNORE INTO pending_roster_profiles VALUES (?,?)");
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM roster_mentions WHERE group_id=?").run(group);
    db.prepare("DELETE FROM pending_roster_profiles WHERE group_id=?").run(group);
    for (const [jid, phone] of aliases) {
      const name = names.get(productionWhatsAppPhone(phone)) ?? "";
      alias.run(group, jid, phone, name);
      if (!whatsappPhone(jid)) continue;
      participant.run(group, phone, name);
      if (!name) pending.run(group, phone);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return { registered: names.size, pending: [...names.values()].filter(name => !name).length, unresolved };
}

/** Grant only the sender of this registration, never everyone in the local inbox. */
export async function registerMainSender(db: DatabaseSync, group: string, id: string,
  register: (phone: string, name: string) => Promise<string>) {
  const row = db.prepare(`SELECT p.phone,p.name,p.actor_id,s.owner_id FROM registration_results r
    JOIN sandbox_command_actors a ON a.group_id=r.group_id AND a.message_id=r.message_id
    JOIN sandbox_participants p ON p.actor_id=a.actor_id AND p.group_id=r.group_id
    JOIN sandbox_panel s ON s.slot=1 WHERE r.group_id=? AND r.message_id=? AND r.registered=1`).get(group, id);
  if (typeof row?.phone !== "string" || typeof row.name !== "string" || typeof row.actor_id !== "string" || typeof row.owner_id !== "string") {
    throw new Error("Cadastro sem identificação confirmada.");
  }
  await register(row.phone, row.name);
  if (row.actor_id !== row.owner_id) {
    // Revision zero prevents a repeated registration from overriding an explicit revocation.
    changePanelAccess(db, { owner: row.owner_id, actor: row.actor_id, revision: 0, action: "grant" });
  }
}

/** Complete only pre-enrolled members with a verified sender number and WhatsApp profile name. */
export function createRosterCompletion(db: DatabaseSync, group: string, register: ProductionWhatsApp["register"]) {
  db.exec(`CREATE TABLE IF NOT EXISTS pending_roster_profiles (
    group_id TEXT NOT NULL, phone TEXT NOT NULL, PRIMARY KEY(group_id,phone)
  ) STRICT`);
  const pending = db.prepare("SELECT 1 FROM pending_roster_profiles WHERE group_id=? AND phone=?");
  const finish = db.prepare("DELETE FROM pending_roster_profiles WHERE group_id=? AND phone=?");
  const inFlight = new Set<string>();
  return async (message: WAMessage) => {
    const { remoteJid, fromMe, participant, participantAlt } = message.key;
    if (remoteJid !== group || fromMe) return;
    const phone = whatsappPhone(participant) ?? whatsappPhone(participantAlt) ?? whatsappPhone(message.participant)
      ?? db.prepare("SELECT phone FROM roster_mentions WHERE group_id=? AND jid=?").get(group, participant ?? null)?.phone;
    const name = profileName(message.pushName);
    if (typeof phone !== "string" || !name || inFlight.has(phone) || !pending.get(group, phone)) return;
    inFlight.add(phone);
    try {
      await register(phone, name);
      db.prepare("UPDATE sandbox_participants SET name=? WHERE group_id=? AND phone=? AND name=''").run(name, group, phone);
      db.prepare("UPDATE roster_mentions SET name=? WHERE group_id=? AND phone=? AND name=''").run(name, group, phone);
      finish.run(group, phone);
    } finally {
      inFlight.delete(phone);
    }
  };
}

/** The production connection is local to the listener. No public MCP write token or inherited DEV URL. */
export async function connectProductionWhatsApp() {
  const { DATABASE_URL: connectionString } = parseEnv(readFileSync(new URL("../../.env.production.local", import.meta.url), "utf8"));
  if (!connectionString || new URL(connectionString).pathname !== "/neondb") throw new Error("Configure o banco de produção neondb.");
  const pool = new Pool({ connectionString, max: 4, connectionTimeoutMillis: 10000, statement_timeout: 15000 });
  pool.on("error", () => console.error("Conexão de produção interrompida."));
  try {
    const ready = await pool.query(`SELECT 1 WHERE current_database()='neondb'
      AND to_regclass('public.whatsapp_receipts') IS NOT NULL AND to_regclass('public.whatsapp_media') IS NOT NULL
      AND (SELECT count(*) FROM seasons WHERE active)=1`);
    if (!ready.rowCount) throw new Error("Confirme o esquema e a temporada de produção.");
  } catch (error) {
    await pool.end();
    throw error;
  }
  const listCategories = async () => (await readMcpSeason(pool)).categories;
  return {
    listCategories,
    query: (command: Parameters<typeof formatAwardQuery>[0]) => formatAwardQuery(command, {
      listCategories,
      async listNominees() { return (await readMcpSeason(pool)).nominees; },
      async getRankings() {
        const season = await readMcpSeason(pool);
        const resultsAt = season.resultsAt?.toISOString() ?? null;
        if (!season.resultsVisible) return { resultsVisible: false, resultsAt };
        const rankings = rankNominees(season.nominees).map(({ id, categoryId, title, votes, position }) =>
          ({ position, id, categoryId, title, points: votes }));
        return { resultsVisible: true, resultsAt, rankings };
      },
    }),
    enroll: (members: ReadonlyMap<string, string>) => enrollProductionRoster(pool, members),
    register: (phone: string, name: string) => registerProductionParticipant(pool, phone, name),
    submit: (input: Parameters<typeof submitProductionWhatsApp>[1]) => submitProductionWhatsApp(pool, input),
    close: () => pool.end(),
  };
}

export type ProductionWhatsApp = Awaited<ReturnType<typeof connectProductionWhatsApp>>;
