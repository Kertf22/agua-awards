import { findCategory } from "@/lib/participation";
import Image from "next/image";
import Link from "next/link";
import { RefreshAtClose } from "@/components/RefreshAtClose";
import { CategoryPanel } from "@/components/CategoryPanel";
import { NomineeCard } from "@/components/NomineeCard";
import type { Nominee } from "@/lib/types";
import { readDatabase, rankNominees } from "@/lib/db";
import { readVoteMap } from "@/lib/votes";
import bottle from "./icon.png";

export const instant = false;

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const [db, votes, { categoria }] = await Promise.all([
    readDatabase(),
    readVoteMap(),
    searchParams,
  ]);
  const selected = findCategory(db.categories, typeof categoria === "string" ? categoria : undefined);
  const nomineesByCategory = new Map<string, Nominee[]>();
  for (const nominee of db.nominees) {
    const nominees = nomineesByCategory.get(nominee.categoryId);
    if (nominees) nominees.push(nominee);
    else nomineesByCategory.set(nominee.categoryId, [nominee]);
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-3 pt-2 pb-4 sm:px-6 sm:pb-16 sm:pt-5">
      <section className="grid grid-cols-[minmax(0,1fr)_minmax(80px,33%)] items-center gap-3 bg-[#f3ecd7] px-4 py-5 sm:py-7 sm:gap-8 sm:px-10">
        <div>
          <h1 className="label-title">Água <span className="block text-coral-ink">Awards</span></h1>
        </div>
        <Image
          src={bottle}
          alt="Garrafa Safadão Melancia"
          className="mx-auto w-full max-w-72 rotate-6 mix-blend-multiply"
          sizes="(max-width: 640px) 33vw, 288px"
        />
      </section>

      {db.resultsVisible ? (
        <section className="flex flex-wrap items-center gap-4 bg-foam p-4 sm:px-10">
          <h2 className="font-bold">Temporada encerrada</h2>
          <Link href="/wrapped" className="rounded-lg bg-water-dark px-4 py-3 font-bold text-white">▶ Assistir ao Wrapped</Link>
          <Link href="/ranking" className="font-semibold text-water-dark underline">Ver resultados</Link>
        </section>
      ) : db.resultsAt && (
        <p className="bg-foam p-4 text-sm sm:px-10">
          Categorias, indicações e votos até {db.resultsAt.toLocaleString("pt-BR", { timeZone: "America/Maceio", dateStyle: "short", timeStyle: "short" })} (Maceió). O Wrapped será liberado em seguida.
          <RefreshAtClose deadline={db.resultsAt.getTime()} />
        </p>
      )}

      <section id="categorias" className="scroll-mt-16 py-4 sm:px-10 sm:py-7">
        <div className="mb-1 flex items-center justify-between gap-2 sm:mb-3 sm:justify-start">
          <h2 className="text-lg font-bold">Categorias</h2>
          {!db.resultsVisible && <Link
            href="/categorias/nova"
            aria-label="Criar categoria"
            className="inline-grid size-11 place-items-center text-2xl text-water-dark hover:bg-water/10"
          >
            <span aria-hidden>+</span>
          </Link>}
        </div>
        {db.categories.length ? (
          <ul className="space-y-2">
            {db.categories.map((category) => {
              const nominees = nomineesByCategory.get(category.id) ?? [];
              const entries = db.resultsVisible ? rankNominees(nominees) : nominees;
              const totalVotes = db.resultsVisible
                ? nominees.reduce((total, nominee) => total + nominee.votes, 0)
                : 0;
              const podium = [3, 2, 1].map(points => nominees.find(n => votes[n.id] === points));
              const chosen = podium.filter(Boolean).length;
              const count = nominees.length;

              return (
                <li key={category.id} id={`categoria-${category.slug}`} className="scroll-mt-24">
                  <details open={selected?.id === category.id ? true : undefined} className="category-disclosure group/category bg-card max-sm:rounded-lg max-sm:open:bg-transparent">
                    <summary className="grid max-sm:rounded-lg min-h-14 cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-2 px-2 py-2 sm:gap-3 sm:px-3 hover:bg-water/10 group-open/category:bg-water/10 [&::-webkit-details-marker]:hidden">
                      <span aria-hidden className="w-6 text-center">{category.emoji || "✦"}</span>
                      <span className="min-w-0">
                        <span className="block break-words font-bold">{category.name}</span>
                        {category.description && (
                          <span className="block truncate text-sm text-faded group-open/category:whitespace-normal group-open/category:[overflow-wrap:anywhere]">
                            {category.description}
                          </span>
                        )}
                      </span>
                      <span className="text-right text-xs text-water-dark">
                        {chosen ? `${chosen}/${Math.min(3, count)} no pódio` : count === 0 ? "" : `${count} ${count === 1 ? "indicação" : "indicações"}`}
                      </span>
                      <span aria-hidden className="grid size-7 place-items-center bg-water/10 text-lg leading-none text-water-dark">
                        <span className="group-open/category:hidden">+</span>
                        <span className="hidden group-open/category:inline">−</span>
                      </span>
                    </summary>
                    <CategoryPanel category={category} closed={db.resultsVisible}>
                      {entries.length ? (
                        <>
                          <section aria-label="Seu pódio" className="rounded-lg bg-foam p-3 sm:p-4">
                            <h4 className="font-bold">Seu pódio</h4>
                            {!db.resultsVisible && <p className="mt-1 text-sm">Escolha até três indicações. Toque numa medalha ocupada para substituí-la. Se as duas indicações já têm medalha, elas trocam de lugar.</p>}
                            <ol className="mt-3 grid gap-2 sm:grid-cols-3">
                              {podium.map((entry, index) => (
                                <li key={index} className="flex min-w-0 items-center gap-2 rounded-lg bg-card px-3 py-2">
                                  <span className="text-xl" aria-hidden>{["🥇", "🥈", "🥉"][index]}</span>
                                  <div className="min-w-0">
                                    <p className="text-xs text-faded">{index + 1}º lugar · {3 - index} {index === 2 ? "ponto" : "pontos"}</p>
                                    {entry ? <a href={`#indicado-${entry.id}`} className="flex items-center gap-2 font-semibold text-water-dark">
                                      {entry.imageUrl && (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={entry.imageUrl} alt="" className="size-9 rounded object-contain" />
                                      )}
                                      <span className="truncate underline underline-offset-2">{entry.title}</span>
                                    </a> : <span className="text-sm text-faded">Livre</span>}
                                  </div>
                                </li>
                              ))}
                            </ol>
                          </section>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] sm:gap-4">
                            {entries.map((nominee) => (
                              <NomineeCard
                                key={nominee.id}
                                nominee={nominee}
                                rank={nominee.position}
                                votingClosed={db.resultsVisible}
                                score={votes[nominee.id] ?? 0}
                                totalVotesInCategory={totalVotes}
                              />
                            ))}
                          </div>
                        </>
                      ) : (
                        <p className="px-3 text-sm text-faded sm:px-0">Nenhuma indicação nesta categoria.</p>
                      )}
                    </CategoryPanel>
                  </details>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-3 py-4 text-faded sm:px-0">Nenhuma categoria cadastrada.</p>
        )}
      </section>
    </div>
  );
}
