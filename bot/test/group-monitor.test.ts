import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("monitores compartilham a sessão, mas isolam grupos, comandos e prévias", t => {
  const cwd = mkdtempSync(join(tmpdir(), "agua-monitor-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, "data"));
  writeFileSync(join(cwd, "data/bot.log"), JSON.stringify({ time: new Date().toISOString(), msg: "WhatsApp conectado." }) + "\n");
  for (const file of ["messages.sqlite", "test-messages.sqlite"]) {
    const db = new DatabaseSync(join(cwd, "data", file));
    db.exec(`CREATE TABLE messages(group_id, sent_at_seconds, kind, from_me, content);
      INSERT INTO messages VALUES ('1@g.us', 100, 'texto', 0, 'privado'), ('2@g.us', 101, 'imagem', 1, 'privado');
      CREATE TABLE commands(id, group_id, command, status, created_at, failure);
      INSERT INTO commands VALUES (1,'1@g.us','externo','pending',100,NULL),(2,'2@g.us','ping','completed',101,NULL);
      CREATE TABLE luna_requests(command_id, tokens, elapsed_ms, started_at, intent);`);
    db.close();
  }
  function monitor(name: string) {
    const path = fileURLToPath(new URL(`../src/${name}-monitor.ts`, import.meta.url));
    return execFileSync(process.execPath, [path, "--messages"], { cwd, encoding: "utf8",
      env: { ...process.env, WHATSAPP_GROUP_JID: "1@g.us", WHATSAPP_TEST_GROUP_JID: "2@g.us" } });
  }
  const main = monitor("inbox");
  const only = monitor("only");
  for (const output of [main, only]) {
    assert.match(output, /SESSÃO.*\n.*Último estado: conectado/);
    assert.match(output, /MENSAGENS.*1 salva/);
    assert.doesNotMatch(output, /privado|externo|@g\.us|\x1b/);
  }
  assert.match(main, /texto/);
  assert.doesNotMatch(main, /imagem|Fila:|ping/);
  assert.match(only, /imagem/);
  assert.match(only, /Fila: 0.*OK: 1/);
  assert.doesNotMatch(only, /texto|duplicadas/);
});
