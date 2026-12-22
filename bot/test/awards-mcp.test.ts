import assert from "node:assert/strict";
import test from "node:test";
import { connectAwardsMcp } from "../src/awards-mcp.ts";

test("MCP falha antes da conexão se faltam credenciais ou o destino não é local", async () => {
  await assert.rejects(connectAwardsMcp(undefined, "test"), /Configure MCP_URL/);
  await assert.rejects(connectAwardsMcp("http://localhost:3000/api/mcp", " "), /Configure MCP_URL/);
  for (const endpoint of [
    "http://localhost.example.org/api/mcp",
    "http://user@localhost:3000/api/mcp",
    "http://127.0.0.1:3000/api/other",
    "http://localhost:3000/api/mcp?redirect=1",
  ]) {
    await assert.rejects(connectAwardsMcp(endpoint, "test"), /servidor local/);
  }
});
