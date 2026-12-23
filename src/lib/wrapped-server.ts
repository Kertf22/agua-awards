import { isAdmin } from "@/lib/admin";
import { readDatabaseWithResults } from "@/lib/db";
import { buildWrapped } from "@/lib/wrapped";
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
