import { commandText } from "./command-text.ts";
import type { StageMedia } from "./nomination-media.ts";
import { createSandboxAccess } from "./sandbox-access.ts";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { devCategoryInput, devNomineeInput, type DevSubmission, type DevSubmissionResult } from "../../src/lib/dev-submission.ts";
import { connectAwardsMcp } from "./awards-mcp.ts";
import { handleEdit, handleRemoval } from "./nomination-removal.ts";
import { previewNomination } from "./nomination-preview.ts";

export function isCategoryRequest(text: unknown) {
  return typeof text === "string" && /^!agua\s+(?:cria|criar|crie)(?:\s|$)/iu.test(commandText(text));
}

function reject(message: string): DevSubmissionResult {
  return { status: "rejected", message };
}

async function submitDev(submission: DevSubmission) {
  const client = await connectAwardsMcp(process.env.MCP_URL, process.env.MCP_DEV_WRITE_TOKEN);
  try { return await client.submitDev(submission); }
  finally { await client.close(); }
}

/** Only the verified sandbox worker calls this, never the intent classifier. */
export function createDevWriter(
  db: DatabaseSync, group: string, ownerProfile: () => { phone: string; name: string } | null,
  stage: StageMedia, submit = submitDev,
  categories?: Parameters<typeof previewNomination>[3],
  profilePhoto?: (jid: string | null, own: boolean) => Promise<string | undefined>,
) {
  const authorize = createSandboxAccess(db, group, ownerProfile);
  return (id: string) => authorize(id, async (profile, text, managementSender, editing) => {
    const identity = { ...profile, requestId: createHash("sha256").update(JSON.stringify([group, id])).digest("hex") };
    if (managementSender !== undefined) {
      const handle = editing ? handleEdit : handleRemoval;
      return handle(db, group, managementSender, id, text, identity, submit);
    }
    if (isCategoryRequest(text)) {
      const args = text.replace(/^!agua\s+\S+\s*/iu, "");
      const match = /^(texto|frase|imagem|pessoa|[áa]udio)\s+["“]([^"“”\r\n]+)["”](?:\s*(\S+))?$/iu.exec(args);
      const legacy = /^(?:(?:a\s+)?categoria\s+)?(texto|frase|imagem|pessoa|[áa]udio)\s+([^"“”\r\n]+)$/iu.exec(args);
      const kind = (match ?? legacy)?.[1].toLowerCase();
      const types = new Map([["texto", "text"], ["frase", "phrase"], ["áudio", "audio"], ["audio", "audio"], ["imagem", "image"], ["pessoa", "person"]]);
      const suppliedType = args.split(/\s+/u)[0].toLowerCase();
      if (!kind && !types.has(suppliedType)) return reject('Escolha texto, frase, imagem, pessoa ou áudio. Exemplo: !agua criar imagem "Piores figurinhas" 😂');
      if (!kind) return reject(`Coloque o nome entre aspas e deixe o emoji fora. Exemplo: !agua criar ${suppliedType} "Nome da categoria" 🏆`);
      const input = devCategoryInput.safeParse({
        ...identity,
        categoryName: match?.[2] ?? legacy?.[2],
        nomineeType: types.get(kind ?? ""),
        emoji: match?.[3],
      });
      if (!input.success) {
        const field = input.error.issues[0]?.path[0];
        if (field === "emoji") return reject(`Use um único emoji ou retire o símbolo no final. Tente assim\n!agua criar ${kind} "${match?.[2]}"`);
        if (field === "categoryName") return reject("O nome da categoria precisa ter de 3 a 60 caracteres.");
        return reject("Não consegui validar seu perfil. Confira !agua acesso.");
      }
      return submit({ operation: "create_category", input: input.data });
    }
    const preview = await previewNomination(db, group, id, categories, stage, true);
    if ("pending" in preview && preview.pending) return { status: "pending", message: preview.text.split("\n").slice(1).join("\n") };
    if (!("nomination" in preview) || !preview.nomination) return reject(preview.text.split("\n").slice(1).join("\n"));
    const nominee = preview.nomination;
    const { categoryId, title, caption, type } = nominee;
    let content;
    if (nominee.type === "person") {
      const base64 = await profilePhoto?.(nominee.jid, nominee.own).catch(() => undefined);
      content = { type, base64 };
    } else if (nominee.type === "image" || nominee.type === "audio") {
      const attachment = db.prepare("SELECT body,audio FROM preview_attachments WHERE group_id=? AND message_id=?").get(group, nominee.mediaId);
      const bytes = attachment?.body;
      const audio = attachment?.audio;
      if (!(bytes instanceof Uint8Array)) return reject("Reenvie a imagem ou figurinha.");
      content = { type, base64: Buffer.from(bytes).toString("base64"),
        ...(audio instanceof Uint8Array && { audio: Buffer.from(audio).toString("base64") }) };
    } else {
      content = { type, saidBy: nominee.saidBy };
    }
    const input = devNomineeInput.safeParse({ ...identity, categoryId, title, caption, content });
    if (!input.success) {
      if (input.error.issues[0]?.path[0] === "title") return reject(`A indicação tem ${title.trim().length} caracteres. Escolha um texto de 2 a 280 caracteres.`);
      return reject("Não consegui validar os dados da indicação. Confira !agua acesso e !agua categorias.");
    }
    return submit({ operation: "create_nominee", input: input.data });
  });
}
