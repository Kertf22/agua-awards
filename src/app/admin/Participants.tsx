"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { readWhatsAppPanel } from "@/lib/whatsapp-panel";
import { updateWhatsAppAccess } from "./participant-actions";
import { AdminDialog } from "./AdminDialog";
import { AdminIcon } from "./AdminIcon";
import styles from "./admin.module.css";

type People = Pick<NonNullable<ReturnType<typeof readWhatsAppPanel>>, "owner" | "participants">;
type Person = People["participants"][number];

function PermissionControl({ person, owner }: { person: Person; owner: string }) {
  const grant = !person.allowed;
  const label = grant ? "Liberar envios" : "Revogar acesso";
  return (
    <AdminDialog variant={grant ? "grant" : "revoke"} title={`${label}?`} label={`${label} para ${person.name}`}
      confirm={label} success={grant ? "Envios liberados." : "Acesso revogado."} action={updateWhatsAppAccess}>
      <input type="hidden" name="owner" value={owner} />
      <input type="hidden" name="actor" value={person.id} />
      <input type="hidden" name="revision" value={person.revision} />
      <input type="hidden" name="action" value={grant ? "grant" : "revoke"} />
      <p><strong>{person.name}</strong> · final {person.suffix}</p>
      <p>{grant ? "Poderá criar categorias e enviar indicações pelo Grupo teste em DEV, sem acesso à administração."
        : "Voltará a fazer apenas consultas e prévias pelo bot. Os cadastros e as sessões do site serão mantidos."}</p>
    </AdminDialog>
  );
}

export function Participants({ owner, participants }: People) {
  const [search, setSearch] = useState("");
  const router = useRouter();
  const query = search.trim().toLocaleLowerCase("pt-BR");
  const visible = participants.filter(p => p.name.toLocaleLowerCase("pt-BR").includes(query) || p.suffix.includes(query));
  return (
    <section aria-label="Participantes do Grupo teste">
      <div className={styles.toolbar}>
        <div className={styles.grow}><h2>Grupo teste</h2><small>WhatsApp · {participants.length} {participants.length === 1 ? "participante" : "participantes"}</small></div>
        <button className={styles.secondary} type="button" onClick={() => router.refresh()}><AdminIcon name="refresh" />Atualizar</button>
      </div>
      <div className={styles.sheet}>
        <div className={styles.search}>
          <AdminIcon name="search" />
          <input type="search" aria-label="Buscar participante" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nome ou final do número" />
        </div>
        <ul className={styles.list}>
          {visible.map(person => {
            const titular = person.id === owner;
            return (
              <li key={person.id} className={styles.person}>
                <span aria-hidden className={styles.avatar}>{Array.from(person.name)[0]?.toUpperCase()}</span>
                <div className={styles.grow}>
                  <strong>{person.name}</strong>
                  <small>•••• {person.suffix} · {titular ? "Titular" : person.allowed ? "Envios liberados" : person.registered ? "Só prévias" : "Sem cadastro"}</small>
                </div>
                {titular ? <span className={styles.badge} data-active="true">Conta conectada</span> :
                  person.registered || person.allowed ? <PermissionControl person={person} owner={owner} /> : <small>Aguardando cadastro</small>}
              </li>
            );
          })}
        </ul>
        {!visible.length && <p role="status" className={styles.empty}>Nenhum participante encontrado.</p>}
      </div>
      <p className={styles.hint}>Para liberar envios, peça à pessoa que envie <code>!agua cadastro</code> no Grupo teste.</p>
    </section>
  );
}
