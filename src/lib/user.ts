import { cookies } from "next/headers";
import { ensureDatabase, getPool } from "@/lib/db";

/** Expose registration status, never the private phone number. */
export async function currentProfile() {
  const token = (await cookies()).get("agua_session")?.value;
  if (!token) return null;
  await ensureDatabase();
  const { rows } = await getPool().query<{ id: string; name: string; registered: boolean }>(
    "SELECT users.id, users.name, users.phone IS NOT NULL AS registered FROM user_sessions JOIN users ON users.id = user_sessions.user_id WHERE user_sessions.token = $1", [token],
  );
  return rows[0] ?? null;
}

/** Only complete profiles may submit entries or votes. */
export async function currentUser() {
  const profile = await currentProfile();
  return profile?.registered ? profile : null;
}
