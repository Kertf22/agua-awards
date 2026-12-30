import { commandText } from "./command-text.ts";
import type { StageMedia } from "./nomination-media.ts";
import { matchCategory } from "./category-match.ts";
import { confirmations, isAnswer } from "./nomination-confirmation.ts";
import { cleanCategoryName } from "../../src/lib/participation.ts";
import type { createParticipantRegistration } from "./participant-registration.ts";
import type { DatabaseSync } from "node:sqlite";
import { jidNormalizedUser, normalizeMessageContent, type WAMessage } from "baileys";
import { connectAwardsMcp } from "./awards-mcp.ts";

/** Handle nomination requests locally so quoted text and mentions never enter a prompt. */
export function isNominationRequest(text: unknown) {
  return typeof text === "string" && /^!agua\s+(?:indica|indique|indicar|nomeia|nomeie)(?:\s|$)/iu.test(commandText(text));
}

/** Keep unverified quotes separate from observed messages and command dispatch. */
export function createPreviewContext(db: DatabaseSync, participants: ReturnType<typeof createParticipantRegistration>) {
  db.exec(`CREATE TABLE IF NOT EXISTS preview_context (
    group_id TEXT NOT NULL, message_id TEXT NOT NULL, sender_name TEXT,
    mention_id TEXT, mention_count INTEGER NOT NULL,
    PRIMARY KEY(group_id, message_id),
    FOREIGN KEY(group_id, message_id) REFERENCES messages(group_id, whatsapp_message_id)
  ) STRICT`);
  db.exec(`CREATE TEMP TABLE IF NOT EXISTS quoted_text (
    group_id TEXT, message_id TEXT, author TEXT, body TEXT, PRIMARY KEY(group_id,message_id)
  ) STRICT;
  CREATE TEMP TABLE IF NOT EXISTS observed_names (
    group_id TEXT, jid TEXT, name TEXT, PRIMARY KEY(group_id,jid)
  ) STRICT`);
  const rememberName = db.prepare("INSERT OR REPLACE INTO observed_names VALUES (?,?,?)");
  const rememberQuote = db.prepare("INSERT INTO quoted_text VALUES (?,?,?,?)");
  const save = db.prepare("INSERT INTO preview_context VALUES (?, ?, ?, ?, ?)");
  return (message: WAMessage) => {
    const { remoteJid, id } = message.key;
    if (!remoteJid || !id) return;
    const body = normalizeMessageContent(message.message);
    const text = body?.conversation ?? body?.extendedTextMessage?.text ?? body?.imageMessage?.caption;
    const name = participants.observe(message, text);
    if (name) {
      for (const jid of [message.key.participant, message.key.participantAlt, message.participant]) {
        if (jid) rememberName.run(remoteJid, jidNormalizedUser(jid), name);
      }
    }
    const context = isNominationRequest(text) ? (body?.extendedTextMessage ?? body?.imageMessage)?.contextInfo : null;
    const mentions = context?.mentionedJid ?? [];
    const quote = context?.quotedMessage;
    const content = quote?.conversation ?? quote?.extendedTextMessage?.text;
    if (context?.stanzaId && context.participant && (!context.remoteJid || context.remoteJid === remoteJid)
      && /^\d+(?::\d+)?@(?:lid|s\.whatsapp\.net)$/u.test(context.participant) && content?.trim()) {
      rememberQuote.run(remoteJid, id, jidNormalizedUser(context.participant), content);
    }
    if (name || mentions.length) save.run(remoteJid, id, name, mentions[0] ? jidNormalizedUser(mentions[0]) : null, mentions.length);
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

/** Prefer the observed original. Embedded quotes require explicit confirmation. */
export async function previewNomination(
  db: DatabaseSync, group: string, id: string, categories = listPreviewCategories,
  stageMedia?: StageMedia, write = false,
) {
  const header = "👀 *Prévia da indicação*";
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
  let choice: ReturnType<typeof pending.take>;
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
  const input = commandText(row.content);
  let args = input.replace(/^!agua\s+\S+\s*/iu, "");
  const firstMention = /^(@\S+)\s+(?=["“])/u.exec(args);
  if (firstMention) {
    if (!row.mention_id) return help("Selecione a pessoa na lista de menções do WhatsApp.");
    args = args.slice(firstMention[0].length);
  }
  // A quoted category has an explicit boundary even when the title is unquoted.
  const loose = /^(["“][^"“”]+["”])\s+([^@"“”][^"“”]*)$/u.exec(args);
  if (loose) args = `${loose[1]} "${loose[2]}"`;
  const quoted = /^["“]/u.test(args);
  const pattern = quoted
    ? /^["“]([^"“”]+)["”](?:\s+(@\S+))?(?:\s+["“]([^"“”]+)["”](?:\s+["“]([^"“”]+)["”])?)?$/u
    : /^([^"“”]*?)(?:\s+["“]([^"“”]+)["”](?:\s+["“]([^"“”]+)["”])?)?$/u;
  const complete = pattern.exec(args);
  // Repair only a missing closing caption quote, never guess where a category ends.
  const parsed = complete ?? pattern.exec(args + '"');
  const explicitAuthor = parsed?.[quoted ? 4 : 3];
  let caption = displayText(parsed?.[quoted ? 3 : 2] ?? "") || undefined;
  if (!complete && parsed && !caption) return help('Faltou fechar as aspas da categoria. Use !agua indicar "Nome da categoria".');
  if (!parsed) return help('Não consegui separar categoria e legenda. Use !agua indicar "Categoria" "Legenda".');
  if (caption && caption.length > 280) return help(`A legenda tem ${caption.length} caracteres. Reduza para até 280 caracteres.`);
  let requested = parsed[1].trim();
  if (!row.mention_id && (quoted ? parsed[2] : /(?:^|\s)@\S+/u.test(requested))) return help("Selecione a pessoa na lista de menções do WhatsApp.");
  if (!quoted && row.mention_id) requested = requested.replace(/(?:^|\s)@\S+(?=\s|$)/u, " ").trim();
  // Keep earlier commands working without splitting names like "Prêmio para todos".
  if (!quoted && (!/^!agua\s+indicar\b/iu.test(input) || /^(?:essa|esta|esse|este)\s/iu.test(requested))) {
    requested = requested.replace(/^(?:(?:essa|esta|esse|este)\s+\S+\s+)?(?:para|pra|na|no|em)\s+(?:(?:a|o)\s+)?(?:categoria\s+)?/iu, "");
  }
  if (!requested || requested.length > 402 || !cleanCategoryName(requested)) {
    return help('Informe a categoria. Exemplo: !agua indicar "Frase do ano" ou !agua indicar 1.');
  }
  const missing = !row.mention_id && row.quoted_message_id && !row.quote_kind && row.kind !== "imageMessage";
  const embedded = missing ? db.prepare("SELECT author, body FROM quoted_text WHERE group_id=? AND message_id=?").get(group, id) : undefined;
  if (embedded) {
    row.quote = embedded.body;
    row.author_id = embedded.author;
    row.quote_kind = "conversation";
  } else if (missing) {
    return help("Não encontrei a frase ou mídia no histórico deste grupo. Reenvie a mídia ou use !agua indicar 1 \"Frase\" \"Autor\".");
  }
  const season = await categories().catch(() => null);
  if (!season) return help("Não consegui consultar as categorias agora. Tente enviar a indicação de novo em alguns segundos.");
  if (!season.length) return help('Nenhuma categoria disponível. Consulte !agua categorias ou crie uma com !agua criar frase "Frase do ano".');
  // Prefer the full category, then the longest exact word prefix. Never guess a split from fuzzy matches.
  if (!quoted && !caption && !season.some(item => cleanCategoryName(item.name) === cleanCategoryName(requested))) {
    const words = requested.split(/\s+/u);
    const names = new Set(season.map(item => cleanCategoryName(item.name)));
    for (let i = Math.min(60, words.length - 1); i > 0; i--) {
      const prefix = words.slice(0, i).join(" ");
      if (names.has(cleanCategoryName(prefix)) || (i === 1 && /^#?\d+$/u.test(prefix))) {
        requested = prefix;
        caption = displayText(words.slice(i).join(" "));
        break;
      }
    }
  }
  if (caption && caption.length > 280) return help("A indicação deve ter até 280 caracteres.");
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
  const audio = category.nomineeType === "audio";
  const image = category.nomineeType === "image";
  const mediaCategory = image || audio;
  const freeText = category.nomineeType === "text";
  const label = `*${displayText(category.name)}*`;
  const retry = `!agua indicar ${season.indexOf(category) + 1}${caption ? ` "${caption}"` : ""}`;
  const retryMedia = (reason: string) => help(`${reason}\nPara indicar em ${label}, use\n${retry}`);
  const manual = !mediaCategory && category.nomineeType !== "person" && !row.quoted_message_id && row.kind !== "imageMessage" ? caption : undefined;
  if (explicitAuthor && mediaCategory) {
    const media = audio ? "um áudio" : "uma imagem, figurinha ou GIF";
    return retryMedia(`${label} exige ${media} e não aceita autor separado. Para indicar uma frase com autor, escolha uma categoria de frase em !agua categorias. Para usar esta categoria, responda à mídia que você enviou.`);
  }
  if (explicitAuthor && category.nomineeType === "person") return help(`${label} é uma categoria de pessoa. Marque o contato com @ ou responda à mensagem dele, sem informar o autor entre aspas.`);
  if (explicitAuthor && freeText) return help("Texto livre usa apenas o título. Para incluir autor, escolha uma categoria de frase.");
  if (explicitAuthor && (!manual || row.mention_id)) return help('Para informar o autor, envie sem responder: !agua indicar 1 "Frase" "Autor".');
  const split = manual && !freeText && !explicitAuthor && !row.mention_id ? /^(.+)\s+[-–—]\s+(.+)$/u.exec(manual) : null;
  const phrase = manual ? (split?.[1] ?? manual).trim() : undefined;
  const author = explicitAuthor ? displayText(explicitAuthor) : split?.[2].trim();
  if (manual) {
    if (!phrase || phrase.length < 2) return help("Use de 2 a 280 caracteres para a indicação.");
    if (!freeText && !row.mention_id && (!author || author.length > 60)) return help('Informe o autor com até 60 caracteres. Use !agua indicar 1 "Frase" "Autor".');
    caption = undefined;
  }
  const inferred = !manual && !choice && !row.mention_id && !row.quoted_message_id && row.kind !== "imageMessage";
  if (inferred && category.nomineeType === "person") return help(`${label} é uma categoria de pessoas. Selecione alguém com @ ou responda à mensagem da pessoa com\n${retry}`);
  if (inferred && audio) return help(`Responda ao seu áudio com ${retry}`);
  if (inferred && freeText) return help(`Informe o texto. Exemplo: ${retry} "A viagem surpresa"`);
  if (inferred) {
    const recent = db.prepare(`SELECT prev.whatsapp_message_id FROM messages prev JOIN messages cmd
      ON cmd.group_id=prev.group_id AND cmd.whatsapp_message_id=?
      WHERE prev.group_id=? AND prev.rowid<cmd.rowid
        AND prev.sent_at_seconds BETWEEN cmd.sent_at_seconds-300 AND cmd.sent_at_seconds
        AND prev.kind IN (?,?) AND NOT is_bot_command(prev.content)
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
  const target = row.mention_id ?? row.author_id;
  const registeredName = typeof target === "string"
    ? db.prepare("SELECT name FROM roster_mentions WHERE group_id=? AND jid=?").get(group, target)?.name : undefined;
  const person = typeof target === "string" ? db.prepare(`SELECT ctx.sender_name, m.from_me FROM messages m
    JOIN preview_context ctx ON ctx.group_id=m.group_id AND ctx.message_id=m.whatsapp_message_id
    WHERE m.group_id=? AND m.sender_id=? AND ctx.sender_name IS NOT NULL ORDER BY m.rowid DESC LIMIT 1`).get(group, target) : undefined;
  const knownName = registeredName || (typeof target === "string"
    ? db.prepare("SELECT name FROM observed_names WHERE group_id=? AND jid=?").get(group, target)?.name : undefined)
    || (row.mention_id ? person?.sender_name : row.author_name || person?.sender_name);
  if (embedded) row.author_name = knownName || "Autor não identificado";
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
    pending.offer(id, write, category, source, mediaCategory ? null : summary(details));
    return help([`Confirmar em ${category.emoji} *${displayText(category.name)}*?`, ...details,
      ...(caption ? [`Legenda: ${caption}`] : []),
      "Envie *sim* ou *não* em até 2 minutos."].join("\n"), true);
  };
  const changed = (details: string[]) => choice?.preview != null && choice.preview !== summary(details);
  const retryChanged = () => help("A indicação mudou desde a confirmação. Confira o original e envie o comando novamente.");
  const confirm = !choice && (embedded || manual || inferred || !match.category || !complete);
  if (category.nomineeType === "person") {
    const name = knownName;
    if (!name && registeredName === "") return help("A pessoa está cadastrada, mas falta o nome. Peça que ela envie uma mensagem no grupo e tente novamente.");
    if (typeof name !== "string" || name.length < 2) return help("Não encontrei o nome. Responda a uma mensagem da pessoa com nome visível neste grupo.");
    if (embedded) return help("Para indicar uma pessoa sem histórico, selecione o contato com @.");
    if (changed([`Indicado: ${name}`])) return retryChanged();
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
  const hasAudio = media === "audioMessage";
  const hasImage = media === "imageMessage" || media === "stickerMessage" || media === "videoMessage";
  if (audio && !hasAudio) return retryMedia("Essa categoria aceita áudio. Responda a um áudio seu.");
  if (!audio && hasAudio) return help(`${label} não aceita áudio. Consulte !agua categorias.`);
  const source = row.kind === "imageMessage" ? id : String(row.quoted_message_id);
  let title = hasAudio ? "Áudio do WhatsApp" : media === "videoMessage" ? "GIF do WhatsApp" : media === "stickerMessage" ? "Figurinha do WhatsApp" : "Imagem do WhatsApp";
  let saidBy = participant(row.author_name, row.author_id, row.own_quote);
  if (image && !hasImage) {
    if (isNominationRequest(row.quote)) return retryMedia("Você respondeu a outro comando. Responda à figurinha ou foto original.");
    return retryMedia("Essa categoria aceita fotos ou figurinhas. Envie uma delas.");
  }
  if (!mediaCategory && hasImage) return help(`${label} aceita texto. Responda a uma frase com\n${retry}`);
  if (hasImage || hasAudio) {
    if (mediaCategory && row.kind !== "imageMessage" && (row.from_me !== row.own_quote ||
      (!row.from_me && (!row.sender_id || row.sender_id !== row.author_id)))) {
      return retryMedia("Só posso indicar mídia que você enviou. Reenvie a mídia no grupo.");
    }
    if (!confirm) details.push(hasAudio ? "Mídia: áudio" : media === "stickerMessage" ? "Mídia: figurinha" : "Mídia: imagem");
  } else if (phrase) {
    title = phrase;
    saidBy = author ?? String(knownName ?? "");
    if (!freeText && !saidBy) return help("Não encontrei o autor marcado. Informe o nome entre aspas.");
    if (freeText) details.push(`Texto: ${title}`);
    else details.push(`Frase: “${title}”`, `Autor: ${saidBy}`);
  } else if (row.quoted_message_id) {
    if (typeof row.quote !== "string" || !row.quote.trim()) return help("Não encontrei a frase no histórico deste grupo. Responda a uma mensagem de texto capturada pelo bot.");
    if (row.quote_kind !== "conversation" && row.quote_kind !== "extendedTextMessage") {
      return help("Responda a uma mensagem de texto, imagem ou figurinha.");
    }
    if (embedded) details.push("Citação sem original no histórico. Confira a frase e o autor.");
    const quote = displayText(row.quote);
    title = quote;
    if (freeText) details.push(`Texto: ${quote.slice(0, 280)}`);
    else details.push(`Frase: “${quote.slice(0, 500)}${quote.length > 500 ? "…" : ""}”`,
      `Autor: ${participant(row.author_name, row.author_id, row.own_quote)}`);
  }
  if (!phrase && typeof row.mention_id === "string") {
    const mentioned = participant(knownName, row.mention_id, person?.from_me);
    details.push(`Indicado: ${mentioned}`);
    if (!row.quoted_message_id && !hasImage) title = saidBy = mentioned;
  }
  if (mediaCategory && stageMedia?.available?.(source) === false) {
    return retryMedia("Essa mídia não está mais disponível no bot. Reenvie a mídia.");
  }
  if (changed(details)) return retryChanged();
  if (confirm) return ask(details);
  if (mediaCategory && stageMedia) {
    let reason = "Não consegui ler a mídia. Reenvie a imagem ou figurinha.";
    if (!await stageMedia(source, message => { reason = message; })) return retryMedia(reason);
    details.push("Arquivo recebido no ambiente de testes.");
  }
  return {
    text: summary(details), valid: true,
    nomination: hasImage || hasAudio
      ? { categoryId: category.id, title, caption, type: hasAudio ? "audio" as const : "image" as const, mediaId: source }
      : { categoryId: category.id, title, caption, type: "text" as const, saidBy: freeText ? undefined : saidBy },
  };
}
