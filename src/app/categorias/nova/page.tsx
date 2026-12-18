import Link from "next/link";
import { Droplet } from "@/components/Droplet";
import { CreateCategoryForm } from "@/components/EnviarForms";

export const instant = false;

export default function NovaCategoriaPage() {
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
            Participe · Categorias
          </p>
          <h1 className="mt-4 font-display text-3xl font-semibold leading-[1.06] tracking-[-0.02em] sm:text-5xl">
            Nova categoria
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-foam/75 sm:text-lg">
            Primeiro a categoria, depois as figurinhas. Dê um nome à disputa —
            o próximo passo é enviar as concorrentes.
          </p>
        </div>
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="rounded-[28px] border border-ink/10 bg-card p-6 sm:p-8">
          <h2 className="flex items-center gap-2.5 font-display text-xl font-semibold tracking-tight">
            <Droplet className="size-5 text-water" />
            Dados da categoria
          </h2>
          <p className="mb-6 mt-1.5 text-sm leading-relaxed text-faded">
            Nome, emoji e uma descrição curta. O endereço da categoria é
            gerado automaticamente a partir do nome.
          </p>
          <CreateCategoryForm />
        </section>

        <aside className="flex flex-col gap-4">
          <div className="rounded-[28px] border border-ink/10 bg-card p-6">
            <p className="flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-water-dark">
              <Droplet className="size-3" />
              Como funciona
            </p>
            <ol className="mt-4 space-y-3 text-sm leading-relaxed text-faded">
              <li className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-abyss font-mono text-[11px] text-aqua">
                  1
                </span>
                Crie a categoria aqui.
              </li>
              <li className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-abyss font-mono text-[11px] text-aqua">
                  2
                </span>
                Envie figurinhas ou GIFs pra ela.
              </li>
              <li className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-abyss font-mono text-[11px] text-aqua">
                  3
                </span>
                Divulgue e acompanhe o ranking.
              </li>
            </ol>
          </div>

          <div className="rounded-[28px] border border-ink/10 bg-foam p-6 text-sm leading-relaxed text-faded">
            Já tem uma categoria?{" "}
            <Link
              href="/enviar"
              className="font-semibold text-water-dark underline underline-offset-4 transition hover:text-water"
            >
              Enviar figurinha →
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
