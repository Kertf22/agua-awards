import { DatabaseSync } from "node:sqlite";
import { parseGroupJid } from "./group-inbox.ts";

const group = parseGroupJid(process.env.WHATSAPP_TEST_GROUP_JID);
const db = new DatabaseSync("data/test-messages.sqlite", { readOnly: true });
db.exec("PRAGMA busy_timeout=1000");
const totals = db.prepare(`SELECT count(*) AS calls, coalesce(sum(tokens),0) AS tokens,
  round(avg(elapsed_ms)) AS latency FROM luna_requests l JOIN commands c ON c.id=l.command_id
  WHERE c.group_id=? AND l.started_at >= unixepoch('now','localtime','start of day','utc')`);
const jobs = db.prepare(`SELECT time(c.created_at,'unixepoch','localtime') AS hora,
  c.command AS comando, l.intent AS intenção, c.status AS estado, l.elapsed_ms AS ms,
  l.tokens, c.failure AS erro FROM commands c LEFT JOIN luna_requests l ON c.id=l.command_id
  WHERE c.group_id=? ORDER BY c.id DESC LIMIT 8`);
const events = db.prepare(`SELECT time(sent_at_seconds,'unixepoch','localtime') AS hora,
  CASE WHEN from_me THEN 'saída' ELSE 'entrada' END AS origem, kind AS tipo
  FROM messages WHERE group_id=? ORDER BY rowid DESC LIMIT 5`);

function render() {
  if (process.stdout.isTTY) process.stdout.write("\x1b[2J\x1b[H");
  console.log("ÁGUA AWARDS  ·  Meu only  ·  monitor SQLite  · ", new Date().toLocaleTimeString("pt-BR"));
  try {
    const usage = totals.get(group);
    console.log(`Luna low hoje · chamadas: ${usage?.calls} · tokens: ${usage?.tokens} · média: ${usage?.latency ?? "—"} ms`);
    console.log("\nHORA      COMANDO      INTENÇÃO     ESTADO        TEMPO     TOKENS");
    for (const job of jobs.all(group)) {
      const cells = [job.hora, job.comando, job.intenção, job.estado, job.ms, job.tokens];
      const widths = [10, 13, 13, 14, 10, 6];
      console.log(cells.map((cell, index) => String(cell ?? "—").padEnd(widths[index])).join(""));
      if (job.erro) console.log(`          Falha: ${job.erro}`);
    }
    console.log("\nEVENTOS RECENTES");
    for (const event of events.all(group)) console.log(`${event.hora}  ${event.origem}  ${event.tipo}`);
  } catch {
    console.error("Não foi possível atualizar as métricas do Meu only.");
  }
}

render();
if (process.stdout.isTTY) setInterval(render, 2000);
else db.close();
