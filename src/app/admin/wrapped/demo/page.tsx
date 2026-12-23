import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WrappedPlayer } from "@/components/wrapped/WrappedPlayer";
import { after, connection } from "next/server";
import { warmNarrations } from "@/lib/narration";
import { spokenClips, withNarration, wrappedSoundtrack } from "@/lib/wrapped";
import { loadWrapped } from "@/lib/wrapped-server";

export const instant = false;

export const metadata: Metadata = { title: "Água Awards Wrapped — demonstração" };

/** Development-only preview with fictional data; no login. */
export default async function WrappedDemoPage() {
  // Fictional data needs no cookies, so wait for the request explicitly: after() reads the clock.
  await connection();
  const { slides } = await loadWrapped(true);
  if (!slides) notFound();
  // Start generating the narrator voice while the start screen is up.
  after(() => warmNarrations(spokenClips(slides)));
  return <WrappedPlayer soundtrack={wrappedSoundtrack()} slides={withNarration(slides, true)} />;
}
