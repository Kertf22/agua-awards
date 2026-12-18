import { Droplet } from "@/components/Droplet";
import { CreateCategoryForm } from "@/components/EnviarForms";

export const instant = false;

export default function NovaCategoriaPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-5 sm:px-6 sm:pt-6">
      <section className="relative overflow-hidden rounded-lg border border-abyss bg-abyss text-foam">
        <div aria-hidden className="hero-water absolute inset-0" />
        <Droplet
          aria-hidden
          className="pointer-events-none absolute -right-8 -top-8 size-56 rotate-12 text-aqua/10 sm:size-72"
        />
        <div className="relative px-6 py-10 sm:px-10 sm:py-12">
          <h1 className="font-display text-3xl font-semibold leading-[1.06] tracking-[-0.02em] sm:text-5xl">
            Nova categoria
          </h1>
        </div>
      </section>

      <div className="mt-8 ">
        <section className="rounded-lg border border-ink/15 bg-card p-6 sm:p-8">
          <CreateCategoryForm />
        </section>


      </div>
    </div>
  );
}
