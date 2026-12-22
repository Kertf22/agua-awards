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
    const mentions = isNominationRequest(text) ? body?.extendedTextMessage?.contextInfo?.mentionedJid ?? [] : [];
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
  const requested = /\s+(?:para|pra|na|no|em)\s+(?:(?:a|o)\s+)?(?:categoria\s+)?(.+)$/iu.exec(row.content.trim())?.[1]?.trim();
  if (!requested || requested.length > 120 || !cleanCategoryName(requested)) {
    return help("Informe a categoria. Exemplo: !agua indica essa frase para Frase do ano");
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
    const person = db.prepare(`SELECT ctx.sender_name, m.from_me FROM messages m
      LEFT JOIN preview_context ctx ON ctx.group_id=m.group_id AND ctx.message_id=m.whatsapp_message_id
      WHERE m.group_id=? AND m.sender_id=? ORDER BY m.rowid DESC LIMIT 1`).get(group, row.mention_id);
    const mentioned = participant(person?.sender_name, row.mention_id, person?.from_me);
    details.push(`Indicado: ${mentioned}`);
    if (!row.quoted_message_id && !hasImage) title = saidBy = mentioned;
  }
  if (!details.length) return help("Responda à frase original ou marque alguém com @ pelo WhatsApp.");
  const key = cleanCategoryName(requested);
  const season = await categories();
  const names = season.filter(item => cleanCategoryName(item.name) === key);
  const matches = names.length ? names : season.filter(item => cleanCategoryName(item.slug) === key);
  const category = matches.length === 1 ? displayText(matches[0].name) : `${displayText(requested)} (${matches.length ? "ambígua" : "não encontrada"})`;
  if (matches.length === 0) details.push("Consulte !agua categorias para ver as opções disponíveis.");
  const requiresImage = matches.length === 1 && matches[0].nomineeType === "image";
  if (requiresImage && hasImage && stageMedia) {
    if (!await stageMedia(source)) return help("Reenvie a imagem ou figurinha (JPEG, PNG ou WebP, até 4 MB) e tente novamente.");
    details.push("Arquivo recebido no ambiente de testes.");
  }
  if (matches.length === 1 && requiresImage !== hasImage) {
    details.push(requiresImage ? "Responda a uma imagem ou figurinha nesta categoria." : "Esta categoria aceita apenas texto.");
  }
  return {
    text: [header, `Categoria: ${category}`, ...details, `Solicitante: ${participant(row.sender_name, row.sender_id, row.from_me)}`].join("\n"),
    valid: matches.length === 1 && requiresImage === hasImage,
    nomination: matches.length === 1 && requiresImage === hasImage ? {
      categoryId: matches[0].id, title, saidBy, mediaId: hasImage ? source : null,
    } : undefined,
  };
}
