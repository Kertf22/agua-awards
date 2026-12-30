import type { DatabaseSync } from "node:sqlite";
import { ownNomineesInput, type DevSubmission, type DevSubmissionResult } from "../../src/lib/dev-submission.ts";
import { confirmations } from "./nomination-confirmation.ts";

const reject = (message: string) => ({ status: "rejected" as const, message });
const retry = "Envie !agua remover para ver suas indicações e escolha um número em até 2 minutos.";
const clean = (value: string) => value.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/gu, " ").trim();

export async function handleRemoval(
  db: DatabaseSync, group: string, sender: string, id: string, text: string,
  identity: { phone: string; name: string; requestId: string },
  submit: (submission: DevSubmission) => Promise<DevSubmissionResult>,
) {
  if (!sender || !ownNomineesInput.safeParse(identity).success) return reject("Confira seu perfil com !agua acesso.");
  const pending = confirmations(db, group, sender);
  const choice = pending.take(id, true);
  if (choice?.kind === "removal_confirm") {
    if (!/^sim[.!]?$/iu.test(text)) return { status: "pending" as const, message: "Remoção cancelada." };
    return submit({ operation: "remove_nominee", input: { ...identity, originalRequestId: String(choice.category_id) } });
  }
  if (choice?.kind === "removal_list") {
    const ids: string[] = JSON.parse(String(choice.category_id));
    const originalRequestId = ids[Number(text.split(/\s+/u).at(-1)) - 1];
    if (!originalRequestId) {
      pending.offer(id, true, { id: String(choice.category_id), name: "", nomineeType: "removal_list" }, null);
      return reject(`Escolha um número de 1 a ${ids.length}.`);
    }
    const selected = await submit({ operation: "list_own_nominees", input: { ...identity, originalRequestId } });
    if (selected.status === "rejected") return selected;
    const item = selected.items?.[0];
    if (!item || item.requestId !== originalRequestId) return reject("Indicação indisponível. " + retry);
    pending.offer(id, true, { id: originalRequestId, name: "", nomineeType: "removal_confirm" }, null);
    return { status: "pending" as const, preview: selected.preview,
      message: `Remover “${clean(item.title)}” de *${clean(item.category)}*?\nResponda *sim* ou *não* em até 2 minutos.` };
  }
  if (!/^!agua\s+remover$/iu.test(text)) return reject(retry);
  pending.clear();
  const result = await submit({ operation: "list_own_nominees", input: identity });
  if (result.status === "rejected") return result;
  if (!result.items?.length) return { status: "pending" as const, message: "Você não tem indicações pelo WhatsApp nesta temporada." };
  const ids = result.items.map(item => item.requestId);
  pending.offer(id, true, { id: JSON.stringify(ids), name: "", nomineeType: "removal_list" }, null);
  const lines = result.items.map(({ category, title }, index) => {
    const label = clean(title);
    return `${index + 1}. *${clean(category)}*\n${label.length > 80 ? label.slice(0, 79) + "…" : label}`;
  });
  return { status: "pending" as const,
    message: `🗑️ *Suas indicações*\n\n${lines.join("\n\n")}\n\nResponda com o número ou use *!agua remover 1* em até 2 minutos.` };
}

/** Resolve the current number once, then bind confirmation to the immutable creation receipt. */
export async function handleEdit(...args: Parameters<typeof handleRemoval>) {
  const [db, group, sender, id, text, identity, submit] = args;
  if (!sender || !ownNomineesInput.safeParse(identity).success) return reject("Confira seu perfil com !agua acesso.");
  const pending = confirmations(db, group, sender);
  const choice = pending.take(id, true);
  if (choice?.kind === "edit_confirm") {
    if (!/^sim[.!]?$/iu.test(text)) return { status: "pending" as const, message: "Edição cancelada." };
    return submit({ operation: "edit_nominee", input: { ...identity, originalRequestId: String(choice.category_id), value: String(choice.name) } });
  }
  const usage = 'Use !agua editar 1 "Novo título ou legenda".';
  const match = /^!agua\s+editar(?:\s+(\d{1,6})\s+(.+))?$/iu.exec(text);
  if (!match) return reject(usage);
  pending.clear();
  const list = await submit({ operation: "list_own_nominees", input: identity });
  if (list.status !== "listed") return list;
  if (!list.items?.length) return reject("Você não tem indicações pelo WhatsApp nesta temporada.");
  if (!match[1]) {
    const lines = list.items.map((item, i) => `${i + 1}. *${clean(item.category)}* · ${clean(item.title).slice(0, 80)}`);
    return { status: "pending" as const, message: lines.join("\n") + "\n\n" + usage };
  }
  const item = list.items[Number(match[1]) - 1];
  if (!item) return reject("Número inválido. Confira !agua editar.");
  const value = clean(match[2].replace(/^["“](.*)["”]$/u, "$1"));
  if (value.length < 2 || value.length > 280) return reject("Use de 2 a 280 caracteres.");
  const selected = await submit({ operation: "list_own_nominees", input: { ...identity, originalRequestId: item.requestId } });
  if (selected.items?.[0]?.requestId !== item.requestId) return reject("Indicação indisponível. Confira !agua editar.");
  pending.offer(id, true, { id: item.requestId, name: value, nomineeType: "edit_confirm" }, null);
  return { status: "pending" as const, preview: selected.preview,
    message: `Editar *${clean(item.category)}*?\nDe: ${clean(item.title)}\nPara: ${value}\nResponda *sim* ou *não* em até 2 minutos.` };
}
