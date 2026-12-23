import { cleanCategoryName } from "../../src/lib/participation.ts";
import type { createParticipantRegistration } from "./participant-registration.ts";
import type { DatabaseSync } from "node:sqlite";
import { normalizeMessageContent, type WAMessage } from "baileys";
import { connectAwardsMcp } from "./awards-mcp.ts";

/** Handle nomination requests locally so quoted text and mentions never enter a prompt. */
export function isNominationRequest(text: unknown) {
  return typeof text === "string" && /^!agua\s+(?:indica|indique|indicar|nomeia|nomeie)(?:\s|$)/iu.test(text.trim());
}

/** Record only sender labels and actual WhatsApp mentions, inside the inbox transaction. */
export function createPreviewContext(db: DatabaseSync, participants: ReturnType<typeof createParticipantRegistration>) {
  db.exec(`CREATE TABLE IF NOT EXISTS preview_context (
    group_id TEXT NOT NULL, message_id TEXT NOT NULL, sender_name TEXT,
    mention_id TEXT, mention_count INTEGER NOT NULL,
    PRIMARY KEY(group_id, message_id),
    FOREIGN KEY(group_id, message_id) REFERENCES messages(group_id, whatsapp_message_id)
  ) STRICT`);
  const save = db.prepare("INSERT INTO preview_context VALUES (?, ?, ?, ?, ?)");
  return (message: WAMessage) => {
    const { remoteJid, id } = message.key;
    if (!remoteJid || !id) return;
    const body = normalizeMessageContent(message.message);
    const text = body?.conversation ?? body?.extendedTextMessage?.text ?? body?.imageMessage?.caption;
    const name = participants.observe(message, text);
    const mentions = isNominationRequest(text) ? (body?.extendedTextMessage ?? body?.imageMessage)?.contextInfo?.mentionedJid ?? [] : [];
    if (name || mentions.length) save.run(remoteJid, id, name, mentions[0] ?? null, mentions.length);
  };
}

async function listPreviewCategories() {
  const client = await connectAwardsMcp(process.env.MCP_URL, process.env.MCP_ACCESS_TOKEN);
  try { return await client.listCategories(); }
  finally { await client.close(); }
}

function displayText(text: string) {
  return text.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/gu, " ").trim();
}

function participant(name: unknown, sender: unknown, own: unknown) {
  const label = typeof name === "string" ? displayText(name) : "";
  if (own) return label || "Titular da conta";
  const digits = typeof sender === "string" ? sender.split("@")[0].replace(/\D/g, "").slice(-4) : "";
  return label || (digits ? `Participante •••${digits}` : "Não identificado");
}

/** Resolve only locally observed messages from the same sandbox; never trust embedded quote bodies. */
export async function previewNomination(
  db: DatabaseSync, group: string, id: string, categories = listPreviewCategories,
  stageMedia?: (id: string) => Promise<boolean>,
) {
  const row = db.prepare(`SELECT m.content, m.kind, q.kind AS quote_kind, m.sender_id, m.from_me, m.quoted_message_id,
    ctx.sender_name, ctx.mention_id, ctx.mention_count, q.content AS quote, q.sender_id AS author_id,
    q.from_me AS own_quote, qc.sender_name AS author_name
    FROM messages m LEFT JOIN preview_context ctx ON ctx.group_id=m.group_id AND ctx.message_id=m.whatsapp_message_id
    LEFT JOIN messages q ON q.group_id=m.group_id AND q.whatsapp_message_id=m.quoted_message_id
    LEFT JOIN preview_context qc ON qc.group_id=q.group_id AND qc.message_id=q.whatsapp_message_id
    WHERE m.group_id=? AND m.whatsapp_message_id=?`).get(group, id);
  if (!row || typeof row.content !== "string" || !isNominationRequest(row.content)) throw new Error("Pedido de indicação ausente");
  const header = "🧪 *Simulação de indicação* · Nada foi cadastrado.";
  const help = (reason: string) => ({ text: `${header}\n${reason}`, valid: false });
  if (Number(row.mention_count) > 1) return help("Mencione uma pessoa por vez.");
  const args = row.content.trim().replace(/^!agua\s+\S+\s*/iu, "");
  const parsed = /^([^"“”]*?)(?:\s+(?:"([^"]+)"|“([^”]+)”))?$/u.exec(args);
  const caption = displayText(parsed?.[2] ?? parsed?.[3] ?? "") || undefined;
  if (!parsed || (caption?.length ?? 0) > 280) return help('Use uma legenda de até 280 caracteres entre aspas. Exemplo: !agua indicar Fotos "andresa"');
  let requested = parsed[1].trim();
  if (row.mention_id) requested = requested.replace(/(?:^|\s)@\S+(?=\s|$)/u, " ").trim();
  // Keep earlier commands working without splitting names like "Prêmio para todos".
  if (!/^!agua\s+indicar\b/iu.test(row.content.trim()) || /^(?:essa|esta|esse|este)\s/iu.test(requested)) {
    requested = requested.replace(/^(?:(?:essa|esta|esse|este)\s+\S+\s+)?(?:para|pra|na|no|em)\s+(?:(?:a|o)\s+)?(?:categoria\s+)?/iu, "");
  }
  if (!requested || requested.length > 120 || !cleanCategoryName(requested)) {
    return help("Informe a categoria. Exemplo: !agua indicar Frase do ano");
  }
  if (!row.mention_id && row.quoted_message_id && !row.quote_kind && row.kind !== "imageMessage") {
    return help("Não encontrei a frase ou mídia no histórico deste grupo. Responda a uma mensagem capturada pelo bot.");
  }
  if (!row.mention_id && !row.quoted_message_id && row.kind !== "imageMessage") {
    return help("Responda à mensagem original ou marque alguém com @ pelo WhatsApp.");
  }
  const key = cleanCategoryName(requested);
  const season = await categories();
  const names = season.filter(item => cleanCategoryName(item.name) === key);
  const matches = names.length ? names : season.filter(item => cleanCategoryName(item.slug) === key);
  if (matches.length !== 1) return help(`Categoria: ${displayText(requested)} (${matches.length ? "ambígua" : "não encontrada"}). Consulte !agua categorias.`);
  const category = matches[0];
  const person = typeof row.mention_id === "string" ? db.prepare(`SELECT ctx.sender_name, m.from_me FROM messages m
    JOIN preview_context ctx ON ctx.group_id=m.group_id AND ctx.message_id=m.whatsapp_message_id
    WHERE m.group_id=? AND m.sender_id=? AND ctx.sender_name IS NOT NULL ORDER BY m.rowid DESC LIMIT 1`).get(group, row.mention_id) : undefined;
  const requester = `Solicitante: ${participant(row.sender_name, row.sender_id, row.from_me)}`;
  const summary = (details: string[]) => [header, `Categoria: ${displayText(category.name)}`, ...details,
    ...(caption ? [`Legenda: ${caption}`] : []), requester].join("\n");
  if (category.nomineeType === "person") {
    const name = row.mention_id ? person?.sender_name : row.author_name;
    if (typeof name !== "string" || name.length < 2) return help("Não encontrei o nome. Responda a uma mensagem da pessoa com nome visível neste grupo.");
    const jid = row.mention_id ?? row.author_id;
    return {
      text: summary([`Indicado: ${name}`]), valid: true,
      nomination: { categoryId: category.id, title: name, caption, type: "person" as const,
        jid: typeof jid === "string" ? jid : null, own: Boolean(row.mention_id ? person?.from_me : row.own_quote) },
    };
  }
  const details: string[] = [];
  const media = row.kind === "imageMessage" ? row.kind : row.quote_kind;
  const hasImage = media === "imageMessage" || media === "stickerMessage";
  const source = row.kind === "imageMessage" ? id : String(row.quoted_message_id);
  let title = media === "stickerMessage" ? "Figurinha do WhatsApp" : "Imagem do WhatsApp";
  let saidBy = participant(row.author_name, row.author_id, row.own_quote);
  if (hasImage) {
    details.push(media === "stickerMessage" ? "Mídia: figurinha do WhatsApp" : "Mídia: imagem");
    if (row.kind !== "imageMessage") {
      details.push(`Enviada por: ${participant(row.author_name, row.author_id, row.own_quote)}`);
    }
  } else if (row.quoted_message_id) {
    if (typeof row.quote !== "string" || !row.quote.trim()) return help("Não encontrei a frase no histórico deste grupo. Responda a uma mensagem de texto capturada pelo bot.");
    if (row.quote_kind !== "conversation" && row.quote_kind !== "extendedTextMessage") {
      return help("Responda a uma mensagem de texto, imagem ou figurinha.");
    }
    const quote = displayText(row.quote);
    title = quote;
    details.push(`Frase: “${quote.slice(0, 500)}${quote.length > 500 ? "…" : ""}”`,
      `Autor: ${participant(row.author_name, row.author_id, row.own_quote)}`);
  }
  if (typeof row.mention_id === "string") {
    const mentioned = participant(person?.sender_name, row.mention_id, person?.from_me);
    details.push(`Indicado: ${mentioned}`);
    if (!row.quoted_message_id && !hasImage) title = saidBy = mentioned;
  }
  const requiresImage = category.nomineeType === "image";
  if (requiresImage && hasImage && stageMedia) {
    if (!await stageMedia(source)) return help("Reenvie a imagem ou figurinha (JPEG, PNG ou WebP, até 4 MB) e tente novamente.");
    details.push("Arquivo recebido no ambiente de testes.");
  }
  if (requiresImage !== hasImage) return help(requiresImage ? "Responda a uma imagem ou figurinha nesta categoria." : "Esta categoria aceita apenas texto.");
  return {
    text: summary(details), valid: true,
    nomination: hasImage
      ? { categoryId: category.id, title, caption, type: "image" as const, mediaId: source }
      : { categoryId: category.id, title, caption, type: "text" as const, saidBy },
  };
}
