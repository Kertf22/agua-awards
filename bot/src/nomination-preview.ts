import type { StageMedia } from "./nomination-media.ts";
import { matchCategory } from "./category-match.ts";
import { confirmations, isAnswer } from "./nomination-confirmation.ts";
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
  stageMedia?: StageMedia, write = false,
) {
  const header = "🧪 *Simulação de indicação* · Nada foi cadastrado.";
  const help = (reason: string, pending = false) => ({ pending, text: `${header}\n${reason}`, valid: false });
  const message = db.prepare(`SELECT m.content, m.kind, q.kind AS quote_kind, m.sender_id, m.from_me, COALESCE($source,m.quoted_message_id) AS quoted_message_id,
    ctx.mention_id, ctx.mention_count, q.content AS quote, q.sender_id AS author_id,
    q.from_me AS own_quote, qc.sender_name AS author_name
    FROM messages m LEFT JOIN preview_context ctx ON ctx.group_id=m.group_id AND ctx.message_id=m.whatsapp_message_id
    LEFT JOIN messages q ON q.group_id=m.group_id AND q.whatsapp_message_id=COALESCE($source,m.quoted_message_id)
    LEFT JOIN preview_context qc ON qc.group_id=q.group_id AND qc.message_id=q.whatsapp_message_id
    WHERE m.group_id=? AND m.whatsapp_message_id=?`);
  const command = message.get({ $source: null }, group, id);
  if (!command || typeof command.content !== "string") throw new Error("Pedido de indicação ausente");
  const sender = command.from_me ? "self" : String(command.sender_id ?? "");
  const pending = confirmations(db, group, sender);
  let choice;
  if (isAnswer(command.content)) {
    choice = pending.take(id, write);
    if (!choice) return help("Não encontrei uma confirmação ativa. Envie a indicação novamente.");
    if (!/^sim/iu.test(command.content.trim())) return help("Indicação cancelada.", true);
    id = String(choice.original);
  } else {
    pending.clear();
  }
  const row = choice ? message.get({ $source: choice.source }, group, id) : command;
  if (!row || typeof row.content !== "string" || !isNominationRequest(row.content)) return help("Refaça a indicação.");
  if (Number(row.mention_count) > 1) return help("Você marcou mais de uma pessoa. Envie uma indicação por pessoa.");
  const args = row.content.trim().replace(/^!agua\s+\S+\s*/iu, "");
  const quoted = /^["“]/u.test(args);
  const pattern = quoted
    ? /^["“]([^"“”]+)["”](?:\s+(@\S+))?(?:\s+["“]([^"“”]+)["”])?$/u
    : /^([^"“”]*?)(?:\s+["“]([^"“”]+)["”])?$/u;
  const complete = pattern.exec(args);
  // Repair only a missing closing caption quote, never guess where a category ends.
  const parsed = complete ?? pattern.exec(args + '"');
  const caption = displayText(parsed?.[quoted ? 3 : 2] ?? "") || undefined;
  if (!complete && parsed && !caption) return help('Faltou fechar as aspas da categoria. Use !agua indicar "Nome da categoria".');
  if (!parsed) return help('Não consegui separar categoria e legenda. Use !agua indicar "Categoria" "Legenda".');
  if (caption && caption.length > 280) return help(`A legenda tem ${caption.length} caracteres. Reduza para até 280 caracteres.`);
  let requested = parsed[1].trim();
  if (!row.mention_id && (quoted ? parsed[2] : /(?:^|\s)@\S+/u.test(requested))) return help("Selecione a pessoa na lista de menções do WhatsApp.");
  if (!quoted && row.mention_id) requested = requested.replace(/(?:^|\s)@\S+(?=\s|$)/u, " ").trim();
  // Keep earlier commands working without splitting names like "Prêmio para todos".
  if (!quoted && (!/^!agua\s+indicar\b/iu.test(row.content.trim()) || /^(?:essa|esta|esse|este)\s/iu.test(requested))) {
    requested = requested.replace(/^(?:(?:essa|esta|esse|este)\s+\S+\s+)?(?:para|pra|na|no|em)\s+(?:(?:a|o)\s+)?(?:categoria\s+)?/iu, "");
  }
  if (!requested || requested.length > 120 || !cleanCategoryName(requested)) {
    return help('Informe a categoria. Exemplo: !agua indicar "Frase do ano" ou !agua indicar 1.');
  }
  if (!row.mention_id && row.quoted_message_id && !row.quote_kind && row.kind !== "imageMessage") {
    return help("Não encontrei a frase ou mídia no histórico deste grupo. Responda a uma mensagem capturada pelo bot.");
  }
  const season = await categories().catch(() => null);
  if (!season) return help("Não consegui consultar as categorias. Nada foi salvo. Repita a indicação em alguns segundos.");
  if (!season.length) return help('Nenhuma categoria disponível. Consulte !agua categorias ou crie uma com !agua criar texto "Frase do ano".');
  const match = matchCategory(season, requested, quoted);
  const category = choice
    ? season.find(item => item.id === choice.category_id && item.name === choice.name && (item.nomineeType ?? "text") === choice.kind)
    : match.category ?? match.suggestions[0];
  if (!category) {
    if (choice) return help("A categoria mudou. Consulte !agua categorias e refaça a indicação.");
    if (!quoted && /^#?\d+$/u.test(requested)) {
      const range = season.length === 1 ? "Só existe a categoria 1" : `Escolha um número de 1 a ${season.length}`;
      return help(`Categoria ${requested} não encontrada. ${range}. Consulte !agua categorias.`);
    }
    return help(`Categoria “${displayText(requested)}” não encontrada. Consulte !agua categorias.`);
  }
  const image = category.nomineeType === "image";
  const label = `*${displayText(category.name)}*`;
  const retry = `!agua indicar ${season.indexOf(category) + 1}${caption ? ` "${caption}"` : ""}`;
  const retryMedia = (reason: string) => help(`${reason}\nPara indicar em ${label}, use\n${retry}`);
  const inferred = !choice && !row.mention_id && !row.quoted_message_id && row.kind !== "imageMessage";
  if (inferred && category.nomineeType === "person") return help(`${label} é uma categoria de pessoas. Selecione alguém com @ ou responda à mensagem da pessoa com\n${retry}`);
  if (inferred) {
    const recent = db.prepare(`SELECT prev.whatsapp_message_id FROM messages prev JOIN messages cmd
      ON cmd.group_id=prev.group_id AND cmd.whatsapp_message_id=?
      WHERE prev.group_id=? AND prev.rowid<cmd.rowid
        AND prev.sent_at_seconds BETWEEN cmd.sent_at_seconds-300 AND cmd.sent_at_seconds
        AND prev.kind IN (?,?) AND lower(trim(coalesce(prev.content,''))) NOT LIKE '!agua%'
        AND (NOT ? OR (prev.from_me=cmd.from_me AND (cmd.from_me OR prev.sender_id=cmd.sender_id)))
        AND (? OR (length(trim(prev.content))>0 AND NOT nomination_answer(prev.content)
          AND prev.content NOT LIKE '🧪%' AND NOT EXISTS (SELECT 1 FROM commands c
            WHERE c.group_id=prev.group_id AND c.message_id=prev.quoted_message_id)))
      ORDER BY prev.sent_at_seconds DESC, prev.rowid DESC LIMIT 1`).get(id, group,
        image ? "imageMessage" : "conversation", image ? "stickerMessage" : "extendedTextMessage", Number(image), Number(image));
    if (!recent) return image
      ? retryMedia("Não encontrei foto ou figurinha sua nos últimos 5 minutos. Envie uma agora.")
      : help(`Não encontrei uma frase nos últimos 5 minutos. Responda ao texto desejado com\n${retry}`);
    Object.assign(row, message.get({ $source: recent.whatsapp_message_id }, group, id));
  }
  const person = typeof row.mention_id === "string" ? db.prepare(`SELECT ctx.sender_name, m.from_me FROM messages m
    JOIN preview_context ctx ON ctx.group_id=m.group_id AND ctx.message_id=m.whatsapp_message_id
    WHERE m.group_id=? AND m.sender_id=? AND ctx.sender_name IS NOT NULL ORDER BY m.rowid DESC LIMIT 1`).get(group, row.mention_id) : undefined;
  const summary = (details: string[]) => [header, `Categoria: ${displayText(category.name)}`, ...details,
    ...(caption ? [`Legenda: ${caption}`] : [])].join("\n");
  const ask = (details: string[]) => {
    if (!sender) return help("Não consegui identificar o solicitante.");
    const source = row.kind === "imageMessage" ? id : typeof row.quoted_message_id === "string" ? row.quoted_message_id : null;
    const newer = db.prepare(`SELECT m.content FROM messages m JOIN commands c
      ON c.group_id=m.group_id AND c.message_id=m.whatsapp_message_id
      WHERE m.group_id=? AND m.rowid>(SELECT rowid FROM messages WHERE group_id=? AND whatsapp_message_id=?)
        AND m.from_me=? AND (m.from_me OR m.sender_id=?) AND c.command IN ('preview','dev_write')`)
      .all(group, group, id, row.from_me, sender);
    if (newer.some(item => isNominationRequest(item.content))) return help("Use a indicação mais recente.");
    pending.offer(id, write, category, source);
    return help([`Confirmar em ${category.emoji} *${displayText(category.name)}*?`, ...details,
      ...(caption ? [`Legenda: ${caption}`] : []),
      "Envie *sim* ou *não* em até 2 minutos."].join("\n"), true);
  };
  const confirm = !choice && (inferred || !match.category || !complete);
  if (category.nomineeType === "person") {
    const name = row.mention_id ? person?.sender_name : row.author_name;
    if (typeof name !== "string" || name.length < 2) return help("Não encontrei o nome. Responda a uma mensagem da pessoa com nome visível neste grupo.");
    if (confirm) return ask([`Indicado: ${name}`]);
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
  if (image && !hasImage) {
    if (isNominationRequest(row.quote)) return retryMedia("Você respondeu a outro comando. Responda à figurinha ou foto original.");
    return retryMedia("Essa categoria aceita fotos ou figurinhas. Envie uma delas.");
  }
  if (!image && hasImage) return help(`${label} aceita texto. Responda a uma frase com\n${retry}`);
  if (hasImage) {
    if (image && row.kind !== "imageMessage" && (row.from_me !== row.own_quote ||
      (!row.from_me && (!row.sender_id || row.sender_id !== row.author_id)))) {
      return retryMedia("Só posso indicar mídia que você enviou. Reenvie a foto ou figurinha no grupo.");
    }
    if (!confirm) details.push(media === "stickerMessage" ? "Mídia: figurinha" : "Mídia: imagem");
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
  if (image && stageMedia?.available?.(source) === false) {
    return retryMedia("Essa mídia não está mais disponível no bot. Reenvie a foto ou figurinha.");
  }
  if (confirm) return ask(details);
  if (image && stageMedia) {
    let reason = "Não consegui ler a mídia. Reenvie a imagem ou figurinha.";
    if (!await stageMedia(source, message => { reason = message; })) return retryMedia(reason);
    details.push("Arquivo recebido no ambiente de testes.");
  }
  return {
    text: summary(details), valid: true,
    nomination: hasImage
      ? { categoryId: category.id, title, caption, type: "image" as const, mediaId: source }
      : { categoryId: category.id, title, caption, type: "text" as const, saidBy },
  };
}
