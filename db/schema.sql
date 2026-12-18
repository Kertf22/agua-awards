-- Água Awards — schema no Neon Postgres
-- Aplicado automaticamente na primeira leitura se as tabelas não existirem
-- (ver ensureDatabase() em src/lib/db.ts). O seed entra só nessa criação;
-- esvaziar as tabelas depois disso mantém o banco vazio.
-- Este arquivo é a referência.

CREATE TABLE IF NOT EXISTS categories (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  emoji       TEXT NOT NULL DEFAULT '🏆',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nominees (
  id          TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  author      TEXT NOT NULL DEFAULT 'Anônimo',
  image_url   TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('gif', 'image')),
  votes       INT NOT NULL DEFAULT 0 CHECK (votes >= 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS nominees_category_idx ON nominees (category_id);
CREATE INDEX IF NOT EXISTS nominees_votes_idx ON nominees (votes DESC);
