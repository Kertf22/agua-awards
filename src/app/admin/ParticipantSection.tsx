import { loadWhatsAppPanel } from "@/lib/whatsapp-panel-server";
import { isDevPreviewDatabase } from "@/lib/dev-database";
import { PreviewParticipants } from "./PreviewParticipants";
import { Participants } from "./Participants";
import { AdminIcon } from "./AdminIcon";
import styles from "./admin.module.css";

const operation: Record<string, string> = {
  autorizar: "Liberar envios", revogar: "Revogar acesso", acesso: "Consultar acesso", access: "Permissão",
  create_category: "Criar categoria", create_nominee: "Enviar indicação", remove_nominee: "Remover indicação", edit_nominee: "Editar indicação",
};
const outcome: Record<string, string> = {
  granted: "Liberado", revoked: "Revogado", denied: "Negado", allowed: "Permitido", preview: "Prévia",
  created: "Cadastrado", removed: "Removido", edited: "Editado", rejected: "Recusado", started: "Iniciado", uncertain: "Não confirmado", replayed: "Já processado",
};
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Maceio", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export async function ParticipantSection() {
  if (isDevPreviewDatabase()) return <PreviewParticipants />;
  const panel = await loadWhatsAppPanel();
  if (!panel) return (
    <section className={styles.empty} role="status">
      <h2>WhatsApp indisponível</h2>
      <p>Confira se o bot validou o Grupo teste no modo DEV neste Mac. Atualize depois de iniciar o listener.</p>
    </section>
  );
  return (
    <>
      <Participants owner={panel.owner} participants={panel.participants} />
      <details className={`${styles.sheet} ${styles.history}`}>
        <summary><AdminIcon name="history" />Atividade recente <span className={styles.arrow}><AdminIcon name="arrow" /></span></summary>
        {panel.events.length === 0 ? <p className={styles.empty}>Nenhuma atividade registrada.</p> : (
          <>
            <p className={styles.hint}>Últimas 12 operações · horário de Maceió</p>
            <ul className={styles.list}>
              {panel.events.map(event => (
                <li key={event.id} className={styles.event}>
                  <time dateTime={new Date(event.at * 1000).toISOString()}>{clock.format(event.at * 1000)}</time>
                  <strong>{event.name}</strong>
                  <span>{operation[event.operation] ?? "Operação"}<small>{event.id < 0 ? "Administração" : "WhatsApp"}</small></span>
                  <span className={styles.badge}>{outcome[event.outcome] ?? "Não confirmado"}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </details>
    </>
  );
}
