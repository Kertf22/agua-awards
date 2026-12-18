import { CreateCategoryForm } from "@/components/EnviarForms";

export const instant = false;

export default function NovaCategoriaPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-5 sm:px-6 sm:pt-6">
      <section className="page-heading">
        <h1 className="page-title">
          Nova categoria
        </h1>
      </section>

      <div className="mt-8 ">
        <section className="rounded-lg bg-card p-6 sm:p-8">
          <CreateCategoryForm />
        </section>


      </div>
    </div>
  );
}
