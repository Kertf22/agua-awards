import { connectAwardsMcp } from "./awards-mcp.ts";

/** Only exact commands are eligible for dispatch; never forward arbitrary text to MCP. */
export function parseAwardCommand(text: unknown) {
  if (typeof text !== "string") return null;
  switch (text.trim().toLowerCase()) {
    case "!agua site": return "site";
    case "!agua ping": return "ping";
    case "!agua categorias": return "categorias";
    case "!agua indicações":
    case "!agua indicacoes": return "indicacoes";
    case "!agua ranking": return "ranking";
    default: return null;
  }
}

type AwardQuery = Exclude<ReturnType<typeof parseAwardCommand>, null | "ping" | "site">;
type AwardsClient = Awaited<ReturnType<typeof connectAwardsMcp>>;

function formatList(title: string, rows: string[], positions?: number[]) {
  if (!rows.length) return `${title}\nNenhum registro na temporada ativa.`;
  const lines = [title];
  for (const [index, row] of rows.entries()) {
    const line = `${positions?.[index] ?? index + 1}. ${row.replace(/\s+/gu, " ").trim()}`;
    if (lines.join("\n").length + line.length > 3400) {
      lines.push(`… mais ${rows.length - index} registro(s).`);
      break;
    }
    lines.push(line);
  }
  return lines.join("\n");
}

/** Format only public fields, including a non-disclosure response for a closed ranking. */
export async function formatAwardQuery(command: AwardQuery, client: Pick<AwardsClient, "listCategories" | "listNominees" | "getRankings">) {
  switch (command) {
    case "categorias": {
      const rows = await client.listCategories();
      const list = formatList("*Categorias da temporada*", rows.map(row => `${row.emoji} ${row.name}`));
      return rows.length ? `${list}\n\nUse o número ou o nome. Ex.: !agua indicar 1` : list;
    }
    case "indicacoes": {
      const rows = await client.listNominees();
      return formatList("*Indicações da temporada*", rows.map(row => row.caption ? `${row.title} — ${row.caption}` : row.title));
    }
    case "ranking": {
      const result = await client.getRankings();
      if (!result.resultsVisible) return "🏆 O ranking desta temporada ainda não foi divulgado.";
      return formatList("*Ranking da temporada*", result.rankings.map(row => `${row.title} — ${row.points} pts`), result.rankings.map(row => row.position));
    }
  }
}

/** Open a short-lived authenticated session only for commands that need MCP. */
export async function queryAwards(command: AwardQuery) {
  const client = await connectAwardsMcp(process.env.MCP_URL, process.env.MCP_ACCESS_TOKEN);
  try {
    return await formatAwardQuery(command, client);
  } finally {
    await client.close();
  }
}
