"use client";

import { useState, useTransition } from "react";
import { voteForNominee } from "@/app/actions";

export function VoteButton({ nomineeId, score }: { nomineeId: string; score: number }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function handleVote(value: number) {
    setError("");
    startTransition(async () => {
      try {
        const result = await voteForNominee(nomineeId, value);
        if (!result.ok) setError(result.message);
      } catch {
        setError("Não foi possível salvar o voto. Tente novamente.");
      }
    });
  }

  return (
    <div aria-busy={pending}>
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Escolha a posição no seu pódio">
        {[3, 2, 1].map(value => (
          <button key={value} type="button" disabled={pending} aria-pressed={score === value}
            aria-label={`${4 - value}º lugar, ${value} ${value === 1 ? "ponto" : "pontos"}`}
            onClick={() => handleVote(value)}
            className="min-h-11 rounded-lg border border-ink/15 bg-foam font-bold transition hover:border-water-dark aria-pressed:bg-abyss aria-pressed:text-white disabled:opacity-60">
            <span aria-hidden>{["", "🥉", "🥈", "🥇"][value]}</span> {4 - value}º
          </button>
        ))}
      </div>
      <div role="status" className="text-sm text-water-dark">
        {pending ? <p className="pt-2">Salvando…</p> : score > 0 && (
          <button type="button" className="min-h-11 underline underline-offset-4" onClick={() => handleVote(0)}>Retirar do pódio</button>
        )}
        {error && <p className="pt-2 text-coral-ink">{error}</p>}
      </div>
    </div>
  );
}
