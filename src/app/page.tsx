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
  const overallLeader = rankNominees(db.nominees)[0];

  const stats = [
    { label: "Categorias", value: db.categories.length },
    { label: "Indicações", value: totalNominees },
    { label: "Votos", value: totalVotes },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-5 sm:px-6 sm:pt-6">
      {/* Herói — painel de água profunda */}
      <section className="reveal relative overflow-hidden rounded-[32px] bg-abyss text-foam">
        <div aria-hidden className="hero-water absolute inset-0" />

        {/* ondas na base do painel */}
        <svg
          aria-hidden
          viewBox="0 0 1440 64"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 h-10 w-full text-foam sm:h-12"
        >
          <path
            fill="currentColor"
            d="M0 42C230 12 470 60 720 36C970 12 1210 52 1440 22V64H0Z"
          />
        </svg>

        <div className="relative grid gap-10 px-6 pb-20 pt-10 sm:px-10 sm:pb-24 sm:pt-14 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
          <div>
            <p className="flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-aqua">
              <Droplet className="size-3.5" />
              Votação aberta · Temporada 01
            </p>
            <h1 className="mt-5 max-w-xl font-display text-[40px] font-semibold leading-[1.04] tracking-[-0.02em] sm:text-6xl">
              Água Awards<span className="text-water">.</span>
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-foam/75 sm:text-lg">
              Vote nas melhores frases, pessoas, figurinhas e muito mais. Um voto
              por categoria — trocou de ideia, troca o voto.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-x-7 gap-y-3">
              <Link
                href="#categorias"
                className="rounded-full bg-aqua px-6 py-3 text-sm font-semibold text-abyss transition hover:bg-white"
              >
                Votar agora
              </Link>
              <Link
                href="/ranking"
                className="text-sm font-semibold text-foam underline decoration-water decoration-2 underline-offset-4 transition hover:text-aqua"
              >
                Ranking geral
              </Link>
            </div>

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

          {/* Gota grande com ondas ao redor */}
          <div className="relative mx-auto flex size-64 items-center justify-center sm:size-72 lg:size-80">
            <span
              aria-hidden
              className="ripple absolute inset-0 rounded-full border border-aqua/25"
            />
            <span
              aria-hidden
              className="ripple absolute inset-8 rounded-full border border-aqua/20 [animation-delay:1.4s]"
            />
            <span
              aria-hidden
              className="ripple absolute inset-16 rounded-full border border-aqua/15 [animation-delay:2.8s]"
            />
            <Droplet className="float relative size-40 text-aqua drop-shadow-[0_24px_48px_rgba(111,233,220,0.32)] sm:size-48" />
            <Droplet className="absolute right-4 top-4 size-8 rotate-12 text-water" />
            <Droplet className="absolute bottom-10 left-4 size-5 -rotate-12 text-coral" />
            <Droplet className="absolute left-10 top-12 size-4 rotate-6 text-aqua/60" />

            {overallLeader ? (
              <Link
                href="/ranking"
                className="absolute -bottom-2 left-1/2 flex max-w-[92%] -translate-x-1/2 items-center gap-2.5 rounded-full border border-foam/15 bg-abyss/70 py-1.5 pl-1.5 pr-4 backdrop-blur-md transition hover:border-aqua/40"
              >
                {overallLeader.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={overallLeader.imageUrl}
                    alt=""
                    className="size-8 shrink-0 rounded-full object-cover"
                  />
                ) : null}
                <span className="min-w-0 truncate text-xs">
                  <span className="font-semibold text-foam">
                    {overallLeader.title}
                  </span>
                  <span className="text-foam/60"> · líder geral</span>
                </span>
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      {/* Categorias */}
      <section id="categorias" className="scroll-mt-24 pt-14">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            Categorias <span className="text-water-dark">em votação</span>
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

        <div className="mt-6 grid gap-5 md:grid-cols-2">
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
                className="group relative flex flex-col rounded-[28px] border border-ink/10 bg-card p-6 transition duration-300 hover:-translate-y-1 hover:border-water/60 hover:shadow-[0_24px_50px_-30px_rgba(3,33,43,0.55)]"
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 font-mono text-xs font-medium tracking-[0.18em] text-faded">
                    <Droplet className="size-4 text-water" />
                    {pad(i + 1)}
                  </span>
                  <span
                    aria-hidden
                    className="grid size-10 place-items-center rounded-2xl bg-foam text-xl"
                  >
                    {category.emoji}
                  </span>
                </div>

                <h3 className="mt-4 font-display text-xl font-semibold leading-snug tracking-tight sm:text-2xl">
                  {category.name}
                </h3>
                <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-faded">
                  {category.description}
                </p>

                <div className="mt-5 rounded-2xl bg-foam p-3">
                  {leader ? (
                    <div className="flex items-center gap-3">
                      {leader.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={leader.imageUrl}
                          alt=""
                          className="size-12 shrink-0 rounded-xl border border-ink/5 object-cover"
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

                <div className="mt-4 flex items-center justify-between gap-3 text-xs">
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
          <div className="mt-6 rounded-[28px] border border-dashed border-water/40 bg-card/60 px-6 py-12 text-center">
            <Droplet className="mx-auto size-8 text-water" />
            <p className="mt-3 font-display text-lg font-semibold">
              Nenhuma categoria por aqui ainda.
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-faded">
              Comece criando a primeira categoria. Depois é só enviar as
              indicações pra ela.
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
