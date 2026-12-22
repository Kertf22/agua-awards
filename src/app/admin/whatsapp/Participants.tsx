"use client";

import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { readWhatsAppPanel } from "@/lib/whatsapp-panel";
import { updateWhatsAppAccess } from "./actions";

type People = Pick<NonNullable<ReturnType<typeof readWhatsAppPanel>>, "owner" | "participants">;
type Person = People["participants"][number];

function PermissionControl({ person, owner }: { person: Person; owner: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const grant = !person.allowed;
  const label = grant ? "Liberar envios" : "Revogar acesso";
  const [feedback, submit, pending] = useActionState(async (previous: string, form: FormData) => {
    const result = await updateWhatsAppAccess(previous, form);
    dialog.current?.close();
    if (result === "saved") return grant ? "Envios liberados." : "Envios revogados.";
    if (result === "stale") return "O acesso já mudou. Confira o estado atual.";
    if (result === "invalid") return "Confira o cadastro e a conta conectada.";
    return "Não foi possível salvar. Verifique o listener e tente novamente.";
  }, "");
  return (
    <div className="text-right">
      <button type="button" onClick={() => dialog.current?.showModal()} aria-label={`${label} para ${person.name}`}
        className={`min-h-11 px-4 py-2 text-sm font-bold ${grant ? "bg-water-dark text-white hover:bg-[#174531]" : "border border-coral-ink text-coral-ink hover:bg-[#fff0e7]"}`}>
        {label}
      </button>
      <p role="status" className="max-w-52 text-xs text-faded not-empty:mt-1">{feedback}</p>
      <dialog ref={dialog} aria-label={label} onCancel={event => { if (pending) event.preventDefault(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md border-t-4 border-water-dark bg-card p-6 text-left text-ink shadow-xl backdrop:bg-ink/50">
        <h3 className="text-2xl font-bold">{label}?</h3>
        <p className="mt-3 break-words"><strong>{person.name}</strong> · final {person.suffix}</p>
        <p className="mt-2 text-sm leading-relaxed text-faded">{grant
          ? "A pessoa poderá criar categorias e enviar indicações pelo Meu only em DEV. Não terá acesso à administração."
          : "A pessoa voltará a fazer apenas consultas e prévias pelo bot. O que já foi cadastrado e as sessões do site serão mantidos."}</p>
        <form action={submit} className="mt-6 flex flex-wrap justify-end gap-2">
          <input type="hidden" name="owner" value={owner} />
          <input type="hidden" name="actor" value={person.id} />
          <input type="hidden" name="revision" value={person.revision} />
          <input type="hidden" name="action" value={grant ? "grant" : "revoke"} />
          <button type="button" disabled={pending} className="min-h-11 px-3 font-semibold" onClick={() => dialog.current?.close()}>Cancelar</button>
          <button type="submit" disabled={pending} className={`min-h-11 px-4 font-bold text-white disabled:opacity-60 ${grant ? "bg-water-dark" : "bg-coral-ink"}`}>
            {pending ? "Salvando…" : label}
          </button>
        </form>
      </dialog>
    </div>
  );
}

export function Participants({ owner, participants }: People) {
  const [search, setSearch] = useState("");
  const router = useRouter();
  const query = search.trim().toLocaleLowerCase("pt-BR");
  const visible = participants.filter(p => p.name.toLocaleLowerCase("pt-BR").includes(query) || p.suffix.includes(query));
  return (
    <section aria-labelledby="participants" className="bg-card px-4 py-5 sm:px-7">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <h2 id="participants" className="text-xl font-bold">Participantes <span className="ml-1 text-faded">{participants.length}</span></h2>
        <div className="flex w-full gap-2 sm:w-auto">
          <input type="search" aria-label="Buscar participante" value={search} onChange={event => setSearch(event.target.value)}
            placeholder="Nome ou final do número" className="min-w-0 flex-1 bg-white px-3 py-2 text-sm sm:w-56" />
          <button type="button" onClick={() => router.refresh()} className="min-h-11 px-2 text-sm font-bold text-water-dark hover:bg-foam">Atualizar</button>
        </div>
      </header>
      <ul className="divide-y divide-ink/10 border-y border-ink/10">
        {visible.map(person => {
          const titular = person.id === owner;
          const allowed = person.allowed;
          const editable = !titular && (person.registered || allowed);
          return (
            <li key={person.id} className="grid grid-cols-[1fr_auto] items-center gap-3 py-4 sm:grid-cols-[1fr_10rem_10rem]">
              <div className="flex min-w-0 items-center gap-3">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-[#e0eadc] font-bold text-water-dark">{Array.from(person.name)[0]?.toUpperCase()}</span>
                <div className="min-w-0"><strong className="block break-words">{person.name}</strong><span className="text-sm tabular-nums text-faded">•••• {person.suffix}</span></div>
              </div>
              <span className={`text-right text-sm font-semibold sm:text-left ${titular || allowed ? "text-water-dark" : "text-faded"}`}>
                {titular ? "Titular" : allowed ? "Envios liberados" : person.registered ? "Só prévias" : "Sem cadastro"}
              </span>
              <div className="col-span-2 text-right sm:col-auto">
                {editable ? <PermissionControl person={person} owner={owner} /> :
                  <span className="text-xs text-faded">{titular ? "Conta conectada" : "Aguardando !agua cadastro"}</span>}
              </div>
            </li>
          );
        })}
      </ul>
      {!visible.length && <p role="status" className="py-4 text-faded">Nenhum participante encontrado.</p>}
      <p className="mt-4 text-sm leading-relaxed text-faded">Para aparecer aqui, a pessoa deve enviar <code className="font-semibold text-water-dark">!agua cadastro</code> no Meu only. O acesso vale para novos pedidos.</p>
    </section>
  );
}
