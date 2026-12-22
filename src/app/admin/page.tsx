import Link from "next/link";
import { isDevDatabase } from "@/lib/dev-database";
import { isAdmin } from "@/lib/admin";
import { ensureDatabase, getPool, readDatabase } from "@/lib/db";
import { addCategory, createSeason, deleteCategory, deleteNominee, login, logout, updateCategory, updateNominee, updateSeasonResults } from "./actions";

export const instant = false;
const input = "w-full rounded-lg border border-ink/15 bg-white px-3 py-2 text-ink";
const button = "rounded-lg bg-water-dark px-4 py-2 font-semibold text-foam";
const card = "rounded-lg bg-card p-5";

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ erro?: string; painel?: string }> }) {
  if (!(await isAdmin())) {
    const params = await searchParams;
    return <main className="mx-auto max-w-md px-4 py-12"><h1 className="page-title mb-6">Admin</h1><form action={login} className={`${card} space-y-4`}>{params.painel === "whatsapp" && <input type="hidden" name="painel" value="whatsapp" />}<label className="block">Usuário<input className={input} name="username" autoComplete="username" required /></label><label className="block">Senha<input className={input} name="password" type="password" autoComplete="current-password" required /></label>{params.erro && <p role="alert">Usuário ou senha inválidos.</p>}<button className={button}>Entrar</button></form></main>;
  }
  await ensureDatabase();
  const [db, seasons] = await Promise.all([
    readDatabase(),
    getPool().query<{ id: string; name: string; active: boolean; categories: number; nominees: number; votes: number | null; results_at_local: string | null }>(`SELECT s.id, s.name, s.active, count(DISTINCT c.id)::int AS categories, count(n.id)::int AS nominees, CASE WHEN s.results_at <= now() THEN COALESCE(sum(n.votes), 0)::int END AS votes, to_char(s.results_at AT TIME ZONE 'America/Maceio', 'YYYY-MM-DD"T"HH24:MI') AS results_at_local FROM seasons s LEFT JOIN categories c ON c.season_id=s.id LEFT JOIN nominees n ON n.category_id=c.id GROUP BY s.id ORDER BY s.created_at DESC`),
  ]);
  const { erro } = await searchParams;
  return <main className="mx-auto max-w-5xl space-y-8 px-4 py-10">
    {erro && <p role="alert" className="text-coral-ink">{erro}</p>}
    <header className="flex items-center justify-between"><h1 className="page-title">Painel admin</h1><form action={logout}><button className={button}>Sair</button></form></header>
    {isDevDatabase() && (
      <Link href="/admin/whatsapp" className="flex items-center justify-between gap-4 border-l-4 border-water-dark bg-[#e4ebdf] p-5 text-water-dark hover:bg-[#dbe6d7]">
        <span><strong className="block text-xl">WhatsApp · Meu only</strong>Participantes, permissões e histórico de envios</span>
        <span aria-hidden className="text-2xl">→</span>
      </Link>
    )}
    <section className={`${card} space-y-4`}>
      <h2 className="text-2xl font-bold">Temporadas</h2>
      <p>Uma nova temporada começa vazia e arquiva a atual com suas categorias, indicações e votos.</p>
      <ul className="space-y-4">
        {seasons.rows.map(s => (
          <li key={s.id}>
            <strong>{s.name}</strong> {s.active ? "(ativa)" : "(arquivada)"} · {s.categories} categorias, {s.nominees} indicações
            {s.votes !== null && ` · ${s.votes} pontos`}
            <form action={updateSeasonResults} className="mt-2 flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={s.id} />
              <label>Divulgação (horário de Maceió)
                <input className={input} type="datetime-local" name="resultsAt" defaultValue={s.results_at_local ?? ""} required />
              </label>
              <button className={button}>Salvar horário</button>
            </form>
          </li>
        ))}
      </ul>
      <form action={createSeason} className="flex flex-wrap items-end gap-2">
        <label>Nome da nova temporada
          <input className={input} name="name" defaultValue={String(new Date().getFullYear())} required />
        </label>
        <label>Divulgação (horário de Maceió)
          <input className={input} type="datetime-local" name="resultsAt" required />
        </label>
        <button className={button}>Iniciar nova temporada</button>
      </form>
    </section>
    <section className={`${card} space-y-4`}><h2 className="text-2xl font-bold">Nova categoria</h2><form action={addCategory} className="grid gap-3 sm:grid-cols-2"><input className={input} name="name" placeholder="Nome" minLength={3} required /><input className={input} name="emoji" placeholder="Emoji" /><input className={input} name="description" placeholder="Descrição" /><label>Tipo de indicação<select className={input} name="nomineeType" required defaultValue=""><option value="" disabled>Escolha um tipo…</option><option value="text">Texto</option><option value="image">Imagem ou GIF</option></select></label><button className={button}>Criar categoria</button></form></section>
    <section className="space-y-4"><h2 className="text-2xl font-bold">Categorias da temporada ativa</h2>{db.categories.length === 0 && <p>Nenhuma categoria ainda.</p>}{db.categories.map(c => <article key={c.id} className={`${card} space-y-4`}><form action={updateCategory} className="grid gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={c.id}/><label>Nome<input className={input} name="name" defaultValue={c.name} minLength={3} required /></label><label>Emoji<input className={input} name="emoji" defaultValue={c.emoji}/></label><label className="sm:col-span-2">Descrição<input className={input} name="description" defaultValue={c.description}/></label><label>Tipo de indicação<select className={input} name="nomineeType" required defaultValue={c.nomineeType}><option value="text">Texto</option><option value="image">Imagem ou GIF</option></select></label><button className={button}>Salvar categoria</button></form><details><summary className="cursor-pointer text-red-700">Excluir categoria e todas as indicações</summary><form action={deleteCategory} className="mt-2"><input type="hidden" name="id" value={c.id}/><button className={button}>Confirmar exclusão</button></form></details><h3 className="font-bold">Indicações</h3>{db.nominees.filter(n => n.categoryId === c.id).map(n => <div key={n.id} className="pt-4"><form action={updateNominee} className="grid gap-2 sm:grid-cols-2"><input type="hidden" name="id" value={n.id}/><label>Indicação<input className={input} name="title" defaultValue={n.title} required minLength={2}/></label><label>Autor<input className={input} name="author" defaultValue={n.author}/></label>{db.resultsVisible && <p>{n.votes} pontos</p>}<button className={button}>Salvar indicação</button></form><details className="mt-2"><summary className="cursor-pointer text-red-700">Excluir indicação</summary><form action={deleteNominee}><input type="hidden" name="id" value={n.id}/><button className={button}>Confirmar exclusão</button></form></details></div>)}</article>)}</section>
  </main>;
}
