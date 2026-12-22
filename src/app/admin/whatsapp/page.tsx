import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isAdmin } from "@/lib/admin";
import { isDevDatabase } from "@/lib/dev-database";
import { loadWhatsAppPanel } from "@/lib/whatsapp-panel-server";
import { Participants } from "./Participants";

export const instant = false;

const operation: Record<string, string> = {
  autorizar: "Liberar envios", revogar: "Revogar acesso", acesso: "Consultar acesso", access: "Permissão",
  create_category: "Criar categoria", create_nominee: "Enviar indicação",
};
const outcome: Record<string, string> = {
  granted: "Liberado", revoked: "Revogado", denied: "Negado", allowed: "Permitido", preview: "Prévia",
  created: "Cadastrado", rejected: "Recusado", started: "Iniciado", uncertain: "Não confirmado", replayed: "Já processado",
};
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Maceio", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default async function WhatsAppAdminPage() {
  if (!isDevDatabase()) notFound();
  if (!(await isAdmin())) redirect("/admin?painel=whatsapp");
  const panel = await loadWhatsAppPanel();
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 pb-16 pt-6 sm:pt-10">
      <Link href="/admin" className="inline-block py-2 text-sm font-bold text-water-dark hover:underline">← Painel admin</Link>
      <header className="border-l-4 border-coral bg-[#f3ecd7] px-5 py-6 sm:px-7">
        <p className="font-mono text-xs font-semibold uppercase text-coral-ink">WhatsApp · Meu only · DEV</p>
        <h1 className="page-title mt-2">Permissões do bot</h1>
        <p className="mt-2 leading-relaxed text-faded">Todos podem consultar e simular. Você decide quem pode criar categorias e enviar indicações.</p>
      </header>
      {!panel ? (
        <section role="status" className="space-y-3 bg-card p-6">
          <h2 className="text-xl font-bold">Painel local indisponível</h2>
          <p>Confira se o bot validou o Meu only no modo DEV neste Mac e se o site está rodando com Node.js 22.13 ou superior.</p>
          <a href="/admin/whatsapp" className="inline-block py-2 font-bold text-water-dark underline">Tentar novamente</a>
        </section>
      ) : (
        <>
          <Participants owner={panel.owner} participants={panel.participants} />
          <section className="bg-card px-4 py-5 sm:px-7" aria-labelledby="history">
            <h2 id="history" className="text-xl font-bold">Atividade recente</h2>
            <p className="mb-4 text-sm text-faded">Últimas 12 operações · horário de Maceió</p>
            {!panel.events.length && <p className="border-t border-ink/10 pt-4 text-sm text-faded">Ainda não há atividades registradas.</p>}
            <ul className="divide-y divide-ink/10">
              {panel.events.map(event => (
                <li key={event.id} className="grid grid-cols-[1fr_auto] items-center gap-2 py-3 text-sm sm:grid-cols-[8rem_1fr_11rem_8rem]">
                  <time className="tabular-nums text-faded" dateTime={new Date(event.at * 1000).toISOString()}>{clock.format(event.at * 1000)}</time>
                  <strong className="break-words text-right sm:text-left">{event.name}</strong>
                  <span>{operation[event.operation] ?? "Operação"}<small className="block text-faded">{event.id < 0 ? "Painel admin" : "WhatsApp"}</small></span>
                  <span className="text-right font-semibold">{outcome[event.outcome] ?? "Não confirmado"}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
