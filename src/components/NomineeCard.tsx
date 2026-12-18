import type { Nominee } from "@/lib/types";
import { Droplet } from "./Droplet";
import { VoteButton } from "./VoteButton";
import { NomineeImage } from "./NomineeImage";

export function NomineeCard({
  nominee,
  rank,
  score,
  totalVotesInCategory,
}: {
  nominee: Nominee;
  rank?: number;
  score: number;
  totalVotesInCategory: number;
}) {
  const voted = score > 0;
  const pct =
    totalVotesInCategory > 0
      ? Math.round((nominee.votes / totalVotesInCategory) * 100)
      : 0;

  return (
    <article
      className={`group w-full max-w-72 overflow-hidden rounded-lg border bg-card transition duration-300 ${
        voted
          ? "border-coral/60"
          : "border-ink/15 hover:border-ink/30"
      }`}
    >
      <div className={`relative overflow-hidden bg-foam ${nominee.imageUrl ? "aspect-[4/3]" : "h-16"}`}>
        {nominee.imageUrl ? (
          <NomineeImage src={nominee.imageUrl} title={nominee.title} />
        ) : null}
        {rank !== undefined && <span className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-abyss px-2.5 py-1 font-mono text-xs font-medium text-foam backdrop-blur-sm">
          <Droplet
            className={`size-3.5 text-aqua`}
          />
          {String(rank).padStart(2, "0")}º
        </span>}
        {nominee.imageUrl ? (
          <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-foam px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink backdrop-blur-sm">
            {nominee.kind === "gif" ? "GIF" : "Imagem"}
          </span>
        ) : null}
        {voted ? (
          <span className="pointer-events-none absolute bottom-3 right-3 flex -rotate-2 items-center gap-1.5 rounded-full bg-coral px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-white">
            <Droplet className="size-3.5 text-white" />
            Seu voto
          </span>
        ) : null}
      </div>

      <div className="space-y-3 p-4">
        <div>
          <h3 className="font-display text-lg font-semibold leading-snug tracking-tight [overflow-wrap:anywhere]">
            {nominee.title}
          </h3>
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

        <VoteButton
          nomineeId={nominee.id}
          score={score}
        />
      </div>
    </article>
  );
}
