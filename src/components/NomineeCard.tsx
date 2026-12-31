import type { Nominee } from "@/lib/types";
import { Droplet } from "./Droplet";
import { VoteButton } from "./VoteButton";
import { NomineeImage } from "./NomineeImage";

export function NomineeCard({
  nominee,
  rank,
  score,
  votingClosed,
  totalVotesInCategory,
}: {
  nominee: Nominee;
  rank?: number;
  score: number;
  votingClosed: boolean;
  totalVotesInCategory: number;
}) {
  const voted = score > 0;
  const pct =
    totalVotesInCategory > 0
      ? Math.round((nominee.votes / totalVotesInCategory) * 100)
      : 0;

  return (
    <article id={`indicado-${nominee.id}`}
      className={`group scroll-mt-24 w-full min-w-0 overflow-hidden rounded-lg border bg-card sm:max-w-72 transition duration-300 ${
        voted
          ? "border-ink/15 sm:border-coral/60"
          : "border-ink/15 hover:border-ink/30"
      }`}
    >
      <div className={`relative overflow-hidden bg-foam ${nominee.imageUrl ? "aspect-[4/3]" : rank !== undefined ? "h-12 sm:h-16" : "hidden sm:block sm:h-16"}`}>
        {nominee.imageUrl ? (
          <NomineeImage src={nominee.imageUrl} title={nominee.title} />
        ) : null}
        {rank !== undefined && <span className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-abyss px-2.5 py-1 font-mono text-xs font-medium text-foam backdrop-blur-sm">
          <Droplet
            className={`size-3.5 text-aqua`}
          />
          {String(rank).padStart(2, "0")}º
        </span>}
        {voted ? (
          <span className="pointer-events-none absolute bottom-3 right-3 flex -rotate-2 items-center gap-1.5 rounded-full bg-coral px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-white">
            <Droplet className="size-3.5 text-white" />
            Seu {4 - score}º lugar
          </span>
        ) : null}
      </div>

      <div className="space-y-3 p-4 [overflow-wrap:anywhere]">
        <div>
          <h3 className="font-display text-lg font-semibold leading-snug tracking-tight [overflow-wrap:anywhere]">
            {nominee.title}
          </h3>
          {nominee.caption && <p className="mt-1 text-sm">{nominee.caption}</p>}
          <p className="mt-1 text-sm text-faded">Criado por {nominee.author}</p>
          {nominee.saidBy && <p className="text-sm text-faded">Dita por {nominee.saidBy}</p>}
        </div>

        {rank !== undefined && <div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-sm font-semibold tabular-nums">
              {nominee.votes}{" "}
              <span className="font-normal text-faded">
                {nominee.votes === 1 ? "ponto" : "pontos"}
              </span>
            </span>
            <span className="font-mono text-xs tabular-nums text-faded">
              {pct}% da categoria
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-foam">
            <div
              className={`h-full rounded-full transition-[width] duration-500 ${
                voted
                  ? "bg-coral"
                  : "bg-water"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>}

        {!votingClosed && <VoteButton nomineeId={nominee.id} score={score} />}
      </div>
    </article>
  );
}
