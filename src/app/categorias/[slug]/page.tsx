import Link from "next/link";
import { notFound } from "next/navigation";
import { Droplet } from "@/components/Droplet";
import { NomineeCard } from "@/components/NomineeCard";
import { RankingList } from "@/components/RankingList";
import { readDatabase, rankNominees } from "@/lib/db";
import { readVoteMap } from "@/lib/votes";

export const instant = false;

export default async function CategoryPage({
  params,
}: PageProps<"/categorias/[slug]">) {
  const { slug } = await params;
  const db = await readDatabase();
  const categoryIndex = db.categories.findIndex((c) => c.slug === slug);
  const category = db.categories[categoryIndex];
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
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-5 sm:px-6 sm:pt-6">
      {/* Cabeçalho — painel de água profunda */}
      <section className="reveal relative overflow-hidden rounded-[32px] bg-abyss text-foam">
        <div aria-hidden className="hero-water absolute inset-0" />
        <Droplet
          aria-hidden
          className="pointer-events-none absolute -right-8 -top-8 size-56 rotate-12 text-aqua/10 sm:size-72"
        />
        <div className="relative px-6 pb-10 pt-6 sm:px-10 sm:pb-12 sm:pt-7">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-foam/60 transition hover:text-aqua"
          >
            ← Todas as categorias
          </Link>

          <p className="mt-8 flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-aqua">
            <span aria-hidden>{category.emoji}</span> Categoria{" "}
            {String(categoryIndex + 1).padStart(2, "0")}
          </p>
          <h1 className="mt-3 max-w-2xl font-display text-3xl font-semibold leading-[1.06] tracking-[-0.02em] sm:text-5xl">
            {category.name}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-foam/75 sm:text-lg">
            {category.description}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-foam/15 pt-5">
            <p className="font-mono text-xs text-foam/70">
              <span className="font-display text-lg font-semibold text-foam">
                {inCategory.length}
              </span>{" "}
              figurinhas
            </p>
            <p className="font-mono text-xs text-foam/70">
              <span className="font-display text-lg font-semibold text-foam">
                {totalVotes}
              </span>{" "}
              votos
            </p>
            {myVoteNominee ? (
              <p className="flex flex-wrap items-center gap-2 text-sm text-foam/75">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-coral px-3 py-1 text-xs font-bold text-white">
                  <Droplet className="size-3.5 text-white" />
                  Seu voto
                </span>
                está em{" "}
                <strong className="font-semibold text-foam">
                  “{myVoteNominee.title}”
                </strong>{" "}
                — pode trocar.
              </p>
            ) : (
              <p className="flex items-center gap-1.5 text-sm text-foam/65">
                <Droplet className="size-3.5 text-aqua" />
                Escolha a sua favorita.
              </p>
            )}
          </div>
        </div>
      </section>

      {ranked.length === 0 ? (
        <div className="mt-12 rounded-[28px] border border-dashed border-water/40 bg-card/60 px-6 py-14 text-center">
          <Droplet className="mx-auto size-8 text-water" />
          <p className="mt-3 font-display text-xl font-semibold">
            Nenhuma figurinha nesta categoria ainda.
          </p>
          <Link
            href={`/enviar?categoria=${category.slug}`}
            className="mt-5 inline-block rounded-full bg-abyss px-6 py-3 text-sm font-semibold text-foam transition hover:bg-water-dark"
          >
            Enviar a primeira figurinha
          </Link>
        </div>
      ) : (
        <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_340px]">
          <section aria-label="Figurinhas em votação">
            <div className="grid gap-5 sm:grid-cols-2">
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
            <p className="mt-8 text-center">
              <Link
                href={`/enviar?categoria=${category.slug}`}
                className="inline-flex items-center gap-2 text-sm font-semibold text-water-dark underline decoration-water/50 decoration-2 underline-offset-4 transition hover:text-water"
              >
                <Droplet className="size-4 text-water" />
                Enviar uma figurinha pra esta categoria
              </Link>
            </p>
          </section>

          <aside
            aria-label={`Ranking de ${category.name}`}
            className="lg:sticky lg:top-24 lg:self-start"
          >
            <div className="rounded-[28px] border border-ink/10 bg-card p-5 sm:p-6">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold tracking-tight">
                <Droplet className="size-5 text-water" />
                Ranking ao vivo
              </h2>
              <p className="mb-4 mt-1 text-sm text-faded">
                Por votos, atualizado a cada voto.
              </p>
              <RankingList nominees={ranked} votedNomineeId={myVoteId} />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
