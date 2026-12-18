import Link from "next/link";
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
        <h1 className="font-display text-4xl font-semibold">Resultados em sigilo</h1>
        <p className="mt-4">{date ? `Divulgação em ${date} (horário de Maceió).` : "Divulgação ainda sem data definida."}</p>
      </div>
    );
  }
  const votes = await readVoteMap();
  const votedIds = new Set(Object.values(votes));
  const categoriesById = new Map(db.categories.map((c) => [c.id, c]));
  const overall = rankNominees(db.nominees);
  const totalVotes = db.nominees.reduce((sum, n) => sum + n.votes, 0);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-5 sm:px-6 sm:pt-6">
      <section className="relative overflow-hidden rounded-lg border border-abyss bg-abyss text-foam">
        <div aria-hidden className="hero-water absolute inset-0" />
        <Droplet
          aria-hidden
          className="pointer-events-none absolute -right-8 -top-8 size-56 rotate-12 text-aqua/10 sm:size-72"
        />
        <div className="relative px-6 py-10 sm:px-10 sm:py-12">
          <h1 className="font-display text-3xl font-semibold leading-[1.06] tracking-[-0.02em] sm:text-5xl">
            Ranking geral
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-foam/75 sm:text-lg">
            <span className="font-mono text-sm text-aqua">
              {totalVotes} {totalVotes === 1 ? "voto" : "votos"}
            </span>
          </p>
        </div>
      </section>

      <div className="mt-8 rounded-lg border border-ink/15 bg-card p-5 sm:p-7">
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
            ).slice(0, 3);
            return (
              <article
                key={category.id}
                className="rounded-lg border border-ink/15 bg-card p-5 sm:p-6"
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
                    className="shrink-0 rounded-full bg-abyss px-4 py-1.5 text-xs font-semibold text-foam transition hover:bg-water-dark"
                  >
                    Votar →
                  </Link>
                </div>
                <div className="mt-4">
                  <RankingList nominees={top3} />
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
