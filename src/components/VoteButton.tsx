"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { voteForNominee } from "@/app/actions";

export function VoteButton({
  nomineeId,
  voted,
  hasVotedElsewhere,
}: {
  nomineeId: string;
  voted: boolean;
  hasVotedElsewhere: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);

  function handleVote() {
    setNotice(null);
    startTransition(async () => {
      const result = await voteForNominee(nomineeId);
      setNotice(result.message);
      if (result.ok) router.refresh();
    });
  }

  const label = pending
    ? "Votando…"
    : voted
      ? "✓ Seu voto"
      : hasVotedElsewhere
        ? "Trocar meu voto"
        : "Votar";

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={handleVote}
        disabled={pending || voted}
        className={
          voted
            ? "w-full cursor-default rounded-full bg-aqua px-4 py-2 text-sm font-bold text-ink"
            : "w-full rounded-full bg-gold px-4 py-2 text-sm font-bold text-ink transition hover:bg-aqua disabled:opacity-60"
        }
      >
        {label}
      </button>
      {notice ? (
        <span role="status" className="text-center text-xs text-cream/70">
          {notice}
        </span>
      ) : null}
    </div>
  );
}
