import { spawnSync } from "node:child_process";
import { createListenerMetrics } from "./listener-metrics.ts";
import { DatabaseSync } from "node:sqlite";
import { parseGroupJid } from "./group-inbox.ts";

const group = parseGroupJid(process.env.WHATSAPP_GROUP_JID);
const db = new DatabaseSync("data/messages.sqlite", { readOnly: true });
db.exec("PRAGMA busy_timeout = 1000");
const version = db.prepare("PRAGMA data_version");
const count = db.prepare("SELECT count(*) AS total FROM messages WHERE group_id = ?");
const showMessages = process.stdout.isTTY && process.argv.includes("--messages");
const recent = db.prepare(`
  SELECT time(sent_at_seconds, 'unixepoch', 'localtime') AS sent, kind, from_me,
         CASE WHEN ? THEN substr(content, 1, 120) END AS preview
  FROM messages WHERE group_id = ? ORDER BY rowid DESC LIMIT 5
`);

const logPath = "data/bot.log";
const readMetrics = createListenerMetrics(logPath);
let nextProbe = 0;
let writer = "não verificado";

function color(text: string, code: number) {
  return process.stdout.isTTY && process.env.NO_COLOR === undefined
    ? `\x1b[${code}m${text}\x1b[0m` : text;
}

function preview(value: unknown) {
  return typeof value === "string" ? value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ") : "";
}

function renderMetrics(now: number) {
  if (now >= nextProbe) {
    const probe = spawnSync("lsof", ["-Fpa", logPath], { encoding: "utf8", timeout: 1000 });
    nextProbe = now + 10_000;
    if (probe.error || probe.stderr || probe.status === null) writer = "não verificado";
    else writer = /^a[wu]$/m.test(probe.stdout) ? "ativo" : "ausente";
  }
  try {
    const stats = readMetrics(now);
    const seconds = Math.max(0, Math.floor((now - stats.connectedAt) / 1000));
    const uptime = stats.connectedAt && writer === "ativo"
      ? [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(part => String(part).padStart(2, "0")).join(":") : "—";
    return [
      `Gravador: ${color(writer, writer === "ativo" ? 32 : 33)}  ·  Último estado WA: ${color(stats.status, stats.status === "conectado" && writer === "ativo" ? 32 : 31)}  ·  Uptime: ${uptime}`,
      `Novas (60s): ${stats.lastMinute}  ·  ${stats.status === "sem registro" ? "Logs" : "Sessão"}: novas ${stats.inserted} / duplicadas ${stats.duplicates} / lotes ${stats.batches}`,
      color(`Logs retidos: ${stats.disconnects} desconexões  ·  ${stats.failures} falhas`, stats.failures ? 31 : stats.disconnects ? 33 : 90),
    ].join("\n");
  } catch {
    return "Métricas indisponíveis: verifique data/bot.log";
  }
}

let sandboxDb: DatabaseSync | undefined;
function renderCommandQueue() {
  try {
    sandboxDb ??= new DatabaseSync("data/test-messages.sqlite", { readOnly: true });
    const row = sandboxDb.prepare(`SELECT
      count(*) FILTER (WHERE status='pending') AS pending,
      count(*) FILTER (WHERE status='processing') AS processing,
      count(*) FILTER (WHERE status='completed') AS completed,
      count(*) FILTER (WHERE status='failed') AS failed FROM commands`).get();
    if (!row) return;
    return `Sandbox · comandos  |  fila ${row.pending}  |  executando ${row.processing}  |  ${color(`OK ${row.completed}`, 32)}  |  ${color(`falhas ${row.failed}`, row.failed ? 31 : 90)}`;
  } catch {
    return "Sandbox · fila indisponível";
  }
}

let previousVersion: unknown;
let snapshot = "";

function renderInbox() {
  const current = version.get()?.data_version;
  if (current !== previousVersion) {
    const total = count.get(group)?.total;
    const rows = recent.all(Number(Boolean(showMessages)), group).map(row =>
      `  ${row.sent ?? "--:--:--"}   ${row.from_me ? "saída  " : "entrada"}   ${preview(row.kind)}  ${preview(row.preview)}`
    );
    snapshot = [
      `Mensagens salvas: ${total}`,
      "Últimos registros · hora de envio local",
      ...rows,
    ].join("\n");
    previousVersion = current;
  }
  if (process.stdout.isTTY) process.stdout.write("\x1b[2J\x1b[H");
  console.log(color("ÁGUA AWARDS  ·  SQLite  · ", 36), new Date().toLocaleTimeString("pt-BR"),
    showMessages ? color(" · PRÉVIAS ATIVAS", 33) : "");
  console.log(renderMetrics(Date.now()));
  console.log(renderCommandQueue());
  console.log(snapshot);
}

renderInbox();
if (process.stdout.isTTY) setInterval(renderInbox, 2000);
else {
  db.close();
  sandboxDb?.close();
}
