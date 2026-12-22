"use client";

import { useActionState, useState } from "react";
import { enter } from "@/app/user-actions";
import { DEFAULT_PHONE_PREFIX, editParticipantPhone, maskParticipantPhone } from "@/lib/phone-mask";

export function ParticipantForm({ name, phoneOnly }: { name?: string; phoneOnly: boolean }) {
  const [phone, setPhone] = useState(DEFAULT_PHONE_PREFIX);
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
          <input type="tel" inputMode="tel" name="phone" required autoComplete="tel"
            value={phone} placeholder="+55 (79) 91234-5678" className={`${input} tabular-nums`}
            onChange={({ currentTarget: field, nativeEvent }) => {
              const type = nativeEvent instanceof InputEvent ? nativeEvent.inputType : "";
              const next = editParticipantPhone(phone, field.value, field.selectionStart ?? field.value.length, type);
              field.value = next.value;
              field.setSelectionRange(next.caret, next.caret);
              setPhone(next.value);
            }}
            onPaste={event => {
              const pasted = event.clipboardData.getData("text").trim();
              const digits = pasted.replace(/\D/g, "");
              if (digits.length < 8) return;
              event.preventDefault();
              const local = !pasted.startsWith("+") && digits.length <= 9;
              const prefix = phone.match(/^\+55 \(\d{2}\) /)?.[0] ?? DEFAULT_PHONE_PREFIX;
              setPhone(maskParticipantPhone(local ? prefix + digits : pasted));
            }} />
        </label>
        {error && <p role="alert" className="text-sm text-coral-ink">{error}</p>}
        <button disabled={pending} className="rounded-xl bg-water-dark px-4 py-3 font-semibold text-foam disabled:opacity-60">
          {pending ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </main>
  );
}
