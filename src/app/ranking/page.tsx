import Link from "next/link";
import { readDatabase, rankNominees } from "@/lib/db";
import { readVoteMap } from "@/lib/votes";
import { RankingList } from "@/components/RankingList";

export const instant = false;

export default async function RankingPage() {
  const db = await readDatabase();
  const votes = await readVoteMap();
  const votedIds = new Set(Object.values(votes));
  const categoriesById = new Map(db.categories.map((c) => [c.id, c]));
  const overall = rankNominees(db.nominees);
  const totalVotes = db.nominees.reduce((sum, n) => sum + n.votes, 0);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <header className="pop-in py-10">
        <p className="text-sm font-bold uppercase tracking-[0.25em] text-aqua">
          🏁 Classificação
        </p>
        <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight sm:text-6xl">
          Ranking geral
        </h1>
        <p className="mt-3 max-w-2xl text-lg text-cream/70">
          Todas as figurinhas de todas as categorias, ordenadas por votos.{" "}
          {totalVotes} votos no total.
        </p>
      </header>

      <RankingList
        nominees={overall}
        categoriesById={categoriesById}
        showCategory
        votedNomineeIds={votedIds}
      />

      <section className="mt-12">
        <h2 className="font-display text-3xl font-extrabold">
          Pódio por categoria <span className="text-gold">👑</span>
        </h2>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {db.categories.map((category) => {
            const top3 = rankNominees(
              db.nominees.filter((n) => n.categoryId === category.id),
            ).slice(0, 3);
            return (
              <article
                key={category.id}
                className="rounded-3xl border border-white/10 bg-card p-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-display text-xl font-extrabold">
                    {category.emoji} {category.name}
                  </h3>
                  <Link
                    href={`/categorias/${category.slug}`}
                    className="shrink-0 rounded-full bg-gold px-3 py-1 text-xs font-bold text-ink hover:bg-aqua"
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
    </div>
  );
}
