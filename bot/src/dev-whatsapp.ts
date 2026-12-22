import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { devCategoryInput, devNomineeInput, type DevSubmission, type DevSubmissionResult } from "../../src/lib/dev-submission.ts";
import { connectAwardsMcp } from "./awards-mcp.ts";
import { previewNomination } from "./nomination-preview.ts";

export function isCategoryRequest(text: unknown) {
  return typeof text === "string" && /^!agua\s+(?:cria|criar|crie)\s+(?:a\s+)?categoria(?:\s|$)/iu.test(text.trim());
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
  stage: (id: string) => Promise<boolean>, submit = submitDev,
  categories?: Parameters<typeof previewNomination>[3],
) {
  return async (id: string): Promise<DevSubmissionResult> => {
    const owner = ownerProfile();
    const row = db.prepare(`SELECT m.content FROM messages m JOIN commands c
      ON m.group_id=c.group_id AND m.whatsapp_message_id=c.message_id
      WHERE m.group_id=? AND m.whatsapp_message_id=? AND m.from_me=1 AND c.command='dev_write'`).get(group, id);
    if (!owner || typeof row?.content !== "string") return reject("Não consegui confirmar o perfil da conta conectada.");
    const identity = { ...owner, requestId: createHash("sha256").update(JSON.stringify([group, id])).digest("hex") };
    if (isCategoryRequest(row.content)) {
      const match = /\bcategoria\s+(texto|imagem)\s+(.+)$/iu.exec(row.content.trim());
      const input = devCategoryInput.safeParse({ ...identity, categoryName: match?.[2],
        nomineeType: match?.[1].toLowerCase() === "imagem" ? "image" : "text" });
      if (!input.success) return reject("Use !agua criar categoria texto Frase do ano ou !agua criar categoria imagem Melhores fotos (3 a 60 caracteres).");
      return submit({ operation: "create_category", input: input.data });
    }
    const preview = await previewNomination(db, group, id, categories, stage);
    if (!("nomination" in preview) || !preview.nomination) return reject(preview.text.split("\n").slice(1).join("\n"));
    const { categoryId, title, mediaId, saidBy } = preview.nomination;
    const bytes = mediaId && db.prepare("SELECT body FROM preview_attachments WHERE group_id=? AND message_id=?").get(group, mediaId)?.body;
    if (mediaId && !(bytes instanceof Uint8Array)) return reject("Reenvie a imagem ou figurinha.");
    const input = devNomineeInput.safeParse({ ...identity, categoryId, title,
      content: bytes instanceof Uint8Array ? { type: "image", base64: Buffer.from(bytes).toString("base64") } : { type: "text", saidBy },
    });
    if (!input.success) return reject("Confira os dados. A indicação deve ter entre 2 e 280 caracteres e a imagem até 4 MB.");
    return submit({ operation: "create_nominee", input: input.data });
  };
}
