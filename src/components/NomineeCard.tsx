import type { Nominee } from "@/lib/types";
import { VoteButton } from "./VoteButton";

const MEDALS = ["🥇", "🥈", "🥉"];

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
      className={`pop-in overflow-hidden rounded-3xl border bg-card ${
        voted ? "border-aqua shadow-[0_0_0_2px_var(--color-aqua)]" : "border-white/10"
      }`}
    >
      <div className="relative aspect-square bg-deep">
        {/* img puro (e não next/image): aceita GIF/imagem de qualquer URL */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={nominee.imageUrl}
          alt={`Figurinha ${nominee.title}`}
          className="h-full w-full object-cover"
          loading="lazy"
        />
        <span className="absolute left-3 top-3 rounded-full bg-ink/85 px-2.5 py-1 text-xs font-bold text-gold">
          {MEDALS[rank - 1] ?? `${rank}º`} · {rank}º lugar
        </span>
        <span className="absolute right-3 top-3 rounded-full bg-ink/85 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-cream/90">
          {nominee.kind === "gif" ? "GIF" : "Imagem"}
        </span>
      </div>

      <div className="space-y-3 p-4">
        <div>
          <h3 className="font-display text-lg font-bold leading-tight text-cream">
            {nominee.title}
          </h3>
          <p className="text-sm text-cream/60">por {nominee.author}</p>
        </div>

        <div>
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-bold text-gold">
              🗳️ {nominee.votes} {nominee.votes === 1 ? "voto" : "votos"}
            </span>
            <span className="text-cream/60">{pct}% da categoria</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gold transition-all"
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
