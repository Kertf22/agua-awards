"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isAdmin } from "@/lib/admin";
import { isDevDatabase } from "@/lib/dev-database";
import { saveWhatsAppAccess } from "@/lib/whatsapp-panel-server";

const key = z.string().regex(/^[a-f0-9]{32}$/);
const request = z.strictObject({
  owner: key, actor: key, action: z.enum(["grant", "revoke"]), revision: z.int().nonnegative(),
});

export async function updateWhatsAppAccess(form: FormData) {
  if (!isDevDatabase() || !(await isAdmin())) redirect("/admin?secao=participantes");
  const parsed = request.safeParse({
    owner: form.get("owner"), actor: form.get("actor"), action: form.get("action"),
    revision: Number(form.get("revision") ?? NaN),
  });
  if (!parsed.success) return "Dados inválidos. Atualize a página.";
  const result = await saveWhatsAppAccess(parsed.data);
  revalidatePath("/admin");
  if (result === "saved") return;
  if (result === "stale") return "O acesso já mudou. Confira o estado atual.";
  if (result === "invalid") return "Confira o cadastro e a conta conectada.";
  return "Não foi possível salvar. Confira a conexão do bot.";
}
