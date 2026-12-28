import { isAdmin } from "@/lib/admin";
import { readDatabaseWithResults } from "@/lib/db";
import { storedNarrations } from "@/lib/narration";
import { buildWrapped, narrationClips, narrationHash } from "@/lib/wrapped";
import { wrappedDemo } from "@/lib/wrapped-demo";

/**
 * The season's slides, for administrators only (null otherwise), even before the reveal.
 * The demo exists only in development.
 */
export async function loadWrapped(demo: boolean) {
  if (demo) {
    if (process.env.NODE_ENV !== "development") return { slides: null, resultsAt: null };
    const { categories, nominees } = wrappedDemo();
    return { slides: buildWrapped(categories, nominees), resultsAt: null };
  }
  if (!(await isAdmin())) return { slides: null, resultsAt: null };
  const db = await readDatabaseWithResults();
  return { slides: buildWrapped(db.categories, db.nominees), resultsAt: db.resultsAt };
}

/** Which narrator clips the current categories and results need, and which are still missing. */
export async function narrationStatus() {
  const { slides } = await loadWrapped(false);
  const clips = narrationClips(slides ?? []);
  const stored = await storedNarrations(clips);
  const missing = clips.map((c) => narrationHash(c.text)).filter((hash) => !stored.has(hash));
  return { total: clips.length, missing, clips, stored };
}
