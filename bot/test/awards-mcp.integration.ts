import assert from "node:assert/strict";
import test from "node:test";
import { connectAwardsMcp } from "../src/awards-mcp.ts";

const { MCP_URL, MCP_ACCESS_TOKEN } = process.env;

test("MCP local recusa credencial incorreta", async () => {
  await assert.rejects(connectAwardsMcp(MCP_URL, "invalid-test-token"), /Falha na conexão MCP/);
  assert.ok(MCP_URL);
  const response = await fetch(MCP_URL, { method: "POST", redirect: "error", signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 401);
});

test("o token de consulta não anuncia ferramentas de escrita", async t => {
  const mcp = await connectAwardsMcp(MCP_URL, MCP_ACCESS_TOKEN);
  t.after(() => mcp.close());
  assert.deepEqual((await mcp.listToolNames()).sort(),
    ["get_rankings", "list_categories", "list_nominees"]);
});

test("consulta a temporada ativa e respeita o sigilo do ranking", async t => {
  const mcp = await connectAwardsMcp(MCP_URL, MCP_ACCESS_TOKEN);
  t.after(() => mcp.close());
  const categories = await mcp.listCategories();
  const nominees = await mcp.listNominees();
  const result = await mcp.getRankings();
  t.diagnostic(`Categorias: ${categories.length}; indicações: ${nominees.length}; ranking divulgado: ${result.resultsVisible}`);
  const ids = new Set(categories.map(category => category.id));
  assert.ok(nominees.every(nominee => ids.has(nominee.categoryId)));
  if (!result.resultsVisible) assert.ok(!("rankings" in result));
  else assert.ok(result.rankings.every(entry => ids.has(entry.categoryId)));
  const category = categories[0];
  if (category) {
    const filtered = await mcp.listNominees(category.slug);
    assert.deepEqual(filtered, nominees.filter(nominee => nominee.categoryId === category.id));
  }
});
