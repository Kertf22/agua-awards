"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { voteForNominee } from "@/app/actions";

export function VoteButton({ nomineeId, score }: { nomineeId: string; score: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);

  function handleVote(value: number) {
    setNotice(null);
    startTransition(async () => {
      const result = await voteForNominee(nomineeId, value);
      setNotice(result.message);
      if (result.ok) router.refresh();
    });
  }

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">{score ? `Sua nota: ${score} de 5 estrelas` : "Avalie com até 5 estrelas"}</p>
      <div className="flex gap-2" role="group" aria-label="Nota para esta indicação">
        {[1, 2, 3, 4, 5].map(value => (
          <button key={value} type="button" disabled={pending} aria-pressed={score === value} aria-label={`${value} ${value === 1 ? "estrela" : "estrelas"}`}
            onClick={() => handleVote(value)}
            className={`size-10 text-3xl leading-none transition disabled:opacity-50 ${value <= score ? "text-coral" : "text-ink/30 hover:text-coral"}`}>
            <span aria-hidden="true">{value <= score ? "★" : "☆"}</span>
          </button>
        ))}
      </div>
      {notice && <p role="status" className="text-xs text-faded">{notice}</p>}
    </div>
  );
}
