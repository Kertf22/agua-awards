import { commandText } from "./command-text.ts";
import type { DatabaseSync } from "node:sqlite";

export function isAnswer(text: unknown): text is string {
  return typeof text === "string" && /^(?:sim|n[aã]o)[.!]?$/iu.test(text.trim());
}

// Only accept a standalone answer after the question was delivered. Bind it to
// one proposal at capture time, before another worker can process a new request.
export function initializeConfirmations(db: DatabaseSync) {
  db.function("nomination_answer", text => Number(isAnswer(text)));
  db.function("removal_number", text => typeof text === "string" && /^(?:!agua\s+remover\s+)?\d{1,6}$/iu.test(commandText(text))
    ? (text.trim().startsWith("!") ? 2 : 1) : 0);
  db.exec(`CREATE TEMP TABLE nomination_choices (
    group_id TEXT, sender TEXT, original TEXT, writing INTEGER, category_id TEXT,
    name TEXT, kind TEXT, source TEXT, opened INTEGER, answer TEXT, prompt TEXT, preview TEXT,
    PRIMARY KEY(group_id,original)
  ) STRICT;
  CREATE UNIQUE INDEX one_open_request ON nomination_choices(group_id,sender) WHERE answer IS NULL;
  CREATE TEMP TRIGGER capture_answer AFTER INSERT ON messages
    WHEN NEW.group_id=sandbox_group() AND NEW.kind IN ('conversation','extendedTextMessage')
      AND (nomination_answer(NEW.content) OR removal_number(NEW.content))
    BEGIN
      UPDATE nomination_choices SET answer=NEW.whatsapp_message_id
      WHERE group_id=NEW.group_id AND sender=CASE WHEN NEW.from_me THEN 'self' ELSE NEW.sender_id END
        AND ((kind='removal_list' AND removal_number(NEW.content)) OR (kind<>'removal_list' AND nomination_answer(NEW.content)))
        AND answer IS NULL AND opened > unixepoch()-120
        AND NEW.sent_at_seconds BETWEEN opened AND opened+119
        AND (NEW.quoted_message_id IS NULL OR NEW.quoted_message_id=prompt);
      INSERT INTO commands(group_id,message_id,command)
        SELECT group_id,answer,CASE WHEN kind='edit_confirm' THEN 'dev_edit' WHEN kind IN ('removal_list','removal_confirm') THEN 'dev_remove' WHEN writing THEN 'dev_write' ELSE 'preview' END
        FROM nomination_choices WHERE group_id=NEW.group_id AND answer=NEW.whatsapp_message_id AND removal_number(NEW.content)<>2;
    END;`);
}

export function confirmations(db: DatabaseSync, group: string, sender: string) {
  return {
    clear() {
      db.prepare("DELETE FROM nomination_choices WHERE group_id=? AND sender=? AND answer IS NULL").run(group, sender);
    },
    offer(original: string, write: boolean, item: { id: string; name: string; nomineeType?: string }, source: string | null, preview: string | null = null) {
      db.prepare("DELETE FROM nomination_choices WHERE opened <= unixepoch()-120 AND answer IS NULL").run();
      db.prepare(`INSERT OR REPLACE INTO nomination_choices VALUES (?,?,?,?,?,?,?,?,NULL,NULL,NULL,?)`)
        .run(group, sender, original, Number(write), item.id, item.name, item.nomineeType ?? "text", source, preview);
    },
    take(answer: string, write: boolean) {
      return db.prepare(`DELETE FROM nomination_choices WHERE group_id=? AND sender=? AND answer=? AND writing=?
        RETURNING original,category_id,name,kind,source,preview`).get(group, sender, answer, Number(write));
    },
  };
}
