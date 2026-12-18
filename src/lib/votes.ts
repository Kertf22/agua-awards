import { currentUser } from "./user";
import { ensureDatabase, getPool } from "./db";
import type { VoteMap } from "./types";

export async function readVoteMap(): Promise<VoteMap> {
  const user = await currentUser();
  if (!user) return {};
  await ensureDatabase();
  const { rows } = await getPool().query<{ category_id: string; nominee_id: string }>("SELECT category_id, nominee_id FROM user_votes WHERE user_id=$1", [user.id]);
  return Object.fromEntries(rows.map(row => [row.category_id, row.nominee_id]));
}
