"use client";

import { useActionState, useState } from "react";
import { enter } from "@/app/user-actions";

export function ParticipantForm({ name, phoneOnly }: { name?: string; phoneOnly: boolean }) {
  const [phone, setPhone] = useState("+55 79 ");
  const [error, action, pending] = useActionState(enter, "");
  const input = "mt-2 w-full rounded-xl border border-ink/20 bg-white px-4 py-3 font-normal focus:outline-water";
  return (
    <main className="m-auto w-full max-w-md px-6 py-16">
      <h1 className="page-title">{name && !phoneOnly ? "Complete seu cadastro" : "Bem-vindo ao Água Awards"}</h1>
      <p className="mt-3 text-faded">
        {phoneOnly ? "Entre com o número do WhatsApp já cadastrado." : "Use seu número do WhatsApp. Ele não aparece nas indicações nem no ranking."}
      </p>
      <form action={action} className="mt-8 flex flex-col gap-4">
        {!phoneOnly && (
          <label className="font-semibold">Seu nome
            <input name="name" required maxLength={60} defaultValue={name} autoComplete="name" className={input} />
          </label>
        )}
        <label className="font-semibold">WhatsApp com DDD
          <input type="tel" name="phone" required maxLength={25} autoComplete="tel"
            value={phone} onChange={event => setPhone(event.target.value)}
            placeholder="+55 79 91234-5678" className={input} />
        </label>
        {error && <p role="alert" className="text-sm text-coral-ink">{error}</p>}
        <button disabled={pending} className="rounded-xl bg-water-dark px-4 py-3 font-semibold text-foam disabled:opacity-60">
          {pending ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </main>
  );
}
