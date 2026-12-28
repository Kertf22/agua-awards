"use server";
import { requireAdmin } from "@/lib/admin";
import { narrate } from "@/lib/narration";
import { narrationHash } from "@/lib/wrapped";
import { narrationStatus } from "@/lib/wrapped-server";

/**
 * Generates the given missing narrator clips of the current Wrapped. The page calls this a
 * few clips at a time, so each request stays short and progress shows as it goes.
 */
export async function syncNarrations(hashes: string[]): Promise<{ done: number; error?: string }> {
  await requireAdmin();
  if (!process.env.ELEVENLABS_API_KEY) return { done: 0, error: "Configure ELEVENLABS_API_KEY no servidor." };
  const { clips } = await narrationStatus();
  const wanted = clips.filter((c) => hashes.slice(0, 4).includes(narrationHash(c.text)));
  const results = await Promise.allSettled(wanted.map((c) => narrate(c.text, c.timed)));
  const failure = results.find((r) => r.status === "rejected");
  if (failure) console.error(failure.reason);
  return {
    done: results.filter((r) => r.status === "fulfilled").length,
    error: failure ? String(failure.reason instanceof Error ? failure.reason.message : failure.reason).slice(0, 200) : undefined,
  };
}
