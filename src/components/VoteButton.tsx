"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { voteForNominee } from "@/app/actions";

export function VoteButton({ nomineeId, score }: { nomineeId: string; score: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selectedScore, setSelectedScore] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ message: string; success: boolean } | null>(null);

  useEffect(() => {
    if (!notice?.success || pending) return;
    const timer = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(timer);
  }, [notice, pending]);

  function handleVote(value: number) {
    setNotice(null);
    setSelectedScore(value);
    startTransition(async () => {
      try {
        const result = await voteForNominee(nomineeId, value);
        setNotice({ message: result.message, success: result.ok });
        if (result.ok) startTransition(() => router.refresh());
      } catch {
        setNotice({ message: "Não foi possível registrar sua nota. Tente novamente.", success: false });
      }
    });
  }

  const displayedScore = pending ? (selectedScore ?? score) : score;

  return (
    <div className="space-y-2" aria-busy={pending}>
      <p className="text-sm font-semibold">{score ? `Sua nota: ${score} de 5 estrelas` : "Avalie com até 5 estrelas"}</p>
      <div className="flex gap-2" role="group" aria-label="Nota para esta indicação">
        {[1, 2, 3, 4, 5].map(value => (
          <button key={value} type="button" disabled={pending} aria-pressed={displayedScore === value} aria-label={`${value} ${value === 1 ? "estrela" : "estrelas"}`}
            onClick={() => handleVote(value)}
            className={`size-10 text-3xl leading-none transition disabled:opacity-50 ${value <= displayedScore ? "text-coral" : "text-ink/30 hover:text-coral"}`}>
            <span aria-hidden="true">{value <= displayedScore ? "★" : "☆"}</span>
          </button>
        ))}
      </div>
      <p role="status" className="min-h-4 text-xs text-faded">
        {pending ? <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-3 animate-spin rounded-full border-2 border-water/30 border-t-water-dark" />Registrando sua nota…</span> : notice?.message}
      </p>
    </div>
  );
}
