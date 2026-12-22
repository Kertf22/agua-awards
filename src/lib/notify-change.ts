import { revalidatePath } from "next/cache";
import { emitUpdate } from "./events";

/** Invalidate shared data and notify connected tabs only after a successful write. */
export function notifyChange() {
  revalidatePath("/", "layout");
  emitUpdate();
}
