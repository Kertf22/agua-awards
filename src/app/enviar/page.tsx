import { readDatabase } from "@/lib/db";
import { CreateCategoryForm, SubmitNomineeForm } from "@/components/EnviarForms";

export const instant = false;

export default async function EnviarPage() {
  const db = await readDatabase();

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <header className="pop-in py-10">
        <p className="text-sm font-bold uppercase tracking-[0.25em] text-aqua">
          ✍️ Participe
        </p>
        <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
          Enviar figurinha
        </h1>
        <p className="mt-3 max-w-2xl text-lg text-cream/70">
          Mande seu GIF ou imagem, escolha a categoria e torça pelos votos.
          Sem login — nesta v1, a única regra é o bom gosto (ou a falta dele).
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-white/10 bg-card p-6">
          <h2 className="font-display text-2xl font-extrabold">🖼️ Nova figurinha</h2>
          <p className="mb-5 mt-1 text-sm text-cream/60">
            Imagem ou GIF por URL direta.
          </p>
          <SubmitNomineeForm categories={db.categories} />
        </section>

        <section className="rounded-3xl border border-white/10 bg-card p-6 lg:self-start">
          <h2 className="font-display text-2xl font-extrabold">🏆 Nova categoria</h2>
          <p className="mb-5 mt-1 text-sm text-cream/60">
            Invente a próxima categoria do Água Awards — depois é só enviar
            figurinhas pra ela acima.
          </p>
          <CreateCategoryForm />
        </section>
      </div>
    </div>
  );
}
