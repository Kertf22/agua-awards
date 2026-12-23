import "server-only";
import { watchFile, unwatchFile } from "node:fs";
import { join } from "node:path";
import { isDevDatabase } from "./dev-database";
import { EventEmitter } from "node:events";

declare global {
  var awardsUpdates: EventEmitter | undefined;
}

// One listener per connected tab, shared across route and action bundles.
const updates = globalThis.awardsUpdates ??= new EventEmitter().setMaxListeners(0);

/** Broadcast a shared data change within this Node process. */
export function emitUpdate() {
  updates.emit("update");
}

/** Subscribe until the owning SSE connection calls the returned cleanup. */
export function subscribeToUpdates(listener: () => void) {
  updates.on("update", listener);
  // The participant sync runs in a separate process sharing the local sandbox directory.
  const marker = isDevDatabase() ? join(process.cwd(), "bot/data/participants.changed") : null;
  const changed = (current: import("node:fs").Stats) => {
    if (current.nlink) listener();
  };
  if (marker) watchFile(marker, { persistent: false, interval: 500 }, changed);
  return () => {
    updates.off("update", listener);
    if (marker) unwatchFile(marker, changed);
  };
}
