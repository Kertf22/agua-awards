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
  const [imageUrl, setImageUrl] = useState("");
  const [hasFile, setHasFile] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const isGif = imageUrl.toLowerCase().split("?")[0].endsWith(".gif");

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
        setImageUrl("");
        setHasFile(false);
        setPreviewError(false);
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor="title" className={labelClass}>
          Nome da figurinha *
        </label>
        <input
          id="title"
          name="title"
          required
          placeholder="Ex.: Gato julgando"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="author" className={labelClass}>
          Seu nome (autor)
        </label>
        <input
          id="author"
          name="author"
          placeholder="Ex.: Marina"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="stickerFile" className={labelClass}>Arquivo da figurinha ou GIF</label>
        <input id="stickerFile" name="stickerFile" type="file" accept=".webp,.gif,.png,.jpg,.jpeg,.svg,.avif,image/*" className={inputClass} onChange={(e) => setHasFile(Boolean(e.target.files?.length))} />
        <p className="mt-1.5 text-xs text-faded">Até 4 MB. Selecione um arquivo ou informe uma URL abaixo.</p>
      </div>
      <div>
        <label htmlFor="imageUrl" className={labelClass}>
          URL da imagem ou GIF
        </label>
        <input
          id="imageUrl"
          name="imageUrl"
          type="url"
          required={!hasFile}
          placeholder="https://…/minha-figurinha.gif"
          className={inputClass}
          value={imageUrl}
          onChange={(e) => {
            setImageUrl(e.target.value);
            setPreviewError(false);
          }}
        />
        <p className="mt-1.5 text-xs leading-relaxed text-faded">
          Imagem (.png, .jpg, .webp, .svg…) ou GIF (.gif). Cole o link direto
          do arquivo.
        </p>
      </div>

      {imageUrl ? (
        <div className="flex items-center gap-4 rounded-2xl border border-ink/10 bg-foam/70 p-3">
          {previewError ? (
            <span className="grid size-20 shrink-0 place-items-center rounded-xl bg-white font-mono text-[10px] uppercase tracking-wide text-faded">
              sem prévia
            </span>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl}
              alt="Prévia da figurinha"
              className="size-20 shrink-0 rounded-xl border border-ink/5 object-cover"
              onError={() => setPreviewError(true)}
            />
          )}
          <p className="text-sm text-faded">
            Tipo detectado:{" "}
            <strong className="font-semibold text-water-dark">
              {isGif ? "GIF" : "Imagem"}
            </strong>
            {previewError ? " — confira se a URL é direta." : ""}
          </p>
        </div>
      ) : null}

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
        {pending ? "Enviando…" : "Enviar figurinha"}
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
        // enviar a primeira figurinha já com a categoria pré-selecionada.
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
          placeholder="Ex.: Pior Figurinha"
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
