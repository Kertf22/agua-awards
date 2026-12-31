"use server";
import { isNomineeType } from "@/lib/types";

import { cleanCategoryName, participationError, submissionsClosed } from "@/lib/participation";
import { notifyChange } from "@/lib/notify-change";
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
): Promise<{ imageDataUrl: string; fileKey: string } | { errorMessage: string }> {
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
    return { imageDataUrl: result.data.ufsUrl, fileKey: result.data.key };
  } catch {
    return { errorMessage: "Não foi possível enviar o arquivo. Tente novamente." };
  }
}

/**
 * Zero remove a indicação do pódio.
 * Chamar via onClick a partir de um Client Component.
 */
export async function voteForNominee(
  nomineeId: string,
  score: number,
): Promise<ActionResult> {
  if (!Number.isInteger(score) || score < 0 || score > 3) return { ok: false, message: "Posição inválida." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Informe seu nome para entrar." };
  const applied = await applyVote(nomineeId, user.id, score);
  if (applied === "closed") return { ok: false, message: "Votação encerrada." };
  if (applied === "missing") return { ok: false, message: "Indicação não encontrada." };
  notifyChange();

  return { ok: true, message: score ? "Pódio atualizado!" : "Voto removido." };
}

async function discardUpload(key: string) {
  try { await new UTApi().deleteFiles(key); }
  catch { console.error("Falha ao remover upload de indicação rejeitada."); }
}

export async function createNominee(formData: FormData): Promise<ActionResult> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Informe seu nome para entrar." };
  const categoryId = text(formData, "categoryId");
  if (!categoryId) return { ok: false, message: "Escolha uma categoria." };

  const category = await getCategoryById(categoryId);
  if (!category) return { ok: false, message: "Categoria não encontrada." };

  if (category.closed) return { ok: false, message: submissionsClosed };
  if (category.nomineeType === "audio") return { ok: false, message: "Envie o áudio pelo WhatsApp e responda com !agua indicar." };
  const isImage = category.nomineeType === "image";
  const title = text(formData, "title");
  const caption = text(formData, "caption");
  if (caption.length > 280) return { ok: false, message: "Use até 280 caracteres na legenda." };
  const saidBy = category.nomineeType !== "phrase" ? undefined : text(formData, "saidBy") || user.name;
  if (saidBy && saidBy.length > 60) {
    return { ok: false, message: "Use até 60 caracteres em Dita por." };
  }
  if (title.length < 2) return { ok: false, message: isImage ? "Informe uma descrição para a imagem ou GIF." : "Informe o nome ou a frase da indicação." };
  if (title.length > 280) return { ok: false, message: "Use até 280 caracteres na indicação." };
  let imageUrl = "";
  let uploadedKey: string | undefined;

  const file = formData.get("stickerFile");
  if (isImage || (category.nomineeType === "person" && file instanceof File && file.size)) {
    if (!(file instanceof File) || file.size === 0) {
      return { ok: false, message: "Esta categoria exige uma imagem ou GIF." };
    }
    const upload = await nomineeImageDataUrlFromUpload(file);
    if ("errorMessage" in upload) return { ok: false, message: upload.errorMessage };
    imageUrl = upload.imageDataUrl;
    uploadedKey = upload.fileKey;
  }

  const kind = detectKind(imageUrl);
  const nomineeTitle = title;

  try {
    const inserted = await insertNominee({
      id: randomUUID(),
      categoryId,
      title: nomineeTitle,
      author: user.name,
      saidBy,
      caption: caption || undefined,
      imageUrl,
      kind,
      votes: 0,
      createdAt: new Date().toISOString(),
    }, user.id, category.nomineeType);
    if (!inserted) {
      if (uploadedKey) await discardUpload(uploadedKey);
      return { ok: false, message: "A categoria mudou. Atualize a página e tente novamente." };
    }
  } catch (error) {
    const message = participationError(error);
    if (!message) throw error;
    if (uploadedKey) await discardUpload(uploadedKey);
    return { ok: false, message };
  }
  notifyChange();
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
  if (!isNomineeType(nomineeType)) {
    return { ok: false, message: "Escolha o tipo de indicação da categoria." };
  }

  const cleanName = cleanCategoryName(name);
  if (!cleanName || name.length > 60) return { ok: false, message: "Use letras ou números e até 60 caracteres no nome." };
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

  try {
    await insertCategory({
      id: randomUUID(),
      slug,
      name,
      cleanName,
      description: description.slice(0, 200),
      emoji: emoji.slice(0, 8),
      nomineeType,
      createdAt: new Date().toISOString(),
    }, user.id);
  } catch (error) {
    const message = participationError(error);
    if (!message) throw error;
    return { ok: false, message };
  }
  notifyChange();
  return { ok: true, message: `Categoria “${name}” criada!`, slug };
}
