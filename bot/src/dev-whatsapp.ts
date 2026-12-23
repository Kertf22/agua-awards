import { createSandboxAccess } from "./sandbox-access.ts";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { devCategoryInput, devNomineeInput, type DevSubmission, type DevSubmissionResult } from "../../src/lib/dev-submission.ts";
import { connectAwardsMcp } from "./awards-mcp.ts";
import { previewNomination } from "./nomination-preview.ts";

export function isCategoryRequest(text: unknown) {
  return typeof text === "string" && /^!agua\s+(?:cria|criar|crie)(?:\s|$)/iu.test(text.trim());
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
  profilePhoto?: (jid: string | null, own: boolean) => Promise<string | undefined>,
) {
  const authorize = createSandboxAccess(db, group, ownerProfile);
  return (id: string) => authorize(id, async (profile, text) => {
    const identity = { ...profile, requestId: createHash("sha256").update(JSON.stringify([group, id])).digest("hex") };
    if (isCategoryRequest(text)) {
      const args = text.replace(/^!agua\s+\S+\s*/iu, "");
      const match = /^(texto|imagem|pessoa)\s+(?:"([^"\r\n]+)"|“([^”\r\n]+)”)(?:\s*(\S+))?$/iu.exec(args);
      const legacy = /^(?:a\s+)?categoria\s+(texto|imagem|pessoa)\s+(.+)$/iu.exec(args);
      const kind = (match ?? legacy)?.[1].toLowerCase();
      const types = new Map([["texto", "text"], ["imagem", "image"], ["pessoa", "person"]]);
      const input = devCategoryInput.safeParse({
        ...identity,
        categoryName: match?.[2] ?? match?.[3] ?? legacy?.[2],
        nomineeType: types.get(kind ?? ""),
        emoji: match?.[4],
      });
      if (!input.success) return reject('Use !agua criar pessoa "Revelação do ano" ⭐. Tipos: texto, imagem ou pessoa. Nome entre aspas (3 a 60 caracteres) e um emoji opcional.');
      return submit({ operation: "create_category", input: input.data });
    }
    const preview = await previewNomination(db, group, id, categories, stage);
    if (!("nomination" in preview) || !preview.nomination) return reject(preview.text.split("\n").slice(1).join("\n"));
    const nominee = preview.nomination;
    const { categoryId, title, caption, type } = nominee;
    let content;
    if (nominee.type === "person") {
      const base64 = await profilePhoto?.(nominee.jid, nominee.own).catch(() => undefined);
      content = { type, base64 };
    } else if (nominee.type === "image") {
      const bytes = db.prepare("SELECT body FROM preview_attachments WHERE group_id=? AND message_id=?").get(group, nominee.mediaId)?.body;
      if (!(bytes instanceof Uint8Array)) return reject("Reenvie a imagem ou figurinha.");
      content = { type, base64: Buffer.from(bytes).toString("base64") };
    } else {
      content = { type, saidBy: nominee.saidBy };
    }
    const input = devNomineeInput.safeParse({ ...identity, categoryId, title, caption, content });
    if (!input.success) return reject("Confira os dados. A indicação deve ter entre 2 e 280 caracteres e a imagem até 4 MB.");
    return submit({ operation: "create_nominee", input: input.data });
  });
}
