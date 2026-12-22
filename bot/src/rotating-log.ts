import { appendFileSync, closeSync, fstatSync, openSync, readdirSync, renameSync, unlinkSync } from "node:fs";
import { basename, dirname } from "node:path";

/** Return numbered bot log archives, oldest first. */
export function logArchives(path: string) {
  const prefix = `${basename(path)}.`;
  return readdirSync(dirname(path))
    .filter(name => name.startsWith(prefix))
    .map(name => name.slice(prefix.length))
    .filter(suffix => /^[1-9]\d*$/.test(suffix) && Number.isSafeInteger(Number(suffix)))
    .map(Number).sort((a, b) => b - a);
}

/** Single-writer Pino destination. Rotate before a full JSON line crosses the byte limit. */
export function createRotatingLog(path: string, maxBytes: number, keep: number) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || !Number.isSafeInteger(keep) || keep < 1 || keep > 100) {
    throw new Error("BOT_LOG_MAX_BYTES deve ser inteiro positivo e BOT_LOG_KEEP deve ser de 1 a 100.");
  }
  for (const index of logArchives(path)) {
    if (index > keep) unlinkSync(`${path}.${index}`);
  }
  let fd = openSync(path, "a", 0o600);
  let size = fstatSync(fd).size;
  return {
    write(line: string) {
      const bytes = Buffer.byteLength(line);
      if (size && size + bytes > maxBytes) {
        for (const index of logArchives(path)) {
          if (index >= keep) unlinkSync(`${path}.${index}`);
          else renameSync(`${path}.${index}`, `${path}.${index + 1}`);
        }
        renameSync(path, `${path}.1`);
        closeSync(fd);
        fd = openSync(path, "a", 0o600);
        size = 0;
      }
      appendFileSync(fd, line);
      size += bytes;
    },
    close() { closeSync(fd); },
  };
}
