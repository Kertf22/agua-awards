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
  **1 voto por categoria** por navegador (cookie); votar em outra indicação
  **troca** o voto.
- **Ranking**
  - Por categoria: na lateral da página da categoria, ordenado por votos.
  - Geral: `/ranking` — todas as indicações + pódio (top 3) de cada categoria.
- **Enviar indicação** — `/enviar`: informe um nome ou uma frase. Se quiser incluir uma imagem, envie o **arquivo** (`.webp` do
  WhatsApp, `.gif`, `.png`, `.jpg`, `.svg`, `.avif`; máx. 4 MB) para o UploadThing ou cola a URL direta da imagem. Configure `UPLOADTHING_TOKEN` em `.env.local` e no ambiente de produção.
- **Criar categoria** — página própria em `/categorias/nova` (o `/enviar` é só
  para indicações; ao criar, a categoria nova já abre com o link para enviar a
  primeira indicação com ela pré-selecionada via `/enviar?categoria=slug`).

## Banco — Neon Postgres

Dados em **Postgres (Neon)**, acessado por `DATABASE_URL` (driver `pg`).
O segredo fica só em `.env.local` (ignorado pelo git) — copie `.env.example`
para `.env.local` e preencha com a conexão do painel Neon.

Na primeira leitura, `ensureDatabase()` em `src/lib/db.ts` cria as tabelas
se não existirem (`CREATE TABLE IF NOT EXISTS`, schema de referência em
`db/schema.sql`) e insere o seed de `src/lib/seed.ts` — **só nessa criação**.
Apagar todas as linhas depois disso mantém o banco vazio (o seed não volta).
As figurinhas de exemplo são SVGs locais em `public/stickers/`.

```bash
npm run db:check   # confere tabelas, contagens e líder no Neon
```

Para trazer o seed de novo: `DROP TABLE nominees, categories;` no painel
do Neon e recarregue o app.

```text
src/lib/db.ts      pool pg + schema/seed + queries (voto em transação)
src/lib/seed.ts    categorias e figurinhas iniciais
src/lib/votes.ts   voto por categoria no cookie
src/app/actions.ts Server Actions: votar, enviar indicação, criar categoria
db/schema.sql      schema de referência (categories, nominees)
scripts/check-db.mjs  verificação rápida da conexão
```

## Próximos passos possíveis

- Login / autoria da indicação
- Encerramento da votação com tela de vencedores
- ORM (Drizzle/Prisma) e migrations formais, se o schema crescer
