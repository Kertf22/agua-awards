# 💧 Água Awards

App Next.js para premiar frases, pessoas, figurinhas e outros destaques do grupo, com **votação** e **ranking** ao vivo.

[Progresso do projeto e próximos testes](PROGRESSO.md) · [Regras de participação](CONTEXT.md) · [Operação do bot](bot/README.md)

## Como rodar

```bash
bun install
bun run dev
```

Abra http://localhost:3000

## O que já tem (v1)

- **Categorias** — ex.: Frase do Ano, Pessoa do Ano, Melhor Figurinha
  (`/`, clique numa categoria)
- **Votação** — na página da categoria, em cada indicação. Vale
  **um pódio por pessoa e categoria**. Ouro vale 3 pontos, prata 2 e bronze 1. Cada medalha é opcional e pode ser usada uma vez. Escolher uma medalha ocupada substitui o indicado ou troca as posições se ambos já estiverem no pódio.
- **Ranking**
  - Por categoria, em ordem de pontos, ouros e pratas. Empates completos dividem posição (ex. 1º, 1º, 3º).
  - Geral: `/ranking` — todas as indicações + pódio (top 3) de cada categoria.
- **Enviar indicação** — `/enviar`: informe um nome ou uma frase. Se quiser incluir uma imagem, envie o **arquivo** (`.webp` do
  WhatsApp, `.gif`, `.png`, `.jpg`, `.svg`, `.avif`; máx. 4 MB) para o UploadThing. Configure `UPLOADTHING_TOKEN` em `.env.local` e no ambiente de produção.
- **Criar categoria** — página própria em `/categorias/nova` (o `/enviar` é só
  para indicações; ao criar, a categoria nova já abre com o link para enviar a
  primeira indicação com ela pré-selecionada via `/enviar?categoria=slug`).

## Preview do Grupo teste

A branch `dev` usa variáveis de Preview exclusivas da
branch: `DATABASE_URL` do banco `testing`, `DEV_PREVIEW_ENABLED=1`,
`ADMIN_PASSWORD` e `ADMIN_SESSION_SECRET`. Mantenha a proteção ativa:
o login por telefone não verifica posse. Não use um domínio público sem proteção.

O bot e o servidor MCP continuam locais (`bun run dev` na raiz e
`npm run sandbox:dev` em `bot/`). O Preview lê os cadastros e mídias pelo
mesmo Postgres. O painel SQLite e os tokens MCP ficam na máquina do bot.

Para mostrar os perfis do WhatsApp na aba **Participantes** do Preview, rode na raiz com Node 23.11+: `node --env-file=.env.development.local scripts/sync-dev-participants.mjs`. Use `--once` para uma única atualização. A cada 15 s, o processo verifica o grupo validado. Após `!agua cadastro` bem-sucedido, cria em `testing.users` uma conta com nome e telefone para login, sem exigir publicação. Para contas do WhatsApp sem decisão de acesso anterior, libera automaticamente novos envios pelo bot. Repetir o cadastro não desfaz uma revogação. Não substitui contas existentes nem cria outra com a variante brasileira do nono dígito. O painel administrativo continua recebendo apenas nome, quatro dígitos finais e estado da permissão. Mantenha o processo ativo e o DEV privado.

## Administração

Em [`/admin`](http://localhost:3000/admin), use **Categorias** para buscar, editar ou expandir uma categoria e gerenciar indicações. Em **Temporadas**, ajuste o horário de encerramento e divulgação (Maceió) ou inicie uma nova edição. Em DEV, **Participantes** reúne as permissões do WhatsApp e o histórico recente. Todas as abas aceitam `admin` com `ADMIN_PASSWORD` ou `thiago` com `ADMIN_THIAGO_PASSWORD`. Remover ou trocar uma senha invalida as sessões daquele usuário.

## Banco — Neon Postgres

Use uma única variável, `DATABASE_URL`. O Next.js escolhe o arquivo automaticamente:

- `bun run dev`: `.env.development.local` (banco `testing`).
- `bun run build` e `bun run start`: `.env.production.local` ou `DATABASE_URL` no deploy.

Mantenha apenas os demais segredos em `.env.local`. Uma `DATABASE_URL` exportada
no terminal tem prioridade sobre os arquivos. Reinicie o servidor após alterações.

Os scripts `bun run db:check` e `bun run db:start-season` usam DEV por padrão.
Para consultar PROD, execute `NODE_ENV=production bun run db:check`.

Na primeira leitura do site, `ensureDatabase()` aplica `db/schema.sql`.
Um banco novo começa com uma temporada vazia, sem dados de exemplo.
Antes de implantar em outro banco, valide os nomes de categoria existentes
e as cotas por participante. Consulte [as regras de participação](CONTEXT.md).

```bash
bun run db:check   # confere tabelas, contagens e líder no Neon
```

Não compartilhe a senha do Neon entre DEV e produção. Para rotacionar uma
senha compartilhada, identifique antes todos os serviços que a usam. Atualize
as URLs nos ambientes e no deploy, reinicie os processos que mantêm conexões
abertas e valide cada ambiente com uma conexão nova, sem registrar as URLs.

```text
src/lib/db.ts      pool pg + inicialização + queries (voto em transação)
src/lib/seed.ts    exemplos de categorias e figurinhas (não carregados automaticamente)
src/lib/votes.ts   medalhas pessoais por indicação
src/app/actions.ts Server Actions: votar, enviar indicação, criar categoria
db/schema.sql      schema de referência (categories, nominees)
scripts/check-db.mjs  verificação rápida da conexão
```

## Próximos passos possíveis

- Verificação de posse do telefone antes da liberação pública
- ORM (Drizzle/Prisma) e migrations formais, se o schema crescer

## Milestones: atualizações ao vivo com SSE

**Estado atual:** o site já usa `EventSource` em `/api/change`, com notificações em memória no processo Node. Os marcos abaixo registram o plano original; a verificação periódica no banco e a validação entre instâncias da Vercel ainda não foram concluídas.

Objetivo: atualizar categorias e indicações (`nominees` no código) em páginas já abertas quando os dados da temporada ativa mudarem no painel administrativo.

### 1. Definir o escopo e o payload

- Incluir criação, edição e exclusão de categorias e indicações.
- Definir como tratar a troca da temporada ativa.
- Manter o estado de votação de cada usuário separado dos dados compartilhados, para não apagar interações locais ao receber uma atualização.

**Concluído quando:** o formato dos dados enviados pelo endpoint e o comportamento esperado para esses casos estiverem definidos.

### 2. Criar o endpoint SSE

- Adicionar um Route Handler, por exemplo `src/app/api/updates/route.ts`, que responda com um stream `text/event-stream`.
- Começar verificando periodicamente os dados da temporada ativa e enviar uma atualização apenas quando houver mudança.
- Enviar heartbeats e encerrar a leitura/stream quando o cliente desconectar.

**Concluído quando:** um navegador conectado receber uma atualização após uma alteração administrativa.

> Evitar um event emitter somente em memória: ele não notifica de forma confiável clientes conectados a instâncias diferentes do servidor. PostgreSQL `LISTEN/NOTIFY` pode ser uma otimização futura, mas deve ser validado com o modo de conexão usado em produção.

### 3. Conectar a interface

- Adicionar um componente cliente pequeno que use `EventSource`.
- Preservar a renderização inicial no servidor e aplicar as atualizações recebidas sem recarregar a página inteira.
- Tratar reconexão e preservar interações como categorias expandidas e votos já registrados.

**Concluído quando:** uma página aberta refletir alterações administrativas sem perder o estado de interação relevante.

### 4. Validar comportamento e produção

- Testar duas sessões de navegador: alterar dados em uma e confirmar a atualização na outra.
- Cobrir desconexão/reconexão, categoria vazia, exclusões e troca de temporada.
- Confirmar que o ambiente de hospedagem suporta SSE e avaliar limites de conexões e frequência de verificação.

**Concluído quando:** as atualizações funcionarem entre sessões no ambiente publicado, não apenas localmente.

**Estratégia inicial:** SSE com verificação periódica no banco. É uma primeira implementação simples para a arquitetura atual (Next.js + Postgres); pode ser substituída por notificações do banco ou outro mecanismo se a escala exigir.

## WhatsApp em desenvolvimento

Para habilitar `create_category` e `create_nominee` **apenas no banco testing**, siga [Gravações no DEV pelo Grupo teste](bot/README.md#gravações-no-dev-pelo-grupo-teste). O token de escrita é separado do token de consultas abaixo.

## MCP remoto

Configure `MCP_ACCESS_TOKEN` com um segredo aleatório no ambiente do servidor
(`.env.local` para desenvolvimento). No cliente MCP, use o transporte
Streamable HTTP e a URL `https://<host>/api/mcp`. Configure o cabeçalho
`Authorization: Bearer <token>` no cliente. Para uso local, a URL é
`http://localhost:3000/api/mcp`.

- `list_categories` lista as categorias da temporada ativa.
- `list_nominees` lista as indicações, com filtro opcional `categorySlug`.
- `get_rankings` retorna posições e pontos após a divulgação, com o mesmo filtro opcional.

## Encerramento e Wrapped

No horário definido em `seasons.results_at`, a temporada ativa bloqueia votos, trocas e retiradas, além de criação, edição e exclusão de categorias e indicações pelo site, painel e WhatsApp. Vale o horário da gravação no banco, inclusive para envios na fila. O ranking e `/wrapped` ficam disponíveis para todos os participantes autenticados, mesmo sem votos. Sem horário definido, a votação permanece aberta e os resultados ficam em sigilo. O admin pode conferir a prévia em `/admin/wrapped`. Adiar a divulgação para uma data futura reabre a votação e os envios.

## Reações ao vivo do Wrapped

Configure `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` antes do build na Vercel ou no ambiente local. Use um projeto Supabase com canais públicos de Realtime habilitados e uma chave publicável. Nunca use uma chave secreta ou service_role. O banco atual continua igual. Sem configuração, o Wrapped funciona sem QR.

1. Abra `/admin/wrapped` ou, em desenvolvimento, `/admin/wrapped/demo`. Use um endereço que o celular alcance.
2. Escaneie o QR com o celular e entre no site se necessário. O botão “Reagir pelo celular” reabre o QR durante a exibição.
3. Toque em Palmas e Jogar tomate. Confira a subida das palmas e o impacto no telão. Abra outra apresentação para confirmar o isolamento.

Cada carregamento do telão cria um novo link. O canal público usa um identificador aleatório, sem dados pessoais. Quem obtiver o link pode publicar diretamente no canal. Cada celular usa Broadcast HTTP, com intervalo de um segundo na interface. Só o telão assina via WebSocket. O aviso de envio confirma a aceitação pelo serviço, não a presença do telão. No Free, monitore os picos de 100 mensagens/s por projeto, incluindo entregas. O limite no celular não garante um teto global.
