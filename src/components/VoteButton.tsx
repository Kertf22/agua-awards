"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { voteForNominee } from "@/app/actions";
import { Droplet } from "./Droplet";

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
      ? "Seu voto"
      : hasVotedElsewhere
        ? "Trocar meu voto"
        : "Votar nesta";

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handleVote}
        disabled={pending || voted}
        className={
          voted
            ? "flex w-full cursor-default items-center justify-center gap-1.5 rounded-full border border-coral/50 bg-coral/10 px-4 py-2.5 text-sm font-semibold text-coral-ink"
            : hasVotedElsewhere
              ? "w-full rounded-full border border-ink/20 px-4 py-2.5 text-sm font-semibold text-ink transition hover:border-water hover:text-water-dark disabled:cursor-wait"
              : "w-full rounded-full bg-water-dark px-4 py-2.5 text-sm font-semibold text-foam transition hover:bg-water-dark disabled:cursor-wait"
        }
      >
        {voted ? <Droplet className="size-3.5 text-coral" /> : null}
        {label}
      </button>
      {notice ? (
        <span role="status" className="text-center text-xs text-faded">
          {notice}
        </span>
      ) : null}
    </div>
  );
}
