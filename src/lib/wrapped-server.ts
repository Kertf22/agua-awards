import { isAdmin } from "@/lib/admin";
import { currentUser } from "@/lib/user";
import { readDatabase, readDatabaseWithResults } from "@/lib/db";
import { storedNarrations } from "@/lib/narration";
import { buildWrapped, narrationClips, narrationHash } from "@/lib/wrapped";
import { wrappedDemo } from "@/lib/wrapped-demo";

/** The narration endpoint follows the same access rules as the player. */
export async function loadWrapped(mode: "demo" | "admin" | "participant" | "narration") {
  if (mode === "demo") {
    if (process.env.NODE_ENV !== "development") return null;
    const { categories, nominees } = wrappedDemo();
    return buildWrapped(categories, nominees);
  }
  if (mode !== "participant" && await isAdmin()) {
    const db = await readDatabaseWithResults();
    return buildWrapped(db.categories, db.nominees);
  }
  if (mode === "admin" || !(await currentUser())) return null;
  const db = await readDatabase();
  return db.resultsVisible ? buildWrapped(db.categories, db.nominees) : null;
}

/** Which narrator clips the current categories and results need, and which are still missing. */
export async function narrationStatus() {
  const slides = await loadWrapped("admin");
  const clips = narrationClips(slides ?? []);
  const stored = await storedNarrations(clips);
  const missing = clips.map((c) => narrationHash(c.text)).filter((hash) => !stored.has(hash));
  return { total: clips.length, missing, clips, stored };
}
