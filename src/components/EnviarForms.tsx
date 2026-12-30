"use client";
import { nomineeLabels, nomineeTypes } from "@/lib/types";

import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createCategory, createNominee } from "@/app/actions";
import type { Category } from "@/lib/types";
import { Droplet } from "./Droplet";

const inputClass =
  "w-full rounded-lg bg-foam/60 px-3.5 py-2.5 text-base text-ink sm:text-sm transition focus:border-water focus:bg-white ";
const labelClass = "mb-1.5 block text-sm font-semibold text-ink";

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
  onSuccess,
}: {
  categories: Category[];
  /** Pré-seleciona a categoria (ex.: veio de /enviar?categoria=slug). */
  defaultCategoryId?: string;
  onSuccess?: () => void;
}) {
  const id = useId();
  const initialCategoryId = defaultCategoryId ?? (categories.length === 1 ? categories[0].id : "");
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const selectedCategory = categories.length === 1 ? categories[0] : categories.find((category) => category.id === categoryId);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview);
  }, [preview]);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<string | null>(null);
  const [resultHref, setResultHref] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useLayoutEffect(() => {
    const form = formRef.current;
    return () => {
      form?.reset();
      setResult(null);
      setResultHref(null);
    };
  }, []);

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
        setPreview(null);
        setCategoryId(initialCategoryId);
        onSuccess?.();
      }
    });
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4">
      {categories.length === 1 ? (
        <input type="hidden" name="categoryId" value={categories[0].id} />
      ) : (
        <div>
          <label htmlFor={id + "-categoryId"} className={labelClass}>Categoria *</label>
          <select
            id={id + "-categoryId"}
            name="categoryId"
            required
            value={categoryId}
            className={inputClass}
            onChange={(event) => {
              setCategoryId(event.currentTarget.value);
              setPreview(null);
            }}
          >
            <option value="" disabled>Escolha uma categoria…</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </div>
      )}
      {selectedCategory?.nomineeType === "audio" && (
        <p className="text-sm text-ink">Envie o áudio no grupo do WhatsApp. Responda ao áudio com <code>!agua indicar “{selectedCategory.name}” “Título”</code>.</p>
      )}
      {selectedCategory && selectedCategory.nomineeType !== "image" && selectedCategory.nomineeType !== "audio" && (
        <div className="space-y-4">
          <label htmlFor={id + "-title"} className={labelClass}>
            {selectedCategory.nomineeType === "person" ? "Nome da pessoa *" : selectedCategory.nomineeType === "phrase" ? "Frase *" : "Texto da indicação *"}
          </label>
          <input
            id={id + "-title"}
            name="title"
            required
            minLength={2}
            maxLength={280}
            placeholder={selectedCategory.nomineeType === "person" ? "Ex.: Marina" : "Ex.: Só mais cinco minutos"}
            className={inputClass}
          />
          {selectedCategory.nomineeType === "person" ? (
            <label className={labelClass}>Foto (opcional)
              <input type="file" name="stickerFile" accept="image/*" className={inputClass} />
            </label>
          ) : selectedCategory.nomineeType === "phrase" && <div>
            <label htmlFor={id + "-saidBy"} className={labelClass}>Dita por</label>
            <input
              id={id + "-saidBy"}
              name="saidBy"
              maxLength={60}
              placeholder="Nome da pessoa"
              aria-describedby={id + "-saidBy-help"}
              className={inputClass}
            />
            <p id={id + "-saidBy-help"} className="mt-1 text-xs text-faded">
              Deixe em branco se foi você.
            </p>
          </div>}
        </div>
      )}
      {selectedCategory?.nomineeType === "image" && (
        <div className="space-y-4">
          <div>
            <label htmlFor={id + "-image-description"} className={labelClass}>Descrição *</label>
            <input id={id + "-image-description"} name="title" required minLength={2} maxLength={280} placeholder="Descreva a imagem ou GIF" className={inputClass} />
          </div>
          <div>
          <div className="mb-1.5 flex items-center gap-2">
            <label htmlFor={id + "-stickerFile"} className="text-sm font-semibold text-ink">Imagem, figurinha ou GIF *</label>
            <details className="relative">
              <summary aria-label="Como pegar uma figurinha do WhatsApp" className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full border border-water text-xs font-bold text-water-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-water">i</summary>
              <div className="fixed inset-x-4 top-1/2 z-50 max-h-[80dvh] -translate-y-1/2 overflow-y-auto rounded-lg bg-white p-5 text-sm leading-relaxed text-ink shadow-lg sm:left-1/2 sm:right-auto sm:w-[28rem] sm:-translate-x-1/2">
                <h3 className="mb-3 text-base font-bold">Como pegar uma figurinha do WhatsApp</h3>
                <p className="font-semibold">Pelo computador</p>
                <ol className="mb-3 list-decimal space-y-1 pl-5">
                  <li>Abra o WhatsApp Web no navegador e encontre a figurinha na conversa.</li>
                  <li>Clique com o botão direito na figurinha e escolha a opção para salvar a imagem, se disponível.</li>
                  <li>Volte aqui, clique no campo de arquivo e selecione a imagem salva.</li>
                </ol>
                <p className="mb-3">A opção de salvar pode não aparecer. Nesse caso, tente o caminho para Android abaixo ou use uma captura de tela.</p>
                <p className="font-semibold">No Android</p>
                <p className="mb-3">No aplicativo de arquivos, procure em Armazenamento interno → Android → media → com.whatsapp → WhatsApp → Media → WhatsApp Stickers. Selecione o arquivo WebP da figurinha recebida. A pasta e os arquivos disponíveis podem variar conforme o aparelho.</p>
                <p className="font-semibold">No iPhone</p>
                <p>As figurinhas não ficam disponíveis em uma pasta acessível no app Arquivos. Se não conseguir salvá-las pelo WhatsApp Web, faça uma captura de tela e selecione a imagem aqui. A captura não preserva a animação nem a transparência.</p>
                <p className="mt-3 text-xs text-faded">Aceitamos arquivos WebP, GIF, PNG, JPG, SVG e AVIF de até 4 MB.</p>
              </div>
            </details>
          </div>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <input
                key={categoryId}
              id={id + "-stickerFile"}
                name="stickerFile"
                type="file"
                required
                accept=".webp,.gif,.png,.jpg,.jpeg,.svg,.avif,image/*"
                className={inputClass}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  setPreview(file ? URL.createObjectURL(file) : null);
                }}
              />
              <p className="mt-1.5 text-xs text-faded">Até 4 MB.</p>
            </div>
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Prévia da imagem ou GIF selecionado" className="size-16 shrink-0 bg-foam object-contain sm:size-24" />
            )}
          </div>
          </div>
        </div>
      )}

      {selectedCategory && <label className={labelClass}>Legenda (opcional)
        <input name="caption" maxLength={280} className={inputClass} />
      </label>}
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
        disabled={pending || !selectedCategory || selectedCategory.nomineeType === "audio"}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-water-dark px-6 py-3 text-sm font-semibold text-foam transition hover:bg-water-dark disabled:cursor-not-allowed"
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
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <p className="mb-4 text-sm text-faded">Espaços, acentos e pontuação não diferenciam nomes.</p>
        <label htmlFor="catName" className={labelClass}>
          Nome da categoria *
        </label>
        <input
          id="catName"
          name="name"
          required
          minLength={3}
          maxLength={60}
          placeholder="Ex.: Frase do Ano"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="catNomineeType" className={labelClass}>Tipo de indicação *</label>
        <select id="catNomineeType" name="nomineeType" aria-describedby="catTypeHelp" required defaultValue="" className={inputClass}>
          <option value="" disabled>Escolha um tipo…</option>
          {nomineeTypes.map(type => <option key={type} value={type}>{nomineeLabels[type]}</option>)}
        </select>
        <p id="catTypeHelp" className="mt-1 text-xs text-faded">
          Escolha <strong>Frase</strong> para informar quem disse a frase. <strong>Texto livre</strong> não tem esse campo.
        </p>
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
        className="w-full rounded-full border border-ink/20 px-6 py-3 text-sm font-semibold text-ink transition hover:border-water hover:text-water-dark disabled:cursor-wait"
      >
        {pending ? "Criando…" : "Criar categoria"}
      </button>
    </form>
  );
}
