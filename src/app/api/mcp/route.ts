import { timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { findCategory } from "@/lib/participation";
import { devCategoryInput, devNomineeInput, devEditInput, devRemovalInput, ownNomineesInput, type DevSubmission } from "@/lib/dev-submission";
import { devWhatsAppEnabled, submitDevWhatsApp } from "@/lib/dev-whatsapp";
import { notifyChange } from "@/lib/notify-change";
import { getPool, rankNominees, readMcpCategories, readMcpSeason } from "@/lib/db";

const readOnly = { readOnlyHint: true, openWorldHint: false };
const categoryInput = { categorySlug: z.string().trim().min(1).optional() };

function result(data: Record<string, unknown>) {
  return {
    structuredContent: data,
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
  };
}

async function submit(submission: DevSubmission) {
  try {
    const receipt = await submitDevWhatsApp(getPool(), submission);
    if (receipt.status === "created" || receipt.status === "removed" || receipt.status === "edited") notifyChange();
    return result(receipt);
  } catch {
    return { isError: true, content: [{ type: "text" as const, text: "Não foi possível confirmar a gravação DEV." }] };
  }
}

function createServer(write: boolean) {
  const server = new McpServer({ name: "agua-awards", version: "0.1.0" });

  server.registerTool("list_categories", {
    description: "Lista as categorias da temporada ativa.",
    annotations: readOnly,
  }, async () => {
    const categories = await readMcpCategories();
    return result({ categories });
  });

  server.registerTool("list_nominees", {
    description: "Lista as indicações da temporada ativa, com filtro opcional pelo nome ou slug da categoria.",
    annotations: readOnly,
    inputSchema: categoryInput,
  }, async ({ categorySlug }) => {
    const { categories, nominees } = await readMcpSeason();
    const category = findCategory(categories, categorySlug);
    return result({
      nominees: nominees
        .filter(({ categoryId }) => categorySlug === undefined || categoryId === category?.id)
        .map(({ id, categoryId, title, caption, author, saidBy }) => ({
          id, categoryId, title, caption, author, saidBy,
        })),
    });
  });

  server.registerTool("get_rankings", {
    description: "Retorna o ranking geral ou de uma categoria após a divulgação da temporada.",
    annotations: readOnly,
    inputSchema: categoryInput,
  }, async ({ categorySlug }) => {
    const { categories, nominees, resultsVisible, resultsAt } = await readMcpSeason();
    if (!resultsVisible) return result({ resultsVisible, resultsAt });

    const category = findCategory(categories, categorySlug);
    const ranked = rankNominees(nominees.filter(
      ({ categoryId }) => categorySlug === undefined || categoryId === category?.id,
    ));

    return result({
      resultsVisible,
      resultsAt,
      rankings: ranked.map(({ id, categoryId, title, votes, position }) => ({
        position, id, categoryId, title, points: votes,
      })),
    });
  });

  if (write) {
    const annotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
    server.registerTool("create_category", {
      description: "Cria categoria pelo WhatsApp em DEV.", inputSchema: devCategoryInput, annotations,
    }, input => submit({ operation: "create_category", input }));
    server.registerTool("list_own_nominees", {
      description: "Consulta indicações próprias do WhatsApp em DEV.", inputSchema: ownNomineesInput, annotations: readOnly,
    }, input => submit({ operation: "list_own_nominees", input }));
    server.registerTool("edit_nominee", {
      description: "Edita título ou legenda de indicação própria sem votos.", inputSchema: devEditInput, annotations,
    }, input => submit({ operation: "edit_nominee", input }));
    server.registerTool("remove_nominee", {
      description: "Remove indicação própria pelo WhatsApp em DEV.", inputSchema: devRemovalInput,
      annotations: { ...annotations, destructiveHint: true },
    }, input => submit({ operation: "remove_nominee", input }));
    server.registerTool("create_nominee", {
      description: "Registra indicação pelo WhatsApp em DEV.", inputSchema: devNomineeInput, annotations,
    }, input => submit({ operation: "create_nominee", input }));
  }
  return server;
}

export async function POST(request: Request) {
  // Remote clients connect directly. Reject browser requests with a foreign origin.
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== new URL(request.url).origin) {
    return new Response(null, { status: 403 });
  }

  const token = process.env.MCP_ACCESS_TOKEN;
  if (!token) return new Response(null, { status: 503 });

  const received = Buffer.from(request.headers.get("authorization") ?? "");
  function matches(secret?: string) {
    if (!secret) return false;
    const expected = Buffer.from(`Bearer ${secret}`);
    return received.length === expected.length && timingSafeEqual(received, expected);
  }
  const write = devWhatsAppEnabled() && matches(process.env.MCP_DEV_WRITE_TOKEN);
  if (!write && !matches(token)) {
    return new Response(null, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }

  const server = createServer(write);
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
    // Authenticated DEV writes carry the WebP and sound as base64 inside JSON.
    maxRequestBodySize: write ? 24 * 1024 * 1024 : undefined,
  });
  await server.connect(transport);

  try {
    const response = await transport.handleRequest(request);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } finally {
    await server.close();
  }
}
