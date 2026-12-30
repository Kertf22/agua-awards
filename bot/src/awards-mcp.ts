import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { nomineeTypes } from "../../src/lib/types.ts";
import { z } from "zod";
import { devSubmissionResult, type DevSubmission } from "../../src/lib/dev-submission.ts";

const categories = z.object({
  categories: z.array(z.object({ id: z.string(), slug: z.string(), cleanName: z.string().optional(), name: z.string(), emoji: z.string(), nomineeType: z.enum(nomineeTypes).optional() })),
});
const nominees = z.object({
  nominees: z.array(z.object({
    id: z.string(), categoryId: z.string(), title: z.string(), caption: z.string().nullish(), author: z.string(), saidBy: z.string().nullish(),
  })),
});
const rankings = z.discriminatedUnion("resultsVisible", [
  z.strictObject({ resultsVisible: z.literal(false), resultsAt: z.string().nullable() }),
  z.object({
    resultsVisible: z.literal(true), resultsAt: z.string().nullable(),
    rankings: z.array(z.object({
      position: z.number().int().positive(), id: z.string(), categoryId: z.string(), title: z.string(), points: z.number(),
    })),
  }),
]);

/** Allow only local Streamable HTTP; never forward the bearer token to a redirect. */
export async function connectAwardsMcp(endpoint: string | undefined, token: string | undefined) {
  if (!token?.trim() || !endpoint) throw new Error("Configure MCP_URL e MCP_ACCESS_TOKEN em bot/.env.");
  const url = new URL(endpoint);
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      url.pathname !== "/api/mcp" || url.username || url.password || url.search || url.hash) {
    throw new Error("MCP_URL deve apontar para /api/mcp no servidor local.");
  }
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { Authorization: `Bearer ${token}` }, redirect: "error" },
    fetch: (input, init) => {
      const timeout = AbortSignal.timeout(12_000);
      const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
      return fetch(input, { ...init, redirect: "error", signal });
    },
  });
  const client = new Client({ name: "agua-whatsapp", version: "0.1.0" });
  try {
    await client.connect(transport);
  } catch {
    await client.close();
    throw new Error("Falha na conexão MCP. Confira o servidor local e a autenticação.");
  }

  async function query(name: "list_categories" | "list_nominees" | "get_rankings", categorySlug?: string) {
    const args = categorySlug === undefined ? {} : { categorySlug: z.string().trim().min(1).parse(categorySlug) };
    const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 15_000 });
    if (result.isError) throw new Error(`Falha na consulta MCP: ${name}.`);
    return result.structuredContent;
  }

  return {
    async listCategories() { return categories.parse(await query("list_categories")).categories; },
    async listNominees(slug?: string) { return nominees.parse(await query("list_nominees", slug)).nominees; },
    async getRankings(slug?: string) { return rankings.parse(await query("get_rankings", slug)); },
    async listToolNames() {
      const { tools } = await client.listTools();
      return tools.map(tool => tool.name);
    },
    async submitDev(submission: DevSubmission) {
      const result = await client.callTool({ name: submission.operation, arguments: submission.input }, undefined, { timeout: 15_000 });
      if (result.isError) throw new Error("Gravação DEV não confirmada.");
      return devSubmissionResult.parse(result.structuredContent);
    },
    close: () => client.close(),
  };
}
