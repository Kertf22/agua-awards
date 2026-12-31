import Link from "next/link";
import { RefreshAtClose } from "@/components/RefreshAtClose";
import { Droplet } from "@/components/Droplet";
import { RankingList } from "@/components/RankingList";
import { readDatabase, rankNominees } from "@/lib/db";
import { readVoteMap } from "@/lib/votes";

export const instant = false;

export default async function RankingPage() {
  const db = await readDatabase();
  if (!db.resultsVisible) {
    const date = db.resultsAt?.toLocaleString("pt-BR", {
      timeZone: "America/Maceio",
      dateStyle: "short",
      timeStyle: "short",
    });
    return (
      <div className="mx-auto max-w-6xl px-4 py-12">
        <section className="page-heading">
          {db.resultsAt && <RefreshAtClose deadline={db.resultsAt.getTime()} />}
          <h1 className="page-title">Resultados em sigilo</h1>
        <p className="mt-4">{date ? `Divulgação em ${date} (horário de Maceió).` : "Divulgação ainda sem data definida."}</p>
        </section>
      </div>
    );
  }
  const votes = await readVoteMap();
  const votedIds = new Set(Object.keys(votes));
  const categoriesById = new Map(db.categories.map((c) => [c.id, c]));
  const overall = rankNominees(db.nominees);
  const totalVotes = db.nominees.reduce((sum, n) => sum + n.votes, 0);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-5 sm:px-6 sm:pt-6">
      <section className="page-heading">
        <div>
          <h1 className="page-title">
            Resultados da temporada
          </h1>
          <Link href="/wrapped" className="mt-4 inline-block font-bold text-water-dark underline">▶ Assistir ao Wrapped</Link>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink sm:text-lg">
            <span className="font-mono text-sm text-ink">
              {totalVotes} {totalVotes === 1 ? "ponto" : "pontos"}
            </span>
          </p>
          <p className="text-sm text-faded">Em caso de empate, vence quem recebeu mais ouros e depois mais pratas. Se o empate persistir, a posição é compartilhada.</p>
        </div>
      </section>

      <div className="mt-8 rounded-lg bg-card p-5 sm:p-7">
        <RankingList
          nominees={overall}
          categoriesById={categoriesById}
          showCategory
          votedNomineeIds={votedIds}
          emptyAction={
            db.categories.length === 0
              ? { href: "/categorias/nova", label: "Crie a primeira categoria" }
              : undefined
          }
        />
      </div>

      {db.categories.length > 0 ? (
      <section className="mt-14">
        <h2 className="flex items-center gap-2.5 font-display text-2xl font-semibold tracking-tight sm:text-3xl">
          <Droplet className="size-7 text-water" />
          Pódio por categoria
        </h2>
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          {db.categories.map((category) => {
            const top3 = rankNominees(
              db.nominees.filter((n) => n.categoryId === category.id),
            ).filter(n => n.position <= 3 && n.votes > 0);
            return (
              <article
                key={category.id}
                className="rounded-lg bg-card p-5 sm:p-6"
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight">
                    <span
                      aria-hidden
                      className="grid size-9 place-items-center rounded-2xl bg-foam text-lg"
                    >
                      {category.emoji}
                    </span>
                    {category.name}
                  </h3>
                  <Link
                    href={`/categorias/${category.slug}`}
                    className="shrink-0 rounded-full bg-water-dark px-4 py-1.5 text-xs font-semibold text-ink transition hover:bg-water-dark"
                  >
                    Ver categoria →
                  </Link>
                </div>
                <div className="mt-4">
                  {top3.length ? <RankingList nominees={top3} /> : <p className="text-sm text-faded">Nenhuma indicação pontuou.</p>}
                </div>
              </article>
            );
          })}
        </div>
      </section>
      ) : null}
    </div>
  );
}
