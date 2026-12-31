import Link from "next/link";
import { redirect } from "next/navigation";
import { WrappedPlayer } from "@/components/wrapped/WrappedPlayer";
import { storedNarrations } from "@/lib/narration";
import { narrationClips, withNarration, wrappedSoundtrack } from "@/lib/wrapped";
import { loadWrapped } from "@/lib/wrapped-server";

export async function WrappedPresentation({ mode }: { mode: "admin" | "participant" }) {
  const backHref = mode === "admin" ? "/admin" : "/";
  const slides = await loadWrapped(mode);
  if (!slides) redirect(backHref);

  if (!slides.length || slides.every((s) => s.kind === "intro" || s.kind === "outro")) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12">
        <section className="page-heading">
          <h1 className="page-title">Ainda não há indicações para apresentar</h1>
          <Link href={backHref} className="mt-6 inline-block font-semibold text-water-dark underline">Voltar</Link>
        </section>
      </div>
    );
  }

  // Only clips synced from the admin page play; the rest fall back to captions.
  const stored = await storedNarrations(narrationClips(slides));
  return <WrappedPlayer backHref={backHref} soundtrack={wrappedSoundtrack()} slides={withNarration(slides, false, stored)} />;
}
