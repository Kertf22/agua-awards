import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { parseGroupJid } from "./group-inbox.ts";
import { createListenerMetrics } from "./listener-metrics.ts";

const logPath = "data/bot.log";

function cell(value: unknown) {
  return String(value ?? "—").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ");
}

function createSessionView() {
  const readMetrics = createListenerMetrics(logPath);
  let nextProbe = 0;
  let writer = "não verificado";
  return (now: number, main: boolean) => {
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
      return {
        connected: writer === "ativo" && stats.status === "conectado",
        state: `Gravador: ${writer}  ·  Último estado: ${stats.status}  ·  Uptime: ${uptime}`,
        history: `Logs retidos: ${stats.disconnects} desconexões  ·  ${stats.failures} falhas`,
        traffic: main ? `${stats.status === "sem registro" ? "Logs" : "Sessão"}: ${stats.inserted} novas  ·  ${stats.duplicates} duplicadas  ·  ${stats.batches} lotes  ·  ${stats.lastMinute} novas/60s` : undefined,
      };
    } catch {
      return { connected: false, state: "Métricas indisponíveis · verifique data/bot.log" };
    }
  };
}

function createInboxView(db: DatabaseSync, group: string, previews: boolean) {
  const version = db.prepare("PRAGMA data_version");
  const count = db.prepare("SELECT count(*) AS total FROM messages WHERE group_id = ?");
  const recent = db.prepare(`SELECT time(sent_at_seconds,'unixepoch','localtime') AS sent, kind, from_me,
    CASE WHEN ? THEN substr(content,1,120) END AS preview
    FROM messages WHERE group_id=? ORDER BY rowid DESC LIMIT 5`);
  let previousVersion: unknown;
  let snapshot: string[] = [];
  return () => {
    const current = version.get()?.data_version;
    if (current !== previousVersion) {
      const rows = recent.all(Number(previews), group);
      const total = count.get(group)?.total;
      snapshot = [
        `MENSAGENS  /  ${total} ${total === 1 ? "salva" : "salvas"}${previews ? "  ·  PRÉVIAS ATIVAS" : ""}`,
        "HORA      DIREÇÃO    TIPO",
        ...rows.map(row => `${cell(row.sent).padEnd(10)}${row.from_me ? "↑ saída    " : "↓ entrada  "}${cell(row.kind)}${previews ? `  ${cell(row.preview)}` : ""}`),
        ...(!rows.length ? ["Nenhuma mensagem registrada."] : []),
      ];
      previousVersion = current;
    }
    return snapshot;
  };
}

function renderOnlyCommands(db: DatabaseSync, group: string) {
  const queue = db.prepare(`SELECT count(*) FILTER (WHERE status='pending') AS pending,
    count(*) FILTER (WHERE status='processing') AS processing,
    count(*) FILTER (WHERE status='completed') AS completed,
    count(*) FILTER (WHERE status='failed') AS failed FROM commands WHERE group_id=?`).get(group);
  const usage = db.prepare(`SELECT count(*) AS calls, coalesce(sum(tokens),0) AS tokens,
    round(avg(elapsed_ms)) AS latency FROM luna_requests l JOIN commands c ON c.id=l.command_id
    WHERE c.group_id=? AND l.started_at >= unixepoch('now','localtime','start of day','utc')`).get(group);
  const jobs = db.prepare(`SELECT time(c.created_at,'unixepoch','localtime') AS hora,
    c.command, l.intent, c.status, l.elapsed_ms, l.tokens, c.failure
    FROM commands c LEFT JOIN luna_requests l ON c.id=l.command_id
    WHERE c.group_id=? ORDER BY c.id DESC LIMIT 8`).all(group);
  return [
    `Fila: ${queue?.pending}  ·  Em execução: ${queue?.processing}  ·  OK: ${queue?.completed}  ·  Falhas: ${queue?.failed}`,
    `Luna hoje: ${usage?.calls} chamadas  ·  ${usage?.tokens} tokens  ·  Média: ${usage?.latency ?? "—"} ms`,
    "HORA      COMANDO         INTENÇÃO        ESTADO        MS       TOKENS",
    ...jobs.map(job => [job.hora, job.command, job.intent, job.status, job.elapsed_ms, job.tokens]
      .map((value, i) => cell(value).padEnd([10, 16, 16, 14, 9, 7][i])).join("") + (job.failure ? `  ${cell(job.failure)}` : "")),
    ...(!jobs.length ? ["Nenhum comando registrado."] : []),
  ];
}

/** Read one group's SQLite inbox and the shared listener log without opening WhatsApp. */
export function runGroupMonitor(mode: "main" | "only") {
  const main = mode === "main";
  const group = parseGroupJid(main ? process.env.WHATSAPP_GROUP_JID : process.env.WHATSAPP_TEST_GROUP_JID);
  const db = new DatabaseSync(main ? "data/messages.sqlite" : "data/test-messages.sqlite", { readOnly: true });
  db.exec("PRAGMA busy_timeout=1000");
  const tty = process.stdout.isTTY;
  const inbox = createInboxView(db, group, Boolean(main && tty && process.argv.includes("--messages")));
  const session = createSessionView();
  function render() {
    const now = Date.now();
    const width = tty ? process.stdout.columns - 1 : 100;
    const accent = main ? 36 : 35;
    function line(text: string, color = 0) {
      const visible = tty && text.length > width ? `${text.slice(0, Math.max(0, width - 1))}…` : text;
      return color && tty && process.env.NO_COLOR === undefined ? `\x1b[1;${color}m${visible}\x1b[0m` : visible;
    }
    const { state, connected, history, traffic } = session(now, main);
    const rows = [
      line(`ÁGUA AWARDS  /  ${main ? "Grupo da Água" : "Grupo teste"}  ·  ${new Date(now).toLocaleTimeString("pt-BR")}`, accent),
      line("─".repeat(Math.max(0, Math.min(width, 80))), 90),
      line("SESSÃO  /  WhatsApp compartilhado", accent),
      line(state, connected ? 32 : 33),
    ];
    if (history) rows.push(line(history));
    try {
      const [heading, ...events] = inbox();
      rows.push("", line(heading, accent), ...events.map(event => line(event)));
    } catch {
      rows.push("", line("Mensagens indisponíveis · verifique o SQLite", 33));
    }
    rows.push("", line(main ? "BOT  /  Somente captura" : "BOT  /  Comandos e Luna", accent));
    if (main) {
      if (traffic) rows.push(line(traffic));
    } else {
      try {
        rows.push(...renderOnlyCommands(db, group).map(row => line(row)));
      } catch {
        rows.push(line("Comandos indisponíveis · verifique a sandbox", 33));
      }
    }
    const frame = tty ? rows.slice(0, process.stdout.rows).join("\x1b[K\n") : rows.join("\n");
    process.stdout.write(tty ? `\x1b[H${frame}\x1b[J` : `${frame}\n`);
  }
  render();
  if (tty) setInterval(render, 2000);
  else db.close();
}
