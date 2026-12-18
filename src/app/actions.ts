"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { UTApi } from "uploadthing/server";
import {
  applyVote,
  detectKind,
  getCategoryById,
  insertCategory,
  insertNominee,
  listCategorySlugs,
  slugify,
  uniqueSlug,
} from "@/lib/db";
import { MAX_NOMINEE_IMAGE_UPLOAD_BYTES } from "@/lib/types";
import { currentUser } from "@/lib/user";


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
  const user = await currentUser();
  if (!user) return { ok: false, message: "Informe seu nome para entrar." };
  const applied = await applyVote(nomineeId, user.id);
  if (applied === "missing") return { ok: false, message: "Indicação não encontrada." };
  if (applied === "same") return { ok: false, message: "Você já votou nesta indicação." };
  revalidatePath("/", "layout");

  return { ok: true, message: "Voto registrado!" };
}

export async function createNominee(formData: FormData): Promise<ActionResult> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Informe seu nome para entrar." };
  const categoryId = text(formData, "categoryId");
  if (!categoryId) return { ok: false, message: "Escolha uma categoria." };

  const category = await getCategoryById(categoryId);
  if (!category) return { ok: false, message: "Categoria não encontrada." };

  const isImage = category.nomineeType === "image";
  const title = text(formData, "title");
  const saidBy = isImage ? undefined : text(formData, "saidBy") || user.name;
  if (saidBy && saidBy.length > 60) {
    return { ok: false, message: "Use até 60 caracteres em Dita por." };
  }
  let imageUrl = "";

  if (isImage) {
    const file = formData.get("stickerFile");
    if (!(file instanceof File) || file.size === 0) {
      return { ok: false, message: "Esta categoria exige uma imagem ou GIF." };
    }
    const upload = await nomineeImageDataUrlFromUpload(file);
    if ("errorMessage" in upload) return { ok: false, message: upload.errorMessage };
    imageUrl = upload.imageDataUrl;
  } else {
    if (title.length < 2) return { ok: false, message: "Informe o nome ou a frase da indicação." };
    if (title.length > 280) return { ok: false, message: "Use até 280 caracteres na indicação." };
  }

  const kind = detectKind(imageUrl);
  const nomineeTitle = isImage ? (kind === "gif" ? "GIF" : "Imagem") : title;

  const inserted = await insertNominee({
    id: randomUUID(),
    categoryId,
    title: nomineeTitle,
    author: user.name,
    saidBy,
    imageUrl,
    kind,
    votes: 0,
    createdAt: new Date().toISOString(),
  }, user.id, category.nomineeType);
  if (!inserted) return { ok: false, message: "A categoria mudou. Atualize a página e tente novamente." };
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: `“${nomineeTitle}” entrou em ${category.name}.`,
    slug: category.slug,
  };
}

export async function createCategory(
  formData: FormData,
): Promise<ActionResult> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Informe seu nome para entrar." };
  const name = text(formData, "name");
  const description = text(formData, "description");
  const emoji = text(formData, "emoji") || "🏆";
  const nomineeType = text(formData, "nomineeType");
  if (nomineeType !== "text" && nomineeType !== "image") {
    return { ok: false, message: "Escolha o tipo de indicação da categoria." };
  }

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
    nomineeType,
    createdAt: new Date().toISOString(),
  }, user.id);
  revalidatePath("/", "layout");
  return { ok: true, message: `Categoria “${name}” criada!`, slug };
}
