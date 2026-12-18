import Link from "next/link";
import { readDatabase, rankNominees } from "@/lib/db";
import { readVoteMap } from "@/lib/votes";

export const instant = false;

export default async function HomePage() {
  const db = await readDatabase();
  const votes = await readVoteMap();

  const totalNominees = db.nominees.length;
  const totalVotes = db.nominees.reduce((sum, n) => sum + n.votes, 0);
  const overallLeader = rankNominees(db.nominees)[0];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      {/* Hero */}
      <section className="pop-in py-10 sm:py-14">
        <p className="text-sm font-bold uppercase tracking-[0.25em] text-aqua">
          💧 A premiação das figurinhas do grupo
        </p>
        <h1 className="mt-3 max-w-3xl font-display text-5xl font-extrabold leading-[0.95] tracking-tight sm:text-7xl">
          Água Awards<span className="text-gold">.</span>
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-cream/75">
          Diversas categorias, figurinhas e GIFs disputando quem é a melhor.
          Votos decidem — e o ranking muda a cada clique.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="#categorias"
            className="rounded-full bg-gold px-6 py-3 font-bold text-ink transition hover:bg-aqua"
          >
            Votar agora 🏆
          </Link>
          <Link
            href="/ranking"
            className="rounded-full border border-white/25 px-6 py-3 font-bold text-cream transition hover:bg-white/10"
          >
            Ver ranking geral
          </Link>
        </div>

        <dl className="mt-10 grid max-w-2xl grid-cols-3 gap-3">
          {[
            { label: "categorias", value: db.categories.length },
            { label: "figurinhas", value: totalNominees },
            { label: "votos", value: totalVotes },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-white/10 bg-surface px-4 py-3"
            >
              <dd className="font-display text-3xl font-extrabold text-gold">
                {stat.value}
              </dd>
              <dt className="text-sm text-cream/60">{stat.label}</dt>
            </div>
          ))}
        </dl>

        {overallLeader ? (
          <p className="mt-5 text-sm text-cream/70">
            👑 Liderando no geral:{" "}
            <strong className="text-cream">{overallLeader.title}</strong> com{" "}
            {overallLeader.votes} votos.
          </p>
        ) : null}
      </section>

      {/* Categorias */}
      <section id="categorias" className="scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-3xl font-extrabold sm:text-4xl">
            Categorias <span className="text-aqua">em votação</span>
          </h2>
          <p className="text-sm text-cream/60">
            1 voto por categoria — pode trocar quando quiser.
          </p>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {db.categories.map((category, i) => {
            const inCategory = db.nominees.filter(
              (n) => n.categoryId === category.id,
            );
            const ranked = rankNominees(inCategory);
            const leader = ranked[0];
            const categoryVotes = inCategory.reduce((s, n) => s + n.votes, 0);
            const myVoteId = votes[category.id];

            return (
              <Link
                key={category.id}
                href={`/categorias/${category.slug}`}
                className="pop-in group rounded-3xl border border-white/10 bg-card p-5 transition hover:border-gold/60 hover:bg-surface"
                style={{ animationDelay: `${i * 70}ms` }}
              >
                <div className="flex items-start gap-4">
                  <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-deep text-3xl">
                    {category.emoji}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-2xl font-extrabold leading-tight group-hover:text-gold">
                      {category.name}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-sm text-cream/65">
                      {category.description}
                    </p>
                  </div>
                  <span aria-hidden className="text-2xl text-gold">
                    →
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className="rounded-full bg-white/10 px-2.5 py-1">
                    {inCategory.length} figurinhas
                  </span>
                  <span className="rounded-full bg-white/10 px-2.5 py-1">
                    🗳️ {categoryVotes} votos
                  </span>
                  {myVoteId ? (
                    <span className="rounded-full bg-aqua px-2.5 py-1 text-ink">
                      ✓ você já votou
                    </span>
                  ) : (
                    <span className="rounded-full bg-gold px-2.5 py-1 text-ink">
                      votar agora
                    </span>
                  )}
                </div>

                {leader ? (
                  <div className="mt-4 flex items-center gap-3 rounded-2xl bg-deep p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={leader.imageUrl}
                      alt=""
                      className="size-12 rounded-xl object-cover"
                      loading="lazy"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-cream">
                        🥇 {leader.title}
                      </p>
                      <p className="text-xs text-cream/60">
                        liderando com {leader.votes} votos · por{" "}
                        {leader.author}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 rounded-2xl bg-deep p-3 text-sm text-cream/60">
                    Ainda sem figurinhas. Envie a primeira!
                  </p>
                )}
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
