# 💧 Água Awards

App Next.js de premiação de figurinhas: diversas **categorias**, figurinhas e
GIFs concorrendo, **votação** e **ranking** ao vivo.

## Como rodar

```bash
npm install
npm run dev
```

Abra http://localhost:3000

## O que já tem (v1)

- **Categorias** — ex.: Melhor Figurinha, Mais Engraçada, Melhor GIF, Ícone Eterno
  (`/`, clique numa categoria)
- **Votação** — na página da categoria, em cada figurinha/GIF. Vale
  **1 voto por categoria** por navegador (cookie); votar em outra figurinha
  **troca** o voto.
- **Ranking**
  - Por categoria: na lateral da página da categoria, ordenado por votos.
  - Geral: `/ranking` — todas as figurinhas + pódio (top 3) de cada categoria.
- **Enviar figurinha/GIF** — `/enviar`: cola a URL direta da imagem
  (`.png`, `.jpg`, `.webp`, `.svg`…) ou do `.gif`, com prévia e tipo detectado.
- **Criar categoria** — também em `/enviar`.

## Banco simples

Sem servidor de banco: os dados ficam num JSON em `data/db.json`
(`categories` + `nominees`, com `votes`). Na primeira leitura, se o arquivo
não existir, ele é criado a partir do seed em `src/lib/seed.ts`.

Para voltar ao estado inicial, apague `data/db.json` e reinicie/recarregue —
o seed é recriado. As figurinhas de exemplo são SVGs locais em
`public/stickers/`.

```text
src/lib/db.ts     leitura/escrita do JSON + slug + ordenação do ranking
src/lib/seed.ts   categorias e figurinhas iniciais
src/lib/votes.ts  voto por categoria no cookie
src/app/actions.ts Server Actions: votar, enviar figurinha, criar categoria
```

## Próximos passos possíveis

- Upload de arquivo (hoje é por URL)
- Login / autor da figurinha
- Trocar o JSON por SQLite/Postgres quando o grupo crescer
- Encerramento da votação com tela de vencedores
