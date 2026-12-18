import { cookies } from "next/headers";
import { ensureDatabase, getPool } from "@/lib/db";

export async function currentUser() {
  const token = (await cookies()).get("agua_session")?.value;
  if (!token) return null;
  await ensureDatabase();
  const { rows } = await getPool().query<{ id: string; name: string }>(
    "SELECT users.id, users.name FROM user_sessions JOIN users ON users.id = user_sessions.user_id WHERE user_sessions.token = $1", [token],
  );
  return rows[0] ?? null;
}
