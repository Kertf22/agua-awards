# 💧 Água Awards

App Next.js para premiar frases, pessoas, figurinhas e outros destaques do grupo, com **votação** e **ranking** ao vivo.

## Como rodar

```bash
npm install
npm run dev
```

Abra http://localhost:3000

## O que já tem (v1)

- **Categorias** — ex.: Frase do Ano, Pessoa do Ano, Melhor Figurinha
  (`/`, clique numa categoria)
- **Votação** — na página da categoria, em cada indicação. Vale
  **uma nota de 1 a 5 para cada indicação** por pessoa; a nota pode ser alterada. O ranking soma os pontos.
- **Ranking**
  - Por categoria: na lateral da página da categoria, ordenado por pontos.
  - Geral: `/ranking` — todas as indicações + pódio (top 3) de cada categoria.
- **Enviar indicação** — `/enviar`: informe um nome ou uma frase. Se quiser incluir uma imagem, envie o **arquivo** (`.webp` do
  WhatsApp, `.gif`, `.png`, `.jpg`, `.svg`, `.avif`; máx. 4 MB) para o UploadThing. Configure `UPLOADTHING_TOKEN` em `.env.local` e no ambiente de produção.
- **Criar categoria** — página própria em `/categorias/nova` (o `/enviar` é só
  para indicações; ao criar, a categoria nova já abre com o link para enviar a
  primeira indicação com ela pré-selecionada via `/enviar?categoria=slug`).

## Banco — Neon Postgres

Dados em **Postgres (Neon)**, acessado por `DATABASE_URL` (driver `pg`).
O segredo fica só em `.env.local` (ignorado pelo git) — copie `.env.example`
para `.env.local` e preencha com a conexão do painel Neon.

Na primeira leitura do site, `ensureDatabase()` aplica `db/schema.sql`.
Um banco novo começa com uma temporada vazia, sem dados de exemplo.
Antes de implantar em outro banco, valide os nomes de categoria existentes
e as cotas por participante. Consulte [as regras de participação](CONTEXT.md).

```bash
npm run db:check   # confere tabelas, contagens e líder no Neon
```

Não compartilhe a senha do Neon entre DEV e produção. Para rotacionar uma
senha compartilhada, identifique antes todos os serviços que a usam. Atualize
as URLs nos ambientes e no deploy, reinicie os processos que mantêm conexões
abertas e valide cada ambiente com uma conexão nova, sem registrar as URLs.

```text
src/lib/db.ts      pool pg + inicialização + queries (voto em transação)
src/lib/seed.ts    exemplos de categorias e figurinhas (não carregados automaticamente)
src/lib/votes.ts   notas por indicação
src/app/actions.ts Server Actions: votar, enviar indicação, criar categoria
db/schema.sql      schema de referência (categories, nominees)
scripts/check-db.mjs  verificação rápida da conexão
```

## Próximos passos possíveis

- Verificação de posse do telefone antes da liberação pública
- Encerramento da votação com tela de vencedores
- ORM (Drizzle/Prisma) e migrations formais, se o schema crescer

## WhatsApp em desenvolvimento

Para habilitar `create_category` e `create_nominee` **apenas no banco testing**, siga [Gravações no DEV pelo Meu only](bot/README.md#gravações-no-dev-pelo-meu-only). O token de escrita é separado do token de consultas abaixo.

## MCP remoto

Configure `MCP_ACCESS_TOKEN` com um segredo aleatório no ambiente do servidor
(`.env.local` para desenvolvimento). No cliente MCP, use o transporte
Streamable HTTP e a URL `https://<host>/api/mcp`. Configure o cabeçalho
`Authorization: Bearer <token>` no cliente. Para uso local, a URL é
`http://localhost:3000/api/mcp`.

- `list_categories` lista as categorias da temporada ativa.
- `list_nominees` lista as indicações, com filtro opcional `categorySlug`.
- `get_rankings` retorna posições e pontos após a divulgação, com o mesmo filtro opcional.
