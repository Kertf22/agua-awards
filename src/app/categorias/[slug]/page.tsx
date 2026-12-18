import { notFound, redirect } from "next/navigation";
import { readDatabase } from "@/lib/db";

export const instant = false;

export default async function CategoryPage({ params }: PageProps<"/categorias/[slug]">) {
  const { slug } = await params;
  const db = await readDatabase();
  if (!db.categories.some((category) => category.slug === slug)) notFound();

  const encodedSlug = encodeURIComponent(slug);
  redirect(`/?categoria=${encodedSlug}#categoria-${encodedSlug}`);
}
