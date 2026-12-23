import "server-only";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { requireAdmin } from "./admin";
import { isDevDatabase } from "./dev-database";
import { changePanelAccess, readWhatsAppPanel, type AccessChange, type PanelDatabase } from "./whatsapp-panel";

type Connection = PanelDatabase & { close(): void };

function supportsSQLite(module: object | undefined): module is { DatabaseSync: new (path: string, options: { readOnly: boolean }) => Connection } {
  return !!module && "DatabaseSync" in module && typeof module.DatabaseSync === "function";
}

/** Local DEV only. Never accept a file path, group or owner identity from browser configuration. */
async function withPanel<T>(readOnly: boolean, run: (db: PanelDatabase) => T) {
  if (!isDevDatabase()) return null;
  await requireAdmin();
  const path = join(process.cwd(), "bot/data/test-messages.sqlite");
  const sqlite = process.getBuiltinModule("node:sqlite");
  if (!supportsSQLite(sqlite) || !existsSync(path)) return null;
  let db: Connection | undefined;
  try {
    db = new sqlite.DatabaseSync(path, { readOnly });
    db.exec("PRAGMA busy_timeout=2000");
    return run(db);
  } catch {
    console.error("Não foi possível acessar o SQLite do painel Grupo teste.");
    return null;
  } finally {
    db?.close();
  }
}

export function loadWhatsAppPanel() {
  return withPanel(true, readWhatsAppPanel);
}

export function saveWhatsAppAccess(change: AccessChange) {
  return withPanel(false, db => changePanelAccess(db, change));
}
