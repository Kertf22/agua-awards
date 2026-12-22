import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createListenerMetrics } from "../src/listener-metrics.ts";

test("conta lotes completos uma vez, expira a janela e reinicia ao reconectar", t => {
  const dir = mkdtempSync(join(tmpdir(), "agua-metrics-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const path = join(dir, "bot.log");
  const read = createListenerMetrics(path);
  const now = Date.parse("2026-01-02T12:30:00Z");
  const event = (msg: string, time = now) => JSON.stringify({ msg, time: new Date(time), inserted: 3, duplicates: 1 });
  const connect = "WhatsApp conectado. Monitorando o grupo configurado.";
  const batch = event("Lote do grupo processado");
  writeFileSync(path, `${event(connect)}\ninválido\n${batch}\n${batch}`);
  assert.equal(read(now).inserted, 3);
  appendFileSync(path, "\n");
  assert.deepEqual(read(now), {
    status: "conectado", disconnects: 0, failures: 0, connectedAt: now, batches: 2, inserted: 6, duplicates: 2, lastMinute: 6,
  });
  assert.equal(read(now + 60_000).lastMinute, 0);
  appendFileSync(path, `${event("WhatsApp desconectado. Reconexão em 1s.", now + 61_000)}\n`);
  assert.equal(read(now + 61_000).connectedAt, 0);
  appendFileSync(path, `${event(connect, now + 62_000)}\n`);
  assert.equal(read(now + 62_000).duplicates, 0);
  renameSync(path, `${path}.old`);
  writeFileSync(path, "");
  assert.equal(read(now + 63_000).status, "sem registro");
});
