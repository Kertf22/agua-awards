import { DatabaseSync } from "node:sqlite";
import { parseGroupJid } from "./group-inbox.ts";

const group = parseGroupJid(process.env.WHATSAPP_GROUP_JID);
const db = new DatabaseSync("data/messages.sqlite", { readOnly: true });
db.exec("PRAGMA busy_timeout = 1000");
const version = db.prepare("PRAGMA data_version");
const count = db.prepare("SELECT count(*) AS total FROM messages WHERE group_id = ?");
const recent = db.prepare(`
  SELECT time(sent_at_seconds, 'unixepoch', 'localtime') AS sent, kind, from_me
  FROM messages WHERE group_id = ? ORDER BY rowid DESC LIMIT 5
`);

let previousVersion: unknown;
let snapshot = "";

function renderInbox() {
  const current = version.get()?.data_version;
  if (current !== previousVersion) {
    const total = count.get(group)?.total;
    const rows = recent.all(group).map(row =>
      `  ${row.sent ?? "--:--:--"}   ${row.from_me ? "saída  " : "entrada"}   ${row.kind}`
    );
    snapshot = [
      `Mensagens salvas: ${total}`,
      "Últimos registros · hora de envio local",
      ...rows,
    ].join("\n");
    previousVersion = current;
  }
  if (process.stdout.isTTY) process.stdout.write("\x1b[2J\x1b[H");
  console.log("ÁGUA AWARDS  ·  SQLite  · ", new Date().toLocaleTimeString("pt-BR"));
  console.log(snapshot);
}

renderInbox();
if (process.stdout.isTTY) setInterval(renderInbox, 2000);
else db.close();
