"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import {
  applyVote,
  detectKind,
  getCategoryById,
  getNomineeById,
  insertCategory,
  insertNominee,
  listCategorySlugs,
  slugify,
  uniqueSlug,
} from "@/lib/db";
import { readVoteMap, saveVoteMap } from "@/lib/votes";

export type ActionResult =
  | { ok: true; message: string }
  | { ok: false; message: string };

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

/**
 * 1 voto por categoria (cookie). Votar em outra figurinha da mesma
 * categoria move o voto no Postgres (transação em applyVote).
 * Chamar via onClick a partir de um Client Component.
 */
export async function voteForNominee(
  nomineeId: string,
): Promise<ActionResult> {
  const nominee = await getNomineeById(nomineeId);
  if (!nominee) return { ok: false, message: "Figurinha não encontrada." };

  const votes = await readVoteMap();
  const previousId = votes[nominee.categoryId] ?? null;

  if (previousId === nomineeId) {
    return { ok: false, message: "Você já votou nesta figurinha." };
  }

  const applied = await applyVote({
    nomineeId,
    previousNomineeId: previousId,
  });
  if (!applied) return { ok: false, message: "Figurinha não encontrada." };

  votes[nominee.categoryId] = nomineeId;
  await saveVoteMap(votes);
  revalidatePath("/", "layout");

  return { ok: true, message: "Voto registrado!" };
}

export async function createNominee(formData: FormData): Promise<ActionResult> {
  const title = text(formData, "title");
  const author = text(formData, "author") || "Anônimo";
  const imageUrl = text(formData, "imageUrl");
  const categoryId = text(formData, "categoryId");

  if (title.length < 2) return { ok: false, message: "Dê um nome à figurinha." };
  if (!categoryId) return { ok: false, message: "Escolha uma categoria." };

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(imageUrl);
    if (!["http:", "https:"].includes(parsedUrl.protocol)) throw new Error();
  } catch {
    return {
      ok: false,
      message: "Cole uma URL válida de imagem ou GIF (http/https).",
    };
  }

  const category = await getCategoryById(categoryId);
  if (!category) return { ok: false, message: "Categoria não encontrada." };

  await insertNominee({
    id: randomUUID(),
    categoryId,
    title: title.slice(0, 80),
    author: author.slice(0, 40),
    imageUrl,
    kind: detectKind(imageUrl),
    votes: 0,
    createdAt: new Date().toISOString(),
  });
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: `“${title}” entrou em ${category.name}. Agora é só pedir votos!`,
  };
}

export async function createCategory(
  formData: FormData,
): Promise<ActionResult> {
  const name = text(formData, "name");
  const description = text(formData, "description");
  const emoji = text(formData, "emoji") || "🏆";

  if (name.length < 3) {
    return { ok: false, message: "O nome da categoria precisa de 3+ letras." };
  }

  const slug = uniqueSlug(slugify(name), await listCategorySlugs());

  await insertCategory({
    id: randomUUID(),
    slug,
    name: name.slice(0, 60),
    description: description.slice(0, 200),
    emoji: emoji.slice(0, 8),
    createdAt: new Date().toISOString(),
  });
  revalidatePath("/", "layout");
  return { ok: true, message: `Categoria “${name}” criada!` };
}
