"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createCategory, createNominee } from "@/app/actions";
import type { Category } from "@/lib/types";

const inputClass =
  "w-full rounded-xl border border-white/15 bg-deep px-3 py-2.5 text-cream placeholder:text-cream/35 focus:border-gold focus:outline-none";

function ResultMessage({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="status" className="rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold text-gold">
      {message}
    </p>
  );
}

export function SubmitNomineeForm({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [previewError, setPreviewError] = useState(false);
  const isGif = imageUrl.toLowerCase().split("?")[0].endsWith(".gif");

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);
    startTransition(async () => {
      const res = await createNominee(formData);
      setResult(res.message);
      if (res.ok) {
        form.reset();
        setImageUrl("");
        setPreviewError(false);
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor="title" className="mb-1 block text-sm font-bold">
          Nome da figurinha *
        </label>
        <input id="title" name="title" required placeholder="Ex.: Gato julgando" className={inputClass} />
      </div>
      <div>
        <label htmlFor="author" className="mb-1 block text-sm font-bold">
          Seu nome (autor)
        </label>
        <input id="author" name="author" placeholder="Ex.: Marina" className={inputClass} />
      </div>
      <div>
        <label htmlFor="imageUrl" className="mb-1 block text-sm font-bold">
          URL da imagem ou GIF *
        </label>
        <input
          id="imageUrl"
          name="imageUrl"
          type="url"
          required
          placeholder="https://…/minha-figurinha.gif"
          className={inputClass}
          value={imageUrl}
          onChange={(e) => {
            setImageUrl(e.target.value);
            setPreviewError(false);
          }}
        />
        <p className="mt-1 text-xs text-cream/55">
          Aceita imagem (.png, .jpg, .webp, .svg…) ou GIF animado (.gif). Cole o
          link direto do arquivo.
        </p>
      </div>

      {imageUrl ? (
        <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-deep p-3">
          {previewError ? (
            <span className="grid size-20 shrink-0 place-items-center rounded-xl bg-white/10 text-xs text-cream/60">
              sem prévia
            </span>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl}
              alt="Prévia da figurinha"
              className="size-20 shrink-0 rounded-xl object-cover"
              onError={() => setPreviewError(true)}
            />
          )}
          <p className="text-sm text-cream/70">
            Tipo detectado:{" "}
            <strong className="text-gold">{isGif ? "GIF 🎬" : "Imagem 🖼️"}</strong>
            {previewError ? " — confira se a URL é direta." : ""}
          </p>
        </div>
      ) : null}

      <div>
        <label htmlFor="categoryId" className="mb-1 block text-sm font-bold">
          Categoria *
        </label>
        <select id="categoryId" name="categoryId" required defaultValue="" className={inputClass}>
          <option value="" disabled>
            Escolha uma categoria…
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id} className="bg-deep">
              {c.emoji} {c.name}
            </option>
          ))}
        </select>
      </div>

      <ResultMessage message={result} />
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full bg-gold px-6 py-3 font-bold text-ink transition hover:bg-aqua disabled:opacity-60"
      >
        {pending ? "Enviando…" : "Enviar figurinha 🏆"}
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
    const form = e.currentTarget;
    const formData = new FormData(form);
    startTransition(async () => {
      const res = await createCategory(formData);
      setResult(res.message);
      if (res.ok) {
        form.reset();
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor="catName" className="mb-1 block text-sm font-bold">
          Nome da categoria *
        </label>
        <input id="catName" name="name" required placeholder="Ex.: Pior Figurinha" className={inputClass} />
      </div>
      <div>
        <label htmlFor="catEmoji" className="mb-1 block text-sm font-bold">
          Emoji
        </label>
        <input id="catEmoji" name="emoji" placeholder="🏆" maxLength={4} className={inputClass} />
      </div>
      <div>
        <label htmlFor="catDescription" className="mb-1 block text-sm font-bold">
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
        className="w-full rounded-full border border-gold px-6 py-3 font-bold text-gold transition hover:bg-gold hover:text-ink disabled:opacity-60"
      >
        {pending ? "Criando…" : "Criar categoria"}
      </button>
    </form>
  );
}
