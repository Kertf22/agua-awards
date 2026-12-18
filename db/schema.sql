-- Água Awards — schema no Neon Postgres.
-- A migração inicial de dados existentes está em scripts/start-season.mjs.

CREATE TABLE IF NOT EXISTS seasons (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE seasons ADD COLUMN IF NOT EXISTS results_at TIMESTAMPTZ DEFAULT '2026-12-31T22:30:00-03:00';
ALTER TABLE seasons ALTER COLUMN results_at DROP DEFAULT;
CREATE UNIQUE INDEX IF NOT EXISTS seasons_one_active_idx ON seasons (active) WHERE active;

CREATE TABLE IF NOT EXISTS categories (
  id          TEXT PRIMARY KEY,
  season_id   TEXT NOT NULL REFERENCES seasons(id),
  slug        TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  emoji       TEXT NOT NULL DEFAULT '🏆',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS categories_season_slug_idx ON categories (season_id, slug);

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

CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS user_sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE);

ALTER TABLE categories ADD COLUMN IF NOT EXISTS nominee_type TEXT CHECK (nominee_type IN ('text', 'image'));
UPDATE categories AS category
SET nominee_type = CASE
  WHEN EXISTS (
    SELECT 1 FROM nominees
    WHERE category_id = category.id AND image_url <> ''
  ) THEN 'image'
  ELSE 'text'
END
WHERE nominee_type IS NULL;
ALTER TABLE categories ALTER COLUMN nominee_type SET DEFAULT 'text';
ALTER TABLE categories ALTER COLUMN nominee_type SET NOT NULL;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS created_by TEXT REFERENCES users(id);
ALTER TABLE nominees ADD COLUMN IF NOT EXISTS created_by TEXT REFERENCES users(id);
ALTER TABLE nominees ADD COLUMN IF NOT EXISTS said_by TEXT;
CREATE TABLE IF NOT EXISTS user_votes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  nominee_id TEXT NOT NULL REFERENCES nominees(id) ON DELETE CASCADE,
  score INT NOT NULL DEFAULT 1 CHECK (score BETWEEN 1 AND 5),
  PRIMARY KEY (user_id, nominee_id)
);
