"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { UTApi } from "uploadthing/server";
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
import { MAX_NOMINEE_IMAGE_UPLOAD_BYTES } from "@/lib/types";
import { readVoteMap, saveVoteMap } from "@/lib/votes";

export type ActionResult =
  // `slug` é o slug da categoria criada (createCategory) ou da categoria
  // da indicação enviada (createNominee) — usado para o link "Ver categoria".
  | { ok: true; message: string; slug?: string }
  | { ok: false; message: string };

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

/** Tipos de imagem aceitos no upload: figurinha do WhatsApp vem como .webp. */
const ACCEPTED_NOMINEE_IMAGE_MIME_TYPES = new Set([
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/svg+xml",
  "image/webp",
]);

/** Extensão -> mime, para quando o navegador não informa o tipo do arquivo. */
const NOMINEE_IMAGE_MIME_BY_FILE_EXTENSION: Record<string, string> = {
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

/**
 * Resolve o mime de um upload de figurinha pelo tipo informado ou pela
 * extensão do nome do arquivo. Retorna null se o formato não é aceito.
 */
function resolveNomineeImageMimeType(file: File): string | null {
  if (ACCEPTED_NOMINEE_IMAGE_MIME_TYPES.has(file.type)) return file.type;
  const dotIndex = file.name.lastIndexOf(".");
  if (dotIndex < 0) return null;
  return NOMINEE_IMAGE_MIME_BY_FILE_EXTENSION[file.name.slice(dotIndex).toLowerCase()] ?? null;
}

/**
 * Envia o arquivo ao UploadThing e retorna sua URL pública.
 * Retorna a mensagem de erro, ou null quando o upload foi aceito.
 */
async function nomineeImageDataUrlFromUpload(
  file: File,
): Promise<{ imageDataUrl: string } | { errorMessage: string }> {
  if (file.size > MAX_NOMINEE_IMAGE_UPLOAD_BYTES) {
    return {
      errorMessage:
        "Arquivo muito grande: máximo de 4 MB. Figurinhas do WhatsApp (.webp) costumam ter menos de 300 KB.",
    };
  }
  const mimeType = resolveNomineeImageMimeType(file);
  if (!mimeType) {
    return {
      errorMessage:
        "Formato não aceito. Envie .webp (figurinha do WhatsApp), .gif, .png, .jpg, .svg ou .avif.",
    };
  }
  try {
    const result = await new UTApi().uploadFiles(file);
    if (result.error || !result.data) throw new Error("Upload failed");
    return { imageDataUrl: result.data.ufsUrl };
  } catch {
    return { errorMessage: "Não foi possível enviar o arquivo. Tente novamente." };
  }
}

/**
 * 1 voto por categoria (cookie). Votar em outra indicação da mesma
 * categoria move o voto no Postgres (transação em applyVote).
 * Chamar via onClick a partir de um Client Component.
 */
export async function voteForNominee(
  nomineeId: string,
): Promise<ActionResult> {
  const nominee = await getNomineeById(nomineeId);
  if (!nominee) return { ok: false, message: "Indicação não encontrada." };

  const votes = await readVoteMap();
  const previousId = votes[nominee.categoryId] ?? null;

  if (previousId === nomineeId) {
    return { ok: false, message: "Você já votou nesta indicação." };
  }

  const applied = await applyVote({
    nomineeId,
    previousNomineeId: previousId,
  });
  if (!applied) return { ok: false, message: "Indicação não encontrada." };

  votes[nominee.categoryId] = nomineeId;
  await saveVoteMap(votes);
  revalidatePath("/", "layout");

  return { ok: true, message: "Voto registrado!" };
}

export async function createNominee(formData: FormData): Promise<ActionResult> {
  const title = text(formData, "title");
  const author = text(formData, "author") || "Anônimo";
  let imageUrl = text(formData, "imageUrl");
  const categoryId = text(formData, "categoryId");

  if (title.length < 2) return { ok: false, message: "Informe o nome ou a frase da indicação." };
  if (title.length > 280) return { ok: false, message: "Use até 280 caracteres na indicação." };
  if (!categoryId) return { ok: false, message: "Escolha uma categoria." };

  const category = await getCategoryById(categoryId);
  if (!category) return { ok: false, message: "Categoria não encontrada." };

  // O arquivo tem prioridade sobre a URL.
  const uploadedStickerFile = formData.get("stickerFile");
  if (uploadedStickerFile instanceof File && uploadedStickerFile.size > 0) {
    const uploadResult = await nomineeImageDataUrlFromUpload(uploadedStickerFile);
    if ("errorMessage" in uploadResult) {
      return { ok: false, message: uploadResult.errorMessage };
    }
    imageUrl = uploadResult.imageDataUrl;
  } else if (imageUrl) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(imageUrl);
      if (!["http:", "https:"].includes(parsedUrl.protocol)) throw new Error();
    } catch {
      return {
        ok: false,
        message:
          "Use uma URL de imagem que comece com http:// ou https://.",
      };
    }
  }

  await insertNominee({
    id: randomUUID(),
    categoryId,
    title,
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
    slug: category.slug,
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

  // "nova" é a rota fixa /categorias/nova (criar categoria): uma categoria
  // chamada "Nova" vira "nova-2" para não ficar escondida atrás dela.
  const RESERVED_CATEGORY_SLUGS = ["nova"];
  const slug = uniqueSlug(slugify(name), [
    ...(await listCategorySlugs()),
    ...RESERVED_CATEGORY_SLUGS,
  ]);

  await insertCategory({
    id: randomUUID(),
    slug,
    name: name.slice(0, 60),
    description: description.slice(0, 200),
    emoji: emoji.slice(0, 8),
    createdAt: new Date().toISOString(),
  });
  revalidatePath("/", "layout");
  return { ok: true, message: `Categoria “${name}” criada!`, slug };
}
