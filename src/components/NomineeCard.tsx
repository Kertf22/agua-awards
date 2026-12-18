import type { Nominee } from "@/lib/types";
import { Droplet } from "./Droplet";
import { VoteButton } from "./VoteButton";

export function NomineeCard({
  nominee,
  rank,
  voted,
  hasVotedElsewhere,
  totalVotesInCategory,
}: {
  nominee: Nominee;
  rank: number;
  voted: boolean;
  hasVotedElsewhere: boolean;
  totalVotesInCategory: number;
}) {
  const pct =
    totalVotesInCategory > 0
      ? Math.round((nominee.votes / totalVotesInCategory) * 100)
      : 0;

  return (
    <article
      className={`reveal group overflow-hidden rounded-[28px] border bg-card transition duration-300 ${
        voted
          ? "border-coral/60 shadow-[0_0_0_3px_rgba(255,90,60,0.12)]"
          : "border-ink/10 hover:border-water/50 hover:shadow-[0_18px_40px_-28px_rgba(3,33,43,0.5)]"
      }`}
    >
      <div className={`relative overflow-hidden bg-foam ${nominee.imageUrl ? "aspect-square" : "h-20"}`}>
        {nominee.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={nominee.imageUrl}
            alt=""
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
            loading="lazy"
          />
        ) : null}
        <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-abyss/85 px-2.5 py-1 font-mono text-xs font-medium text-foam backdrop-blur-sm">
          <Droplet
            className={`size-3.5 ${rank === 1 ? "text-coral" : "text-aqua"}`}
          />
          {String(rank).padStart(2, "0")}º
        </span>
        {nominee.imageUrl ? (
          <span className="absolute right-3 top-3 rounded-full bg-foam/90 px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink backdrop-blur-sm">
            {nominee.kind === "gif" ? "GIF" : "Imagem"}
          </span>
        ) : null}
        {voted ? (
          <span className="absolute bottom-3 right-3 flex -rotate-2 items-center gap-1.5 rounded-full bg-coral px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-white shadow-lg">
            <Droplet className="size-3.5 text-white" />
            Seu voto
          </span>
        ) : null}
      </div>

      <div className="space-y-4 p-5">
        <div>
          <h3 className="font-display text-lg font-semibold leading-snug tracking-tight [overflow-wrap:anywhere]">
            {nominee.title}
          </h3>
          <p className="mt-1 text-sm text-faded">por {nominee.author}</p>
        </div>

        <div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-sm font-semibold tabular-nums">
              {nominee.votes}{" "}
              <span className="font-normal text-faded">
                {nominee.votes === 1 ? "voto" : "votos"}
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
                  : "bg-gradient-to-r from-water to-aqua"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <VoteButton
          nomineeId={nominee.id}
          voted={voted}
          hasVotedElsewhere={hasVotedElsewhere}
        />
      </div>
    </article>
  );
}
