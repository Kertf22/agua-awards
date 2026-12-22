import "server-only";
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
  return () => { updates.off("update", listener); };
}
