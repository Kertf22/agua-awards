import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { logArchives } from "./rotating-log.ts";

function emptySession() {
  return {
    status: "sem registro",
    disconnects: 0,
    failures: 0,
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
    const { failures, disconnects } = session;
    Object.assign(session, emptySession(), { failures, disconnects, status: "conectado", connectedAt: timestamp });
  } else if (event.msg.startsWith("WhatsApp desconectado.")) {
    session.disconnects++;
    session.status = "desconectado";
    session.connectedAt = 0;
  } else if ("level" in event && event.level === 50) {
    session.failures++;
    session.status = "erro";
    session.connectedAt = 0;
  } else if (event.msg === "Lote do grupo processado" &&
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
  function readLines(fd: number, size: number, start: number, now: number) {
    let cursor = start;
    while (cursor < size) {
      const bytes = readSync(fd, buffer, 0, Math.min(buffer.length, size - cursor), cursor);
      const end = buffer.subarray(0, bytes).lastIndexOf(10);
      if (end < 0) break;
      for (const line of buffer.toString("utf8", 0, end).split("\n")) {
        recordEvent(session, line, now);
      }
      cursor += end + 1;
    }
    return cursor;
  }

  return (now: number) => {
    const fd = openSync(path, "r");
    try {
      const { ino, size } = fstatSync(fd);
      if (ino !== inode || size < offset) {
        session = emptySession();
        for (const index of logArchives(path)) {
          const archive = openSync(`${path}.${index}`, "r");
          try {
            readLines(archive, fstatSync(archive).size, 0, now);
          } finally {
            closeSync(archive);
          }
        }
        inode = ino;
        offset = 0;
      }
      offset = readLines(fd, size, offset, now);
    } finally {
      closeSync(fd);
    }
    let lastMinute = 0;
    for (const [time, count] of session.recent) {
      if (time <= now - 60_000) session.recent.delete(time);
      else lastMinute += count;
    }
    const { status, connectedAt, batches, inserted, duplicates } = session;
    return { status, connectedAt, batches, inserted, duplicates, lastMinute,
      failures: session.failures, disconnects: session.disconnects };
  };
}
