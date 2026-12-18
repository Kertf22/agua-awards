import Link from "next/link";
import { notFound } from "next/navigation";
import { readDatabase, rankNominees } from "@/lib/db";
import { readVoteMap } from "@/lib/votes";
import { NomineeCard } from "@/components/NomineeCard";
import { RankingList } from "@/components/RankingList";

export const instant = false;

export default async function CategoryPage({
  params,
}: PageProps<"/categorias/[slug]">) {
  const { slug } = await params;
  const db = await readDatabase();
  const category = db.categories.find((c) => c.slug === slug);
  if (!category) notFound();

  const votes = await readVoteMap();
  const myVoteId = votes[category.id] ?? null;

  const inCategory = db.nominees.filter((n) => n.categoryId === category.id);
  const ranked = rankNominees(inCategory);
  const totalVotes = inCategory.reduce((sum, n) => sum + n.votes, 0);
  const myVoteNominee = myVoteId
    ? inCategory.find((n) => n.id === myVoteId)
    : undefined;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <nav className="pt-6 text-sm text-cream/60">
        <Link href="/" className="hover:text-gold">
          ← Todas as categorias
        </Link>
      </nav>

      <header className="pop-in py-8">
        <p className="text-5xl" aria-hidden>
          {category.emoji}
        </p>
        <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
          {category.name}
        </h1>
        <p className="mt-3 max-w-2xl text-lg text-cream/70">
          {category.description}
        </p>
        <p className="mt-3 text-sm font-semibold text-cream/60">
          {inCategory.length} figurinhas · {totalVotes} votos
          {myVoteNominee
            ? ` · seu voto está em “${myVoteNominee.title}” (pode trocar)`
            : " · escolha a sua favorita"}
        </p>
      </header>

      {ranked.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/25 p-10 text-center">
          <p className="text-xl font-bold">Nenhuma figurinha nesta categoria ainda.</p>
          <Link
            href="/enviar"
            className="mt-4 inline-block rounded-full bg-gold px-6 py-3 font-bold text-ink hover:bg-aqua"
          >
            Enviar a primeira figurinha
          </Link>
        </div>
      ) : (
        <div className="grid gap-10 lg:grid-cols-[1fr_360px]">
          <section aria-label="Figurinhas em votação">
            <div className="grid gap-4 sm:grid-cols-2">
              {ranked.map((nominee, i) => (
                <NomineeCard
                  key={nominee.id}
                  nominee={nominee}
                  rank={i + 1}
                  voted={myVoteId === nominee.id}
                  hasVotedElsewhere={Boolean(myVoteId && myVoteId !== nominee.id)}
                  totalVotesInCategory={totalVotes}
                />
              ))}
            </div>
            <p className="mt-6 text-center">
              <Link
                href="/enviar"
                className="font-bold text-gold underline underline-offset-4 hover:text-aqua"
              >
                + Enviar uma figurinha pra esta categoria
              </Link>
            </p>
          </section>

          <aside aria-label={`Ranking de ${category.name}`} className="lg:sticky lg:top-24 lg:self-start">
            <h2 className="font-display text-2xl font-extrabold">
              Ranking ao vivo <span className="text-aqua">🏁</span>
            </h2>
            <p className="mb-3 mt-1 text-sm text-cream/60">
              Ordenado por votos, atualizado a cada voto.
            </p>
            <RankingList nominees={ranked} votedNomineeId={myVoteId} />
          </aside>
        </div>
      )}
    </div>
  );
}
