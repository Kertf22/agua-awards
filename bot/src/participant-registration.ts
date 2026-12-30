import { commandText } from "./command-text.ts";
import { isAnswer } from "./nomination-confirmation.ts";
import { createActorCapture } from "./sandbox-access.ts";
import type { DatabaseSync } from "node:sqlite";
import { jidDecode, type Contact, type WAMessage } from "baileys";

/** Legacy command reports status only. Its argument is never a profile name. */
export function isParticipantRegistration(text: unknown) {
  return typeof text === "string" && /^!agua\s+(?:cadastro|cadastrar)(?:\s|$)/iu.test(text.trim());
}

/** Keep the exact phone JID, including Brazilian accounts without a ninth digit. Never infer a phone from a LID. */
export function whatsappPhone(source?: string | null) {
  const jid = source && jidDecode(source);
  if (!jid || jid.server !== "s.whatsapp.net" || !/^[1-9]\d{7,14}$/.test(jid.user)) return null;
  return `+${jid.user}`;
}

export function profileName(value?: string | null) {
  const name = value?.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim().replace(/\s+/gu, " ");
  if (!name || name.replace(/\D/g, "").length >= 8) return null;
  return Array.from(name).slice(0, 60).join("");
}

/** Sync the linked account on connection and other senders only when they invoke the bot. */
export function createParticipantRegistration(db: DatabaseSync, group: string) {
  db.exec(`CREATE TEMP TABLE IF NOT EXISTS roster_mentions (
    group_id TEXT NOT NULL, jid TEXT NOT NULL, phone TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(group_id,jid)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS sandbox_participants (
    group_id TEXT NOT NULL, phone TEXT NOT NULL, name TEXT NOT NULL,
    PRIMARY KEY (group_id, phone)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS registration_results (
    group_id TEXT NOT NULL, message_id TEXT NOT NULL, registered INTEGER NOT NULL,
    PRIMARY KEY (group_id, message_id)
  ) STRICT`);
  const captureActor = createActorCapture(db, group);
  const register = db.prepare(`INSERT INTO sandbox_participants(group_id,phone,name,actor_id) VALUES (?,?,?,lower(hex(randomblob(16))))
    ON CONFLICT(group_id,phone) DO UPDATE SET name=excluded.name WHERE name<>excluded.name`);
  const record = db.prepare("INSERT INTO registration_results VALUES (?,?,?)");
  const known = db.prepare("SELECT name FROM sandbox_participants WHERE group_id=? AND phone=?");
  let getAccount: () => Contact | undefined = () => undefined;

  function sync(phone: string | null, name: string | null) {
    if (!phone) return name;
    if (name) register.run(group, phone, name);
    const saved = name ?? known.get(group, phone)?.name;
    return typeof saved === "string" ? saved : null;
  }

  return {
    ownerProfile() {
      const me = getAccount();
      const phone = whatsappPhone(me?.id) ?? whatsappPhone(me?.phoneNumber);
      const name = profileName(me?.name);
      return phone && name ? { phone, name } : null;
    },
    connect(account: () => Contact | undefined) {
      getAccount = account;
      const me = getAccount();
      const phone = whatsappPhone(me?.id) ?? whatsappPhone(me?.phoneNumber);
      return Boolean(phone && sync(phone, profileName(me?.name)));
    },
    observe(message: WAMessage, text?: string | null) {
      const { id, remoteJid, fromMe, participant, participantAlt } = message.key;
      if (remoteJid !== group || !id) return null;
      const me = fromMe ? getAccount() : undefined;
      const name = profileName(me?.name) ?? profileName(message.pushName);
      if (text) text = commandText(text);
      if (!text || (!/^!agua\s+\S/iu.test(text.trim()) &&
        (!(/^\d{1,6}$/u.test(text.trim()) || isAnswer(text)) || !db.prepare("SELECT 1 FROM commands WHERE group_id=? AND message_id=?").get(group, id)))) return name;
      const phone = fromMe ? whatsappPhone(me?.id) ?? whatsappPhone(me?.phoneNumber)
        : whatsappPhone(participant) ?? whatsappPhone(participantAlt) ?? whatsappPhone(message.participant);
      const saved = sync(phone, name);
      if (phone && saved) captureActor(id, phone);
      if (isParticipantRegistration(text)) record.run(group, id, Number(Boolean(phone && saved)));
      return saved;
    },
  };
}
