import { nomineeLabels } from "../../src/lib/types.ts";
import { commandText } from "./command-text.ts";
import { connectAwardsMcp } from "./awards-mcp.ts";

/** Only exact commands are eligible for dispatch; never forward arbitrary text to MCP. */
export function parseAwardCommand(text: unknown) {
  if (typeof text !== "string") return null;
  switch (commandText(text).toLowerCase()) {
    case "!agua":
    case "!agua ajuda":
    case "!agua comandos": return "comandos";
    case "!agua site": return "site";
    case "!agua ping": return "ping";
    case "!agua categorias": return "categorias";
    case "!agua indicações":
    case "!agua indicacoes": return "indicacoes";
    case "!agua ranking": return "ranking";
    default: return null;
  }
}

type AwardQuery = Exclude<ReturnType<typeof parseAwardCommand>, null | "ping" | "site" | "comandos">;

export function formatAwardHelp(devWrite: boolean, luna: boolean, production = false) {
  const sections = [`💧 *Água Awards — Comandos${production ? "" : " do Grupo teste"}*

Também aceito !água, ! agua, !agua help, !agua link e !agua app.

📋 *Consultas*
!agua comandos — mostrar esta lista
!agua ajuda — abrir a mesma lista
!agua ping — testar o bot
!agua site — receber o link do site
!agua categorias — ver categorias e números
!agua indicacoes — listar indicações
!agua ranking — ver o resultado, se divulgado

👤 *Seu perfil*
!agua cadastro — identificar seu perfil pelo WhatsApp`];
  if (devWrite) {
    sections[0] += `
!agua acesso — conferir suas permissões

🏆 *Criar categorias*
!agua criar texto "Acontecimento do ano"
!agua criar frase "Frase do ano" 💬
!agua criar áudio "Áudio do ano" 🎙️
!agua criar imagem "Melhores fotos" 📸
!agua criar pessoa "Revelação do ano" ⭐
O emoji é opcional. Para criar categorias e enviar indicações, faça o cadastro e confira seu acesso.`;
  } else {
    sections.push("👀 *Modo de prévia*\nAs indicações não serão publicadas.");
  }
  sections.push(`🎯 *Fazer indicações*
Responda à mensagem original usando o número ou o nome da categoria:
!agua indicar 1
!agua indicar "Frase do ano"

Sem responder a uma mensagem, escreva a frase e o autor:
!agua indicar "Frase do ano" "Hoje chego cedo!" "Ana"

📝 *Texto livre*
!agua indicar acontecimento do ano A viagem surpresa

🎙️ *Áudio*
Responda ao seu áudio com !agua indicar "Áudio do ano" "Título"

📸 *Fotos, GIFs e figurinhas*
Responda a uma mídia que você enviou. A legenda entre aspas é opcional:
!agua indicar "Melhores fotos" "O melhor momento"

⭐ *Indicar uma pessoa*
Selecione o contato na lista de menções do WhatsApp:
!agua indicar "Revelação do ano" @Andresa
!agua indicar @Andresa "Revelação do ano"
!agua indicar 3 @Andresa "A própria lenda"

✅ *Confirmação*
Se o bot pedir confirmação, responda em até 2 minutos com *sim* para confirmar ou *não* para cancelar.`);
  if (devWrite) sections.push('✏️ *Editar indicação*\nUse !agua editar para ver a lista. Envie !agua editar 1 "Novo título ou legenda" e confirme com sim. Só vale para indicações suas sem votos.');
  if (devWrite) sections.push("🗑️ *Remover indicação*\nEnvie *!agua remover*, escolha o número da lista (ou use *!agua remover 2*) e confirme com *sim* ou cancele com *não*. Cada etapa expira em 2 minutos. Só vale para indicações suas sem votos na temporada ativa.");
  if (luna) sections.push(`🤖 *Pergunte à Luna*
!agua quais categorias temos este ano?
!agua como está o ranking?`);
  return sections.join("\n\n");
}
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
      const list = formatList("*Categorias da temporada*", rows.map(row => `${row.emoji} ${row.name}${row.nomineeType ? " · " + nomineeLabels[row.nomineeType] : ""}`));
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
