import Link from "next/link";
import type { Category, Nominee } from "@/lib/types";
import { StickerSound } from "./StickerSound";
import { Droplet } from "./Droplet";

/** Lista ordenada (ranking). `showCategory` liga/desliga o selo da categoria. */
export function RankingList({
  nominees,
  categoriesById,
  showCategory = false,
  votedNomineeId,
  votedNomineeIds,
  emptyAction = { href: "/enviar", label: "Envie a primeira" },
}: {
  nominees: Nominee[];
  categoriesById?: Map<string, Category>;
  showCategory?: boolean;
  votedNomineeId?: string | null;
  votedNomineeIds?: Set<string>;
  /** Link do estado vazio (ex.: criar categoria quando ainda não há nenhuma). */
  emptyAction?: { href: string; label: string };
}) {
  const isVoted = (id: string) =>
    votedNomineeId === id || Boolean(votedNomineeIds?.has(id));

  if (nominees.length === 0) {
    return (
      <p className="rounded-lg px-5 py-8 text-center text-sm text-faded">
        Nenhuma indicação por aqui ainda.{" "}
        <Link
          href={emptyAction.href}
          className="font-semibold text-water-dark underline underline-offset-4 hover:text-water"
        >
          {emptyAction.label}
        </Link>
      </p>
    );
  }

  return (
    <ol className="space-y-1">
      {nominees.map((nominee, i) => {
        const category = categoriesById?.get(nominee.categoryId);
        const isMine = isVoted(nominee.id);
        return (
          <li
            key={nominee.id}
            className="flex items-center gap-3 py-3 first:pt-0 last:pb-0 sm:gap-4"
          >
            <span className="flex w-10 shrink-0 items-center gap-1.5 font-mono text-xs font-medium tabular-nums text-faded">
              <Droplet
                className={`size-4 shrink-0 ${
                  i < 3 ? "text-water" : "text-faded"
                }`}
              />
              {String(nominee.position ?? i + 1).padStart(2, "0")}
            </span>
            {nominee.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={nominee.imageUrl}
                alt=""
                className="size-12 shrink-0 rounded-lg border border-ink/10 object-cover"
                loading="lazy"
              />
            ) : null}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">
                {nominee.title}{nominee.caption && ` — ${nominee.caption}`}
              </span>
              <span className="block truncate text-xs text-faded sm:text-[13px]">
                Criado por {nominee.author}
                {nominee.saidBy && ` · Dita por ${nominee.saidBy}`}
                {showCategory && category
                  ? ` · ${category.emoji} ${category.name}`
                  : ""}
              </span>
            </span>
            <StickerSound src={nominee.imageUrl} title={nominee.title} />
            <span className="shrink-0 text-right">
              <span className="block font-display text-base font-semibold tabular-nums">
                {nominee.votes}
              </span>
              {isMine ? (
                <span className="flex items-center justify-end gap-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-coral-ink">
                  <Droplet className="size-2.5 text-coral" />
                  seu voto
                </span>
              ) : (
                <span className="block font-mono text-[10px] uppercase tracking-[0.12em] text-faded">
                  {nominee.votes === 1 ? "ponto" : "pontos"}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
