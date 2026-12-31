import { redirect } from "next/navigation";
import { RefreshAtClose } from "@/components/RefreshAtClose";
import Link from "next/link";
import { Droplet } from "@/components/Droplet";
import { SubmitNomineeForm } from "@/components/EnviarForms";
import { findCategory } from "@/lib/participation";
import { readDatabase } from "@/lib/db";

export const instant = false;

export default async function EnviarPage({
  searchParams,
}: PageProps<"/enviar">) {
  const db = await readDatabase();
  if (db.resultsVisible) redirect("/");
  const { categoria } = await searchParams;
  const wantedSlug = typeof categoria === "string" ? categoria : undefined;
  const preselected = findCategory(db.categories, wantedSlug);
  const hasCategories = db.categories.length > 0;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-5 sm:px-6 sm:pt-6">
      {db.resultsAt && <RefreshAtClose deadline={db.resultsAt.getTime()} />}
      <section className="page-heading">
        <h1 className="page-title">
          Enviar indicação
        </h1>
      </section>

      {hasCategories ? (
        <div className="mt-8 ">
          <section className="rounded-lg bg-card p-6 sm:p-8">
            <SubmitNomineeForm
              categories={db.categories}
              defaultCategoryId={preselected?.id}
            />
          </section>


        </div>
      ) : (
        <section className="mt-8 rounded-lg bg-card px-6 py-14 text-center">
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
