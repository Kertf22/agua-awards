import { closeSync, fstatSync, openSync, readSync } from "node:fs";

function emptySession() {
  return {
    status: "sem registro",
    connectedAt: 0,
    inserted: 0,
    duplicates: 0,
    batches: 0,
    recent: new Map<number, number>(),
  };
}

function recordEvent(session: ReturnType<typeof emptySession>, line: string, now: number) {
  let event: unknown;
  try {
    event = JSON.parse(line);
  } catch {
    return;
  }
  if (!event || typeof event !== "object" || !("msg" in event) || typeof event.msg !== "string" ||
      !("time" in event) || typeof event.time !== "string") return;
  const timestamp = Date.parse(event.time);
  if (!Number.isFinite(timestamp)) return;
  if (event.msg.startsWith("WhatsApp conectado.")) {
    Object.assign(session, emptySession(), { status: "conectado", connectedAt: timestamp });
  } else if (event.msg.startsWith("WhatsApp desconectado.")) {
    session.status = "desconectado";
    session.connectedAt = 0;
  } else if ("level" in event && event.level === 50) {
    session.status = "erro";
    session.connectedAt = 0;
  } else if (event.msg === "Lote do grupo processado" && session.connectedAt &&
      "inserted" in event && typeof event.inserted === "number" && Number.isSafeInteger(event.inserted) && event.inserted >= 0 &&
      "duplicates" in event && typeof event.duplicates === "number" && Number.isSafeInteger(event.duplicates) && event.duplicates >= 0) {
    session.inserted += event.inserted;
    session.duplicates += event.duplicates;
    session.batches++;
    if (timestamp > now - 60_000) {
      session.recent.set(timestamp, (session.recent.get(timestamp) ?? 0) + event.inserted);
    }
  }
}

/** Read only complete new log lines; each connection starts fresh listener metrics. */
export function createListenerMetrics(path: string) {
  let inode: number | undefined;
  let offset = 0;
  let session = emptySession();
  const buffer = Buffer.alloc(64 * 1024);
  return (now: number) => {
    const fd = openSync(path, "r");
    try {
      const { ino, size } = fstatSync(fd);
      if (ino !== inode || size < offset) {
        inode = ino;
        offset = 0;
        session = emptySession();
      }
      while (offset < size) {
        const bytes = readSync(fd, buffer, 0, Math.min(buffer.length, size - offset), offset);
        const end = buffer.subarray(0, bytes).lastIndexOf(10);
        if (end < 0) break;
        for (const line of buffer.toString("utf8", 0, end).split("\n")) {
          recordEvent(session, line, now);
        }
        offset += end + 1;
      }
    } finally {
      closeSync(fd);
    }
    let lastMinute = 0;
    for (const [time, count] of session.recent) {
      if (time <= now - 60_000) session.recent.delete(time);
      else lastMinute += count;
    }
    const { status, connectedAt, batches, inserted, duplicates } = session;
    return { status, connectedAt, batches, inserted, duplicates, lastMinute };
  };
}
