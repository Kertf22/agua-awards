import Link from "next/link";
import { Droplet } from "@/components/Droplet";
import { SubmitNomineeForm } from "@/components/EnviarForms";
import { readDatabase } from "@/lib/db";

export const instant = false;

export default async function EnviarPage({
  searchParams,
}: PageProps<"/enviar">) {
  const db = await readDatabase();
  const { categoria } = await searchParams;
  const wantedSlug = typeof categoria === "string" ? categoria : undefined;
  const preselected = wantedSlug
    ? db.categories.find((c) => c.slug === wantedSlug)
    : undefined;
  const hasCategories = db.categories.length > 0;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-5 sm:px-6 sm:pt-6">
      <section className="reveal relative overflow-hidden rounded-[32px] bg-abyss text-foam">
        <div aria-hidden className="hero-water absolute inset-0" />
        <Droplet
          aria-hidden
          className="pointer-events-none absolute -right-8 -top-8 size-56 rotate-12 text-aqua/10 sm:size-72"
        />
        <div className="relative px-6 py-10 sm:px-10 sm:py-12">
          <p className="flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-aqua">
            <Droplet className="size-3.5" />
            Participe · Indicações
          </p>
          <h1 className="mt-4 font-display text-3xl font-semibold leading-[1.06] tracking-[-0.02em] sm:text-5xl">
            Enviar indicação
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-foam/75 sm:text-lg">
            Indique uma frase, pessoa, figurinha ou qualquer outra coisa e escolha a categoria.
            Sem login — nesta temporada, a única regra é o bom gosto (ou a
            falta dele).
          </p>
        </div>
      </section>

      {hasCategories ? (
        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="rounded-[28px] border border-ink/10 bg-card p-6 sm:p-8">
            <h2 className="flex items-center gap-2.5 font-display text-xl font-semibold tracking-tight">
              <Droplet className="size-5 text-water" />
              Nova indicação
            </h2>
            <p className="mb-6 mt-1.5 text-sm leading-relaxed text-faded">
              Preencha o nome ou a frase e adicione uma imagem ou GIF se quiser.
            </p>
            <SubmitNomineeForm
              categories={db.categories}
              defaultCategoryId={preselected?.id}
            />
          </section>

          <aside className="flex flex-col gap-4">
            <div className="rounded-[28px] border border-ink/10 bg-card p-6">
              <p className="flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-water-dark">
                <Droplet className="size-3" />
                Categoria
              </p>
              <p className="mt-3 text-sm leading-relaxed text-faded">
                Toda indicação disputa dentro de uma categoria. Se a ideal
                ainda não existe, crie primeiro — depois é só voltar aqui.
              </p>
              <Link
                href="/categorias/nova"
                className="mt-4 inline-flex items-center gap-2 rounded-full border border-ink/20 px-4 py-2 text-sm font-semibold text-ink transition hover:border-water hover:text-water-dark"
              >
                + Nova categoria
              </Link>
            </div>
          </aside>
        </div>
      ) : (
        <section className="mt-8 rounded-[28px] border border-dashed border-water/40 bg-card px-6 py-14 text-center">
          <Droplet className="mx-auto size-9 text-water" />
          <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight">
            Primeiro, crie uma categoria
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-faded">
            Toda indicação entra em uma categoria. Crie a primeira e volte aqui
            pra enviar as indicações.
          </p>
          <Link
            href="/categorias/nova"
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-abyss px-6 py-3 text-sm font-semibold text-foam transition hover:bg-water-dark"
          >
            <Droplet className="size-4 text-aqua" />
            Criar categoria
          </Link>
        </section>
      )}
    </div>
  );
}
