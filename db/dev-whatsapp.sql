-- Apply after schema.sql, only to the development database.
DO $$ BEGIN
  IF current_database() <> 'testing' THEN RAISE EXCEPTION 'Development database required'; END IF;
END $$;

-- Keep receipts even when the entry is removed: replay must not recreate it.
CREATE TABLE IF NOT EXISTS dev_whatsapp_receipts (
  request_id text PRIMARY KEY,
  participant_id text NOT NULL REFERENCES users(id),
  operation text NOT NULL CHECK (operation IN ('create_category','create_nominee')),
  entry_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE nominees ADD COLUMN IF NOT EXISTS dev_content_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS dev_nominee_content_idx
  ON nominees(category_id, dev_content_hash) WHERE dev_content_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS dev_whatsapp_media (
  nominee_id text PRIMARY KEY REFERENCES nominees(id) ON DELETE CASCADE,
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  body bytea NOT NULL CHECK (octet_length(body) BETWEEN 12 AND 4194304)
);
