import { cleanCategoryName } from "../../src/lib/participation.ts";

type Category = { id: string; name: string; slug: string };

function distance(a: string, b: string) {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row.push(Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + Number(a[i - 1] !== b[j - 1])));
    }
    previous = row;
  }
  return previous[b.length];
}

// Compare whole names and contiguous words, so "chico" and "premio chco" both work.
function similarity(key: string, name: string) {
  const words = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
  let best = 0;
  for (let i = 0; i < words.length; i++) {
    let chunk = "";
    for (let j = i; j < words.length; j++) {
      chunk += words[j];
      if (chunk.length > key.length / 0.75) break;
      if (chunk.length < key.length * 0.75) continue;
      const score = 1 - distance(key, chunk) / Math.max(key.length, chunk.length);
      best = Math.max(best, score);
    }
  }
  return best;
}

export function matchCategory<T extends Category>(season: T[], requested: string, quoted: boolean) {
  const key = cleanCategoryName(requested);
  if (!quoted && /^#?\d+$/u.test(requested)) {
    return { category: season[Number(requested.replace("#", "")) - 1], suggestions: [] };
  }
  const names = season.filter(item => cleanCategoryName(item.name) === key);
  const exact = names.length ? names : season.filter(item => cleanCategoryName(item.slug) === key);
  if (exact.length === 1) return { category: exact[0], suggestions: [] };
  const suggestions = exact.length ? exact : key.length < 3 ? [] : season
    .map(item => ({ item, score: similarity(key, item.name) }))
    .filter(row => row.score >= 0.75)
    .sort((a, b) => b.score - a.score)
    .map(row => row.item);
  return { category: undefined, suggestions: suggestions.slice(0, 3) };
}
