import { DatabaseSync } from "node:sqlite";
import { parseGroupJid } from "./group-inbox.ts";

const group = parseGroupJid(process.env.WHATSAPP_GROUP_JID);
const db = new DatabaseSync("data/messages.sqlite", { readOnly: true });
const rows = db.prepare(`
  SELECT datetime(sent_at_seconds, 'unixepoch', 'localtime') AS horario,
         CASE WHEN from_me THEN 'Eu' ELSE sender_id END AS autor,
         kind AS tipo, content AS texto
  FROM messages WHERE group_id = ?
  ORDER BY sent_at_seconds DESC, rowid DESC LIMIT 20
`).all(group);
db.close();
console.table(rows.reverse());
