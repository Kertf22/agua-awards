import Link from "next/link";
import type { Category, Nominee } from "@/lib/types";

const MEDALS = ["🥇", "🥈", "🥉"];

/** Lista ordenada (ranking). `showCategory` liga/desliga o selo da categoria. */
export function RankingList({
  nominees,
  categoriesById,
  showCategory = false,
  votedNomineeId,
  votedNomineeIds,
}: {
  nominees: Nominee[];
  categoriesById?: Map<string, Category>;
  showCategory?: boolean;
  votedNomineeId?: string | null;
  votedNomineeIds?: Set<string>;
}) {
  const isVoted = (id: string) =>
    votedNomineeId === id || Boolean(votedNomineeIds?.has(id));
  if (nominees.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-white/20 p-6 text-center text-cream/60">
        Nenhuma figurinha por aqui ainda.{" "}
        <Link href="/enviar" className="font-bold text-gold underline">
          Envie a primeira
        </Link>
        !
      </p>
    );
  }

  return (
    <ol className="divide-y divide-white/10 overflow-hidden rounded-3xl border border-white/10 bg-card">
      {nominees.map((nominee, i) => {
        const category = categoriesById?.get(nominee.categoryId);
        const isMine = isVoted(nominee.id);
        return (
          <li key={nominee.id} className="flex items-center gap-3 p-3 sm:gap-4 sm:p-4">
            <span className="w-10 shrink-0 text-center font-display text-xl font-extrabold">
              {MEDALS[i] ?? <span className="text-cream/70">{i + 1}º</span>}
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={nominee.imageUrl}
              alt=""
              className="size-14 shrink-0 rounded-2xl object-cover"
              loading="lazy"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-display font-bold text-cream">
                {nominee.title}
                {isMine ? (
                  <span className="ml-2 rounded-full bg-aqua px-2 py-0.5 align-middle text-[11px] font-bold text-ink">
                    seu voto
                  </span>
                ) : null}
              </span>
              <span className="block truncate text-sm text-cream/60">
                por {nominee.author}
                {showCategory && category
                  ? ` · ${category.emoji} ${category.name}`
                  : ""}
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block font-display text-lg font-extrabold text-gold">
                {nominee.votes}
              </span>
              <span className="block text-xs text-cream/60">
                {nominee.votes === 1 ? "voto" : "votos"}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
