import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WrappedPlayer } from "@/components/wrapped/WrappedPlayer";
import { after } from "next/server";
import { warmNarrations } from "@/lib/narration";
import { spokenClips, withNarration, wrappedSoundtrack } from "@/lib/wrapped";
import { loadWrapped } from "@/lib/wrapped-server";

export const instant = false;

export const metadata: Metadata = { title: "Água Awards Wrapped" };

export default async function WrappedPage() {
  const { slides } = await loadWrapped(false);
  if (!slides) redirect("/admin");

  if (!slides.length || slides.every((s) => s.kind === "intro" || s.kind === "outro")) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12">
        <section className="page-heading">
          <h1 className="page-title">Ainda não há indicações para apresentar</h1>
          <Link href="/admin" className="mt-6 inline-block font-semibold text-water-dark underline">Voltar à administração</Link>
        </section>
      </div>
    );
  }

  // Start generating the narrator voice while the start screen is up.
  after(() => warmNarrations(spokenClips(slides)));
  return <WrappedPlayer soundtrack={wrappedSoundtrack()} slides={withNarration(slides)} />;
}
