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
          <h1 className="font-display text-3xl font-semibold leading-[1.06] tracking-[-0.02em] sm:text-5xl">
            Enviar indicação
          </h1>
        </div>
      </section>

      {hasCategories ? (
        <div className="mt-8 ">
          <section className="rounded-[28px] border border-ink/10 bg-card p-6 sm:p-8">
            <SubmitNomineeForm
              categories={db.categories}
              defaultCategoryId={preselected?.id}
            />
          </section>


        </div>
      ) : (
        <section className="mt-8 rounded-[28px] border border-dashed border-water/40 bg-card px-6 py-14 text-center">
          <Droplet className="mx-auto size-9 text-water" />
          <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight">
            Primeiro, crie uma categoria
          </h2>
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
