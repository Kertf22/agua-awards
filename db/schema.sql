-- Água Awards — schema no Neon Postgres.
-- A migração inicial de dados existentes está em scripts/start-season.mjs.

CREATE TABLE IF NOT EXISTS seasons (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE seasons ADD COLUMN IF NOT EXISTS results_at TIMESTAMPTZ DEFAULT '2026-12-31T23:30:00-03:00';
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

ALTER TABLE categories ADD COLUMN IF NOT EXISTS nominee_type TEXT;
-- Migrate known legacy categories once. Subsequent admin choices take precedence.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='categories'::regclass AND conname='categories_nominee_type_v2') THEN
    ALTER TABLE categories DROP CONSTRAINT IF EXISTS categories_nominee_type_check;
    UPDATE categories SET nominee_type=CASE WHEN slug='audio-do-ano' THEN 'audio' ELSE 'phrase' END
      WHERE nominee_type='text' AND slug IN ('frase-do-ano','audio-do-ano') AND season_id IN (SELECT id FROM seasons WHERE active);
    ALTER TABLE categories ADD CONSTRAINT categories_nominee_type_v2 CHECK (nominee_type IN ('text','phrase','audio','image','person'));
  END IF;
END $$;
ALTER TABLE nominees ADD COLUMN IF NOT EXISTS caption TEXT;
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

ALTER TABLE user_votes ADD COLUMN IF NOT EXISTS score INT NOT NULL DEFAULT 1 CHECK (score BETWEEN 1 AND 5);
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.conrelid = 'user_votes'::regclass AND c.contype = 'p'
      AND pg_get_constraintdef(c.oid) = 'PRIMARY KEY (user_id, nominee_id)'
  ) THEN
    ALTER TABLE user_votes DROP CONSTRAINT IF EXISTS user_votes_pkey;
    ALTER TABLE user_votes ADD PRIMARY KEY (user_id, nominee_id);
  END IF;
END $$;

-- Old accounts stay addressable by their existing sessions. Never link on name alone.
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT
  CHECK (phone ~ '^[+][1-9][0-9]{7,14}$');
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='users'::regclass AND conname='participant_phone_required') THEN
    -- Preserve old accounts until they complete registration using an existing session.
    ALTER TABLE users ADD CONSTRAINT participant_phone_required CHECK (phone IS NOT NULL) NOT VALID;
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS users_phone_idx ON users(phone);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_name_key_key;

-- Keep this expression synchronized with cleanCategoryName in src/lib/participation.ts.
ALTER TABLE categories ADD COLUMN IF NOT EXISTS clean_name TEXT GENERATED ALWAYS AS (
  lower(regexp_replace(normalize(name, NFD) COLLATE "C", '[^A-Za-z0-9]', '', 'g'))
) STORED CONSTRAINT category_clean_name_required CHECK (clean_name <> '');
CREATE UNIQUE INDEX IF NOT EXISTS categories_season_clean_name_idx ON categories(season_id, clean_name);
CREATE INDEX IF NOT EXISTS categories_creator_idx ON categories(season_id, created_by);
CREATE INDEX IF NOT EXISTS nominees_creator_idx ON nominees(category_id, created_by);

CREATE OR REPLACE FUNCTION require_submission_participant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.created_by IS NULL OR NOT EXISTS (
    SELECT 1 FROM users WHERE id=NEW.created_by AND phone IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Participant required' USING ERRCODE='23514', CONSTRAINT='participant_required';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS category_creator_limit ON categories;
CREATE OR REPLACE TRIGGER category_participant_required
  BEFORE INSERT OR UPDATE OF created_by, season_id ON categories
  FOR EACH ROW EXECUTE FUNCTION require_submission_participant();
DROP TRIGGER IF EXISTS nominee_creator_limit ON nominees;
CREATE OR REPLACE TRIGGER nominee_participant_required
  BEFORE INSERT OR UPDATE OF created_by, category_id ON nominees
  FOR EACH ROW EXECUTE FUNCTION require_submission_participant();
DROP FUNCTION IF EXISTS enforce_submission_limit();

-- Narração do Wrapped gerada pela ElevenLabs, endereçada pelo hash do texto.
CREATE TABLE IF NOT EXISTS wrapped_narrations (
  hash TEXT PRIMARY KEY,
  audio BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Tempo de cada caractere da fala, para sincronizar a animação com a voz.
ALTER TABLE wrapped_narrations ADD COLUMN IF NOT EXISTS alignment JSONB;

-- Keep historical star ballots and totals intact. Only the active season switches.
ALTER TABLE seasons ADD COLUMN IF NOT EXISTS podium boolean NOT NULL DEFAULT false;
ALTER TABLE seasons ALTER COLUMN podium SET DEFAULT true;
UPDATE seasons SET podium=true WHERE active AND NOT podium;

CREATE UNIQUE INDEX IF NOT EXISTS nominees_id_category_idx ON nominees(id, category_id);
CREATE TABLE IF NOT EXISTS podium_votes (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id text NOT NULL,
  nominee_id text NOT NULL,
  score int NOT NULL CHECK (score BETWEEN 1 AND 3),
  PRIMARY KEY (user_id, nominee_id),
  UNIQUE (user_id, category_id, score),
  FOREIGN KEY (nominee_id, category_id) REFERENCES nominees(id, category_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS podium_nominee_idx ON podium_votes(nominee_id);

CREATE OR REPLACE VIEW nominee_scores AS
SELECT n.id, CASE WHEN s.podium THEN coalesce(v.points,0) ELSE n.votes END AS points,
       coalesce(v.gold,0) AS gold, coalesce(v.silver,0) AS silver
FROM nominees n JOIN categories c ON c.id=n.category_id JOIN seasons s ON s.id=c.season_id
LEFT JOIN (
  SELECT nominee_id, sum(score)::int AS points,
         (count(*) FILTER (WHERE score=3))::int AS gold,
         (count(*) FILTER (WHERE score=2))::int AS silver
  FROM podium_votes GROUP BY nominee_id
) v ON v.nominee_id=n.id;

-- Enforce the cutoff at write time, including WhatsApp jobs and uploads already in flight.
CREATE OR REPLACE FUNCTION require_open_submissions() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  deadline timestamptz;
BEGIN
  IF TG_TABLE_NAME = 'categories' THEN
    SELECT results_at INTO deadline FROM seasons
      WHERE active AND id IN (OLD.season_id, NEW.season_id) FOR SHARE;
  ELSE
    SELECT s.results_at INTO deadline FROM seasons s
      WHERE s.active AND EXISTS (
        SELECT 1 FROM categories c WHERE c.season_id=s.id AND c.id IN (OLD.category_id, NEW.category_id)
      ) FOR SHARE;
  END IF;
  IF deadline <= clock_timestamp() THEN
    RAISE EXCEPTION 'Submissions closed' USING ERRCODE='23514', CONSTRAINT='submissions_closed';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER category_submission_window
  BEFORE INSERT OR UPDATE OR DELETE ON categories
  FOR EACH ROW EXECUTE FUNCTION require_open_submissions();
CREATE OR REPLACE TRIGGER nominee_submission_window
  BEFORE INSERT OR UPDATE OR DELETE ON nominees
  FOR EACH ROW EXECUTE FUNCTION require_open_submissions();
