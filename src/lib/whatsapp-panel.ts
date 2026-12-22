/** Subset of node:sqlite shared by the Next.js server and the WhatsApp listener. */
export interface PanelDatabase {
  exec(sql: string): void;
  prepare(sql: string): {
    get(...args: (string | number | null)[]): Record<string, unknown> | undefined;
    all(...args: (string | number | null)[]): Record<string, unknown>[];
    run(...args: (string | number | null)[]): unknown;
  };
}

export type AccessChange = {
  owner: string;
  actor: string;
  revision: number;
  action: "grant" | "revoke";
};

/** The listener pins the owner only after validating the test group's JID and subject. */
export function setPanelOwner(db: PanelDatabase, group: string, ownerPhone: string | null) {
  db.exec(`CREATE TABLE IF NOT EXISTS sandbox_panel (
    slot INTEGER PRIMARY KEY CHECK(slot=1), owner_id TEXT
  ) STRICT`);
  db.prepare(`INSERT OR REPLACE INTO sandbox_panel(slot,owner_id)
    VALUES(1,(SELECT actor_id FROM sandbox_participants WHERE group_id=? AND phone=?))`).run(group, ownerPhone);
}

function currentOwner(db: PanelDatabase) {
  const owner = db.prepare(`SELECT actor_id,group_id FROM sandbox_panel s
    JOIN sandbox_participants p ON p.actor_id=s.owner_id WHERE s.slot=1`).get();
  if (typeof owner?.actor_id !== "string" || typeof owner.group_id !== "string") return null;
  return { id: owner.actor_id, group: owner.group_id };
}

const participantsSql = `SELECT p.actor_id,p.name,substr(p.phone,-4) AS suffix,g.grant_id,
    (SELECT count(*) FROM sandbox_audit h WHERE h.target_id=p.actor_id AND h.outcome IN ('granted','revoked')) AS revision,
    EXISTS(SELECT 1 FROM sandbox_command_actors a JOIN registration_results r
      ON a.group_id=r.group_id AND a.message_id=r.message_id
      WHERE a.actor_id=p.actor_id AND a.group_id=p.group_id AND r.registered=1) AS registered
  FROM sandbox_participants p LEFT JOIN sandbox_grants g ON g.actor_id=p.actor_id AND g.owner_id=?
  WHERE p.group_id=?`;

/** No message bodies, phone numbers or WhatsApp identifiers are passed to the UI. */
export function readWhatsAppPanel(db: PanelDatabase) {
  const owner = currentOwner(db);
  if (!owner) return null;
  const people = db.prepare(`${participantsSql} ORDER BY p.actor_id=? DESC,p.name COLLATE NOCASE`).all(owner.id, owner.group, owner.id);
  const events = db.prepare(`SELECT a.command_id,a.updated_at,a.operation,a.outcome,p.name AS name
    FROM sandbox_audit a JOIN sandbox_participants p ON p.actor_id=coalesce(a.target_id,a.actor_id)
    WHERE p.group_id=? ORDER BY a.updated_at DESC,a.rowid DESC LIMIT 12`).all(owner.group);
  return {
    owner: owner.id,
    participants: people.map(person => ({
      id: String(person.actor_id), name: String(person.name), suffix: String(person.suffix),
      registered: Boolean(person.registered), allowed: person.grant_id != null, revision: Number(person.revision),
    })),
    events: events.map(event => ({
      id: Number(event.command_id), at: Number(event.updated_at), name: String(event.name),
      operation: String(event.operation), outcome: String(event.outcome),
    })),
  };
}

/** Web events use negative IDs so they cannot collide with positive queue command IDs. */
export function changePanelAccess(db: PanelDatabase, change: AccessChange) {
  let committed = false;
  db.exec("BEGIN IMMEDIATE");
  try {
    const owner = currentOwner(db);
    if (!owner || owner.id !== change.owner || owner.id === change.actor) return "invalid";
    const person = db.prepare(`${participantsSql} AND p.actor_id=?`).get(owner.id, owner.group, change.actor);
    if (!person || (change.action === "grant" && !person.registered)) return "invalid";
    if (person.revision !== change.revision || (change.action === "grant") !== (person.grant_id === null)) return "stale";
    const granting = change.action === "grant";
    const event = db.prepare(`INSERT INTO sandbox_audit(command_id,actor_id,target_id,operation,outcome)
      SELECT min(0,coalesce(min(command_id),0))-1,?,?,?,? FROM sandbox_audit RETURNING command_id,updated_at`)
      .get(owner.id, change.actor, granting ? "autorizar" : "revogar", granting ? "granted" : "revoked");
    if (!event) throw new Error("Falha ao auditar acesso do WhatsApp");
    if (granting) {
      db.prepare(`INSERT OR REPLACE INTO sandbox_grants(actor_id,owner_id,grant_id,granted_at) VALUES (?,?,?,?)`)
        .run(change.actor, owner.id, Number(event.command_id), Number(event.updated_at));
    } else {
      db.prepare("DELETE FROM sandbox_grants WHERE actor_id=? AND owner_id=?").run(change.actor, owner.id);
    }
    db.exec("COMMIT");
    committed = true;
    return "saved";
  } finally {
    if (!committed) db.exec("ROLLBACK");
  }
}
