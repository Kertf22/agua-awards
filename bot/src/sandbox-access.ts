import { commandText } from "./command-text.ts";
import type { DatabaseSync } from "node:sqlite";
import type { DevSubmissionResult } from "../../src/lib/dev-submission.ts";

export function isRemovalRequest(text: unknown) {
  return typeof text === "string" && /^!agua\s+remover(?:\s|$)/iu.test(text.trim());
}

export function isAccessRequest(text: unknown) {
  return typeof text === "string" && /^!agua\s+(?:acesso|autorizar|revogar)(?:\s|$)/iu.test(text.trim());
}

/** Bind commands to the WhatsApp identity and grant observed at capture, never to a display name. */
export function createActorCapture(db: DatabaseSync, group: string) {
  if (!db.prepare("SELECT 1 FROM pragma_table_info('sandbox_participants') WHERE name='actor_id'").get()) {
    db.exec("ALTER TABLE sandbox_participants ADD COLUMN actor_id TEXT");
  }
  db.exec(`UPDATE sandbox_participants SET actor_id=lower(hex(randomblob(16))) WHERE actor_id IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS sandbox_actor_key ON sandbox_participants(actor_id);
    CREATE TABLE IF NOT EXISTS sandbox_grants (
      actor_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, grant_id INTEGER NOT NULL, granted_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sandbox_command_actors (
      group_id TEXT NOT NULL, message_id TEXT NOT NULL, actor_id TEXT NOT NULL, grant_id INTEGER,
      PRIMARY KEY(group_id, message_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sandbox_audit (
      command_id INTEGER PRIMARY KEY, actor_id TEXT, target_id TEXT, operation TEXT NOT NULL,
      outcome TEXT NOT NULL, updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    ) STRICT;
    CREATE INDEX IF NOT EXISTS sandbox_audit_target ON sandbox_audit(target_id,outcome);`);
  const capture = db.prepare(`INSERT INTO sandbox_command_actors(group_id,message_id,actor_id,grant_id)
    SELECT p.group_id,?,p.actor_id,g.grant_id FROM sandbox_participants p
    LEFT JOIN sandbox_grants g ON g.actor_id=p.actor_id WHERE p.group_id=? AND p.phone=?`);
  return (id: string, phone: string) => capture.run(id, group, phone);
}

type Profile = { phone: string; name: string };
type WriteResult = DevSubmissionResult | { status: "pending"; message: string; preview?: string };
type Decision = WriteResult | { status: "preview" } | { status: "access"; message: string };

/** Only explicit replies to a captured registration can change access. Audit and grant commit together. */
export function createSandboxAccess(db: DatabaseSync, group: string, ownerProfile: () => Profile | null) {
  const ownerKey = db.prepare("SELECT actor_id FROM sandbox_participants WHERE group_id=? AND phone=?");
  const audit = db.prepare(`INSERT INTO sandbox_audit(command_id,actor_id,target_id,operation,outcome) VALUES (?,?,?,?,?)
    ON CONFLICT(command_id) DO UPDATE SET outcome=excluded.outcome,updated_at=unixepoch()`);
  const grant = db.prepare(`INSERT INTO sandbox_grants(actor_id,owner_id,grant_id,granted_at) VALUES (?,?,?,?)
    ON CONFLICT(actor_id) DO UPDATE SET owner_id=excluded.owner_id,grant_id=excluded.grant_id,granted_at=excluded.granted_at`);
  const revoke = db.prepare("DELETE FROM sandbox_grants WHERE actor_id=? AND owner_id=?");
  const target = db.prepare(`SELECT a.actor_id FROM registration_results r JOIN sandbox_command_actors a
    ON a.group_id=r.group_id AND a.message_id=r.message_id JOIN messages m
    ON m.group_id=a.group_id AND m.whatsapp_message_id=a.message_id
    WHERE r.group_id=? AND r.message_id=? AND r.registered=1 AND m.from_me=0`);

  return async function run(id: string, write: (profile: Profile, text: string, managementSender?: string, editing?: boolean) => Promise<WriteResult>): Promise<Decision> {
    const row = db.prepare(`SELECT c.id, c.command, m.sender_id, m.content, m.from_me, m.quoted_message_id, m.sent_at_seconds,
      a.actor_id, p.phone, p.name, g.owner_id, g.granted_at, previous.outcome
      FROM commands c JOIN messages m ON m.group_id=c.group_id AND m.whatsapp_message_id=c.message_id
      LEFT JOIN sandbox_command_actors a ON a.group_id=c.group_id AND a.message_id=c.message_id
      LEFT JOIN sandbox_participants p ON p.group_id=c.group_id AND p.actor_id=a.actor_id
      LEFT JOIN sandbox_grants g ON g.actor_id=a.actor_id AND g.grant_id=a.grant_id
      LEFT JOIN sandbox_audit previous ON previous.command_id=c.id
      WHERE c.group_id=? AND c.message_id=? AND c.command IN ('dev_write','dev_access','dev_remove','dev_edit')`).get(group, id);
    if (!row || typeof row.content !== "string") throw new Error("Comando DEV ausente");
    const owner = ownerProfile();
    const ownerId = owner && ownerKey.get(group, owner.phone)?.actor_id;
    const isOwner = Boolean(ownerId && row.from_me && row.actor_id === ownerId);
    const allowed = isOwner || Boolean(ownerId && !row.from_me && row.actor_id !== ownerId && row.owner_id === ownerId &&
      Number(row.sent_at_seconds) >= Number(row.granted_at));
    const text = commandText(row.content);
    if (row.command === "dev_access") {
      const action = /^!agua\s+(acesso|autorizar|revogar)$/iu.exec(text)?.[1].toLowerCase();
      const deny = (message: string): Decision => {
        audit.run(row.id, row.actor_id, null, action ?? "access", "denied");
        return { status: "rejected", message };
      };
      if (!action) return deny("Use !agua acesso, !agua autorizar ou !agua revogar, sem informar telefones.");
      if (action === "acesso") {
        audit.run(row.id, row.actor_id, null, action, allowed ? "allowed" : "preview");
        return { status: "access", message: isOwner ? "Você administra o acesso neste grupo."
          : allowed ? "Você pode cadastrar e consultar categorias e indicações."
          : db.prepare("SELECT 1 FROM sandbox_audit WHERE target_id=? AND outcome='revoked'").get(row.actor_id)
            ? "Seus envios estão suspensos. Você pode consultar e fazer prévias. Fale com a organização."
            : "Envie !agua cadastro para liberar automaticamente a criação de categorias e indicações." };
      }
      if (!isOwner) return deny("Só a conta conectada pode alterar permissões.");
      if (row.outcome === "granted" || row.outcome === "revoked") return { status: "replayed", message: "Permissão já processada." };
      const actor = target.get(group, row.quoted_message_id)?.actor_id;
      if (!actor || actor === ownerId) return deny("Responda diretamente ao !agua cadastro de outro participante identificado pelo WhatsApp.");
      db.exec("BEGIN IMMEDIATE");
      try {
        // A panel change wins over a delayed message from the same second.
        const latestChange = db.prepare(`SELECT max(CASE WHEN a.command_id<0 THEN a.updated_at+1 ELSE m.sent_at_seconds END) AS sent
          FROM sandbox_audit a LEFT JOIN commands c ON c.id=a.command_id
          LEFT JOIN messages m ON m.group_id=c.group_id AND m.whatsapp_message_id=c.message_id
          WHERE a.actor_id=? AND a.target_id=? AND a.outcome IN ('granted','revoked')`).get(row.actor_id, actor);
        if (Number(latestChange?.sent) > Number(row.sent_at_seconds)) {
          const result = deny("Há uma alteração de acesso mais recente. Envie um novo comando.");
          db.exec("COMMIT");
          return result;
        }
        if (action === "autorizar") grant.run(actor, row.actor_id, row.id, row.sent_at_seconds);
        else revoke.run(actor, row.actor_id);
        audit.run(row.id, row.actor_id, actor, action, action === "autorizar" ? "granted" : "revoked");
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      return { status: "access", message: action === "autorizar" ? "Permissão liberada para novos envios." : "Acesso limitado a consultas e prévias." };
    }
    const operation = row.command === "dev_edit" ? "edit_nominee" : row.command === "dev_remove" ? "remove_nominee" : /^!agua\s+(?:cria|criar|crie)\b/iu.test(text) ? "create_category" : "create_nominee";
    const record = (outcome: string) => audit.run(row.id, row.actor_id, null, operation, outcome);
    if (!allowed || typeof row.phone !== "string" || typeof row.name !== "string") {
      if (operation === "create_nominee" && !row.from_me) {
        record("preview");
        return { status: "preview" };
      }
      record("denied");
      return { status: "rejected", message: "Escrita indisponível. Confira !agua acesso e !agua cadastro." };
    }
    record("started");
    try {
      const result = await write({ phone: row.phone, name: row.name }, text,
        row.command === "dev_remove" || row.command === "dev_edit" ? (row.from_me ? "self" : String(row.sender_id ?? "")) : undefined, row.command === "dev_edit");
      record(result.status);
      return result;
    } catch (error) {
      record("uncertain");
      throw error;
    }
  };
}
