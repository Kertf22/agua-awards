import { currentUser } from "./user";
import { ensureDatabase, getPool } from "./db";
import type { VoteMap } from "./types";

export async function readVoteMap(): Promise<VoteMap> {
  const user = await currentUser();
  if (!user) return {};
  await ensureDatabase();
  const { rows } = await getPool().query<{ nominee_id: string; score: number }>("SELECT nominee_id, score FROM podium_votes WHERE user_id=$1", [user.id]);
  return Object.fromEntries(rows.map(row => [row.nominee_id, row.score]));
}
