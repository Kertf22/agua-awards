-- Run once in a transaction. Never import the test inbox or participants.
DO $$ BEGIN
  IF current_database() <> 'neondb' THEN RAISE EXCEPTION 'Production database required'; END IF;
END $$;

CREATE TABLE IF NOT EXISTS whatsapp_receipts (
  request_id text PRIMARY KEY,
  participant_id text NOT NULL REFERENCES users(id),
  operation text NOT NULL,
  entry_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE whatsapp_receipts DROP CONSTRAINT IF EXISTS whatsapp_receipts_operation_check;
ALTER TABLE whatsapp_receipts ADD CONSTRAINT whatsapp_receipts_operation_check
  CHECK (operation IN ('create_category','create_nominee','edit_nominee'));

ALTER TABLE nominees ADD COLUMN IF NOT EXISTS whatsapp_content_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_nominee_content_idx
  ON nominees(category_id, whatsapp_content_hash) WHERE whatsapp_content_hash IS NOT NULL;
CREATE TABLE IF NOT EXISTS whatsapp_media (
  nominee_id text PRIMARY KEY REFERENCES nominees(id) ON DELETE CASCADE,
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  body bytea NOT NULL,
  audio_mime text,
  audio bytea,
  CHECK ((audio IS NULL AND audio_mime IS NULL AND octet_length(body) BETWEEN 12 AND 4194304)
    OR (audio IS NOT NULL AND audio_mime IS NOT NULL AND audio_mime IN ('audio/ogg','audio/mp4')
        AND mime='image/webp' AND octet_length(body) BETWEEN 12 AND 16777216
        AND octet_length(audio) BETWEEN 12 AND 1000000))
);
