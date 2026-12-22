# Água Awards — progresso em 22/12/2026

**Fase 4.9 implementada em DEV.** O bot já recebe pedidos pelo WhatsApp, registra categorias e indicações no banco de desenvolvimento e compartilha as permissões com o painel administrativo. O próximo passo é validar esse fluxo com uma segunda pessoa real no **Meu only**. O grupo principal continua **somente para captura**.

## O que funciona hoje

| Área | Entregas |
| --- | --- |
| Site | Temporadas, categorias, indicações, notas de 1 a 5 por pessoa e indicação, divulgação programada dos resultados e painel administrativo. Layout compacto para celular, com cartões em uma coluna e controles de voto maiores. |
| Participação | Até 3 categorias por criador por temporada e 3 indicações por criador em cada categoria. `clean_name` evita nomes repetidos com variações de caixa, espaços, acentos e pontuação. O PostgreSQL aplica os limites também em envios concorrentes. |
| Fases 1–2 · Captura e monitoramento | Uma sessão Baileys no Mac, reconexão, deduplicação, bancos SQLite separados por grupo, logs rotativos e monitores no Rex. |
| Fase 3 · Fila | Processamento sequencial e persistente, reações de andamento e resultado, confirmação de entrega pelo servidor e proteção contra reenvio de respostas incertas. |
| Fases 4.1–4.6 · Consultas | MCP autenticado no Next.js. Categorias, indicações e ranking, respeitando a data de divulgação. Perguntas em linguagem natural usam `openai-codex/gpt-6-luna` com raciocínio `low`, sem ferramentas ou acesso ao histórico. |
| Fases 4.7–4.8 · Indicações e cadastros | Prévia de mensagens citadas, menções, fotos com legenda e figurinhas. No modo DEV, `create_category` e `create_nominee` gravam no `testing` com token separado e recibos contra reentregas. O bot aceita JPEG, PNG e WebP de até 4 MB. |
| Fase 4.9 · Acesso | Titular e participantes autorizados podem cadastrar. Os demais podem consultar e simular. O titular administra pelo WhatsApp, e o administrador autenticado pelo painel local. Ambos usam as mesmas permissões e auditoria SQLite. |

## Onde operar

- [Site local](http://localhost:3000) — a raiz usa Bun e `bun.lock`. Para iniciar: `bun install --frozen-lockfile` e `bun run dev`. O login simplificado por telefone é exclusivo de DEV e **não comprova posse do número**.
- [Administração](http://localhost:3000/admin) — um único painel com **Categorias** (busca, edição e indicações), **Temporadas** (divulgação e nova temporada) e, somente em DEV, **Participantes** (Meu only, permissões e últimas 12 operações). Exige senha configurada, sem senha padrão. A aba de participantes requer o site e o SQLite da sandbox na mesma máquina e não permite editar o telefone nem transferir a titularidade.
- **Bot** — em `bot/`, `npm run sandbox:dev` habilita cadastros e `npm run sandbox:luna` mantém as prévias. **Nunca execute dois listeners simultaneamente.** Verifique o processo e a fila antes de trocar de modo. Os monitores não abrem novas sessões.
- **Produção** — site hospedado na Vercel. Não houve publicação deste conjunto de mudanças. O painel local e a escrita MCP são restritos a DEV. Não presumir que as migrações tenham sido aplicadas em produção.

## Evidências de validação

- **WhatsApp real:** captura, citação, recebimento de figurinha WebP, resposta e reações confirmadas no Meu only. Cadastro em DEV confirmado pelo titular.
- **Automação:** 31 testes do bot e 3 de integração MCP. As suítes PostgreSQL usam bancos descartáveis para verificar cotas, concorrência, identidade, reentrega, duplicatas e bloqueios de ambiente.
- **Painel:** login, acesso protegido, números mascarados, liberação e revogação pelo Chrome em largura de celular com dados fictícios. A integração entre painel e bot também foi testada com duas conexões SQLite.
- **Site:** TypeScript, ESLint e build isolado do Next.js. O build não deve incluir `bot/data/` nem arquivos privados do bot.

Para repetir as verificações na raiz, com Node.js 22.13+, Bun e as ferramentas `initdb` e `pg_ctl` instaladas:

```sh
bun run lint
bunx tsc --noEmit
node scripts/test-participation.mjs
bun scripts/test-dev-whatsapp.mjs
(cd bot && npm run verify)
# Requer o Next.js local com o token de consulta configurado:
(cd bot && npm run test:mcp)
```

## Próxima validação · fase 4.10

- [ ] Convidar uma segunda pessoa de confiança para o Meu only. Pedir que envie `!agua cadastro` e `!agua acesso` e confirmar que ela inicia sem escrita.
- [ ] Liberar envios pelo painel. Verificar se o participante consegue criar uma categoria e indicar uma mensagem citada ou imagem, com o próprio nome como criador.
- [ ] Conferir o resultado no site, testar uma duplicata e verificar se as cotas dos dois participantes são independentes.
- [ ] Revogar o acesso, confirmar que novos pedidos não gravam e conferir a auditoria. A revogação não encerra sessões do site nem desfaz envios anteriores.
- [ ] Antes de qualquer liberação no grupo principal, revisar autenticação, credenciais, privacidade, limites da assinatura de IA e riscos do Baileys na conta pessoal. Exigir aprovação explícita para mudar o modo do grupo.

## Pendências e etapas futuras

- **Segurança:** a rotação da credencial compartilhada do Neon foi adiada. Coordenar a troca com a configuração da Vercel. Não registrar segredos em documentação, logs ou commits.
- **Atualizações em tempo real:** `/api/change` usa SSE e um emissor em memória. Validar propagação entre instâncias na Vercel; a entrega entre processos ainda não está garantida.
- **Fase 5:** Mosquitto e MQTT para publicar as métricas operacionais, sem conversas ou dados pessoais.
- **Fase 6:** painel físico com ESP32 e OLED SSD1306 128×64.
- **Fase 7:** levar o serviço contínuo do Mac ao homelab com reinício automático e backups protegidos.

Consulte também o [README do site](README.md), as [regras de participação](CONTEXT.md) e o [guia do bot](bot/README.md).
