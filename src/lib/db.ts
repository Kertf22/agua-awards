import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Database } from "./types";
import { seedDatabase } from "./seed";

const dbPath = path.join(process.cwd(), "data", "db.json");

export async function readDatabase(): Promise<Database> {
  try {
    const raw = await readFile(dbPath, "utf-8");
    const parsed = JSON.parse(raw) as Database;
    if (!Array.isArray(parsed.categories) || !Array.isArray(parsed.nominees)) {
      throw new Error("db.json inválido");
    }
    return parsed;
  } catch {
    const seed = seedDatabase();
    await writeDatabase(seed);
    return seed;
  }
}

export async function writeDatabase(db: Database): Promise<void> {
  await mkdir(path.dirname(dbPath), { recursive: true });
  await writeFile(dbPath, `${JSON.stringify(db, null, 2)}\n`, "utf-8");
}

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function uniqueSlug(base: string, taken: string[]): string {
  const stem = base || "categoria";
  if (!taken.includes(stem)) return stem;
  let n = 2;
  while (taken.includes(`${stem}-${n}`)) n += 1;
  return `${stem}-${n}`;
}

export function detectKind(imageUrl: string): "gif" | "image" {
  try {
    const pathname = new URL(imageUrl).pathname.toLowerCase();
    return pathname.endsWith(".gif") ? "gif" : "image";
  } catch {
    return "image";
  }
}

/** Ordena por votos (desempate: mais antiga primeiro). Não muta o array. */
export function rankNominees<T extends { votes: number; createdAt: string }>(
  nominees: T[],
): T[] {
  return [...nominees].sort(
    (a, b) => b.votes - a.votes || a.createdAt.localeCompare(b.createdAt),
  );
}
