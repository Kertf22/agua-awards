import Link from "next/link";
import { Droplet } from "@/components/Droplet";
import { readDatabase, rankNominees } from "@/lib/db";
import { readVoteMap } from "@/lib/votes";

export const instant = false;

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export default async function HomePage() {
  const db = await readDatabase();
  const votes = await readVoteMap();

  const totalNominees = db.nominees.length;
  const totalVotes = db.nominees.reduce((sum, n) => sum + n.votes, 0);


  const stats = [
    { label: "Categorias", value: db.categories.length },
    { label: "Indicações", value: totalNominees },
    { label: "Votos", value: totalVotes },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-5 sm:px-6 sm:pt-6">
      {/* Herói — painel de água profunda */}
      <section className="relative overflow-hidden rounded-lg border border-abyss bg-abyss text-foam">
        <div aria-hidden className="hero-water absolute inset-0" />

        <div className="relative grid gap-4 px-7 py-10 sm:px-14 sm:py-14 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
          <div>
            <p className="flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-aqua">
              <Droplet className="size-3.5" />
              Votação aberta · Temporada 01
            </p>
            <h1 className="mt-5 max-w-xl font-display text-[48px] font-semibold leading-[0.98] tracking-[-0.04em] sm:text-7xl">
              Água Awards<span className="text-aqua/60">.</span>
            </h1>

            <dl className="mt-10 flex max-w-md divide-x divide-foam/15 border-t border-foam/15 pt-5">
              {stats.map((stat) => (
                <div key={stat.label} className="flex-1 px-4 first:pl-0 last:pr-0">
                  <dd className="font-display text-2xl font-semibold tabular-nums sm:text-3xl">
                    {stat.value}
                  </dd>
                  <dt className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-aqua/75">
                    {stat.label}
                  </dt>
                </div>
              ))}
            </dl>
          </div>

          {/* Categorias em órbita ao redor da gota */}
          <div className="orbit-scene relative mx-auto flex items-center justify-center">
            <div aria-hidden className="orbit-path" />
            <Droplet className="relative size-28 text-aqua sm:size-36" />
            {db.categories.map((category, index) => {
              const leader = rankNominees(db.nominees.filter((n) => n.categoryId === category.id))[0];
              return (
                <div
                  key={category.id}
                  className="orbit-position"
                  style={{ animationDelay: `${-index * 30 / db.categories.length}s` }}
                >
                  <Link href={`/categorias/${category.slug}`} className="orbit-card">
                    <span aria-hidden className="text-lg">{category.emoji || "✦"}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-[10px] font-semibold uppercase tracking-wide text-foam/70">{category.name}</span>
                      <span className="block truncate text-xs font-semibold text-foam">{leader ? leader.title : "Ainda sem indicações"}</span>
                    </span>
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Categorias */}
      <section id="categorias" className="scroll-mt-24 pt-16">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            Categorias
          </h2>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-faded">
              <Droplet className="size-3.5 text-water" />1 voto por categoria
            </p>
            <Link
              href="/categorias/nova"
              className="inline-flex items-center gap-1 rounded-full border border-ink/20 px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:border-water hover:text-water-dark"
            >
              + Nova categoria
            </Link>
          </div>
        </div>

        <div className="mt-7 grid gap-4 md:grid-cols-2">
          {db.categories.map((category, i) => {
            const inCategory = db.nominees.filter(
              (n) => n.categoryId === category.id,
            );
            const leader = rankNominees(inCategory)[0];
            const categoryVotes = inCategory.reduce((s, n) => s + n.votes, 0);
            const voted = Boolean(votes[category.id]);

            return (
              <Link
                key={category.id}
                href={`/categorias/${category.slug}`}
                className="group relative flex flex-col rounded-lg border border-ink/15 bg-card p-6 transition-colors hover:border-ink/30 hover:text-water-dark"
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 font-mono text-xs font-medium tracking-[0.18em] text-faded">
                    <Droplet className="size-4 text-water" />
                    {pad(i + 1)}
                  </span>
                  <span
                    aria-hidden
                    className="grid size-10 place-items-center text-2xl"
                  >
                    {category.emoji}
                  </span>
                </div>

                <h3 className="mt-4 font-display text-xl font-semibold leading-snug tracking-tight sm:text-2xl">
                  {category.name}
                </h3>


                <div className="mt-5">
                  {leader ? (
                    <div className="flex items-center gap-3">
                      {leader.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={leader.imageUrl}
                          alt=""
                          className="size-12 shrink-0 rounded-lg border border-ink/10 object-cover"
                          loading="lazy"
                        />
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {leader.title}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-faded">
                          {leader.votes} votos · por {leader.author}
                        </p>
                      </div>
                      <Droplet className="size-4 shrink-0 text-water/60" />
                    </div>
                  ) : (
                    <p className="py-2 text-center text-sm text-faded">
                      Ainda sem indicações — envie a primeira.
                    </p>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 text-xs">
                  <span className="font-mono text-faded">
                    {inCategory.length} indicações · {categoryVotes} votos
                  </span>
                  {voted ? (
                    <span className="flex items-center gap-1.5 font-semibold text-coral-ink">
                      <Droplet className="size-3.5 text-coral" />
                      Seu voto registrado
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 font-semibold text-water-dark">
                      Votar
                      <span
                        aria-hidden
                        className="transition-transform group-hover:translate-x-1"
                      >
                        →
                      </span>
                    </span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>

        {db.categories.length === 0 ? (
          <div className="mt-6 rounded-lg border border-ink/15 bg-card/60 px-6 py-12 text-center">
            <Droplet className="mx-auto size-8 text-water" />
            <p className="mt-3 font-display text-lg font-semibold">
              Nenhuma categoria por aqui ainda.
            </p>
            <Link
              href="/categorias/nova"
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-abyss px-6 py-3 text-sm font-semibold text-foam transition hover:bg-water-dark"
            >
              <Droplet className="size-4 text-aqua" />
              Criar primeira categoria
            </Link>
          </div>
        ) : null}
      </section>
    </div>
  );
}
