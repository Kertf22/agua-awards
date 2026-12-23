import { requireAdmin } from "@/lib/admin";
import { getPool } from "@/lib/db";
import { isDevPreviewDatabase } from "@/lib/dev-database";
import { participantSnapshot } from "@/lib/participant-snapshot";
import { AdminIcon } from "./AdminIcon";
import styles from "./admin.module.css";

async function readSnapshot() {
  await requireAdmin();
  if (!isDevPreviewDatabase()) return null;
  try {
    const { rows } = await getPool().query<{ people: unknown; synced_at: Date; stale: boolean }>(`
      SELECT people, synced_at, synced_at < now() - interval '5 minutes' AS stale
      FROM dev_participant_snapshot WHERE singleton AND current_database()='testing'`);
    const row = rows[0];
    if (!row) return null;
    return { people: participantSnapshot.parse(row.people), stale: row.stale, at: row.synced_at };
  } catch {
    console.error("Participantes DEV: lista indisponível.");
    return null;
  }
}

/** Read-only WhatsApp registrations on Vercel; only the Mac manages permissions. */
export async function PreviewParticipants() {
  const snapshot = await readSnapshot();
  return (
    <section aria-label="Participantes do Grupo teste">
      <div className={styles.toolbar}>
        <div className={styles.grow}><h2>Grupo teste</h2><small>WhatsApp {snapshot && `· ${snapshot.people.length} perfis`}</small></div>
        <a className={styles.secondary} href="/admin?secao=participantes"><AdminIcon name="refresh" />Atualizar</a>
      </div>
      {!snapshot ? <p role="status" className={styles.empty}>Lista indisponível. Confira a sincronização no Mac.</p> : (
        <>
          <ul className={`${styles.sheet} ${styles.list}`}>
            {snapshot.people.map(({ name, suffix, status }, index) => (
              <li key={`${suffix}-${index}`} className={styles.person}>
                <span aria-hidden className={styles.avatar}>{Array.from(name)[0]?.toUpperCase()}</span>
                <div className={styles.grow}><strong>{name}</strong><small>•••• {suffix}</small></div>
                <span className={styles.badge} data-active={status === "Titular" || status === "Envios liberados"}>{status}</span>
              </li>
            ))}
          </ul>
          <p className={styles.hint}>{snapshot.stale && <strong>Lista desatualizada. </strong>}Sincronização: {snapshot.at.toLocaleString("pt-BR", { timeZone: "America/Maceio" })} (Maceió).</p>
          <p className={styles.hint}>Para liberar envios, responda ao <code>!agua cadastro</code> da pessoa com <code>!agua autorizar</code> no WhatsApp.</p>
        </>
      )}
    </section>
  );
}
