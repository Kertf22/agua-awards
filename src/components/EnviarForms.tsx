"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createCategory, createNominee } from "@/app/actions";
import type { Category } from "@/lib/types";
import { Droplet } from "./Droplet";

const inputClass =
  "w-full rounded-xl border border-ink/15 bg-foam/60 px-3.5 py-2.5 text-sm text-ink placeholder:text-faded/70 transition focus:border-water focus:bg-white focus:outline-none focus:ring-2 focus:ring-water/20";
const labelClass = "mb-1.5 block text-sm font-semibold text-ink/80";

function ResultMessage({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-xl bg-water/10 px-3.5 py-2.5 text-sm font-medium text-water-dark"
    >
      <Droplet className="mt-0.5 size-4 shrink-0 text-water" />
      {message}
    </p>
  );
}

export function SubmitNomineeForm({
  categories,
  defaultCategoryId,
}: {
  categories: Category[];
  /** Pré-seleciona a categoria (ex.: veio de /enviar?categoria=slug). */
  defaultCategoryId?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<string | null>(null);
  const [resultHref, setResultHref] = useState<string | null>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const formData = new FormData(form);
    startTransition(async () => {
      const res = await createNominee(formData);
      setResult(res.message);
      setResultHref(res.ok && res.slug ? `/categorias/${res.slug}` : null);
      if (res.ok) {
        form.reset();
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor="title" className={labelClass}>
          Nome ou frase *
        </label>
        <input
          id="title"
          name="title"
          required
          minLength={2}
          maxLength={280}
          placeholder="Ex.: Marina, Gato julgando ou “Só mais cinco minutos”"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="author" className={labelClass}>
          Seu nome (quem indicou)
        </label>
        <input
          id="author"
          name="author"
          placeholder="Ex.: Marina"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="stickerFile" className={labelClass}>Imagem ou GIF (opcional)</label>
        <input id="stickerFile" name="stickerFile" type="file" accept=".webp,.gif,.png,.jpg,.jpeg,.svg,.avif,image/*" className={inputClass} />
        <p className="mt-1.5 text-xs text-faded">Até 4 MB.</p>
      </div>
      <div>
        <label htmlFor="categoryId" className={labelClass}>
          Categoria *
        </label>
        <select
          id="categoryId"
          name="categoryId"
          required
          defaultValue={defaultCategoryId ?? ""}
          className={inputClass}
        >
          <option value="" disabled>
            Escolha uma categoria…
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <ResultMessage message={result} />
      {resultHref ? (
        <Link
          href={resultHref}
          className="inline-flex items-center gap-1 text-sm font-semibold text-water-dark underline underline-offset-4 transition hover:text-water"
        >
          Ver a categoria →
        </Link>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-abyss px-6 py-3 text-sm font-semibold text-foam transition hover:bg-water-dark disabled:opacity-60"
      >
        <Droplet className="size-4 text-aqua" />
        {pending ? "Enviando…" : "Enviar indicação"}
      </button>
    </form>
  );
}

export function CreateCategoryForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<string | null>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const formData = new FormData(form);
    startTransition(async () => {
      const res = await createCategory(formData);
      setResult(res.message);
      if (res.ok) {
        form.reset();
        // Categoria criada: vai direto pra página dela, onde dá pra
        // enviar a primeira indicação já com a categoria pré-selecionada.
        if (res.slug) router.push(`/categorias/${res.slug}`);
        else router.refresh();
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor="catName" className={labelClass}>
          Nome da categoria *
        </label>
        <input
          id="catName"
          name="name"
          required
          placeholder="Ex.: Frase do Ano"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="catEmoji" className={labelClass}>
          Emoji
        </label>
        <input
          id="catEmoji"
          name="emoji"
          placeholder="🏆"
          maxLength={4}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="catDescription" className={labelClass}>
          Descrição
        </label>
        <textarea
          id="catDescription"
          name="description"
          rows={2}
          placeholder="Pra que serve essa categoria?"
          className={inputClass}
        />
      </div>
      <ResultMessage message={result} />
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full border border-ink/20 px-6 py-3 text-sm font-semibold text-ink transition hover:border-water hover:text-water-dark disabled:opacity-60"
      >
        {pending ? "Criando…" : "Criar categoria"}
      </button>
    </form>
  );
}
