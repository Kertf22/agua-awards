"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { endAdminSession } from "@/lib/admin";
import { ensureDatabase, getPool } from "@/lib/db";
import { normalizeParticipantPhone } from "@/lib/participation";
import { currentProfile } from "@/lib/user";
import { isDevParticipantDatabase } from "@/lib/dev-database";
import { createDevPhoneSession } from "@/lib/dev-phone-login";

async function saveSession(token: string) {
  (await cookies()).set("agua_session", token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 * 10,
  });
}

/** Revoke only this browser's session and clear any admin access before switching users. */
export async function logoutParticipant() {
  const store = await cookies();
  const token = store.get("agua_session")?.value;
  if (token) await getPool().query("DELETE FROM user_sessions WHERE token = $1", [token]);
  store.delete("agua_session");
  await endAdminSession();
  redirect("/", RedirectType.replace);
}

/** A legacy participant can add a phone only from their existing session. */
export async function enter(_previous: string, formData: FormData): Promise<string> {
  const suppliedPhone = String(formData.get("phone") ?? "");
  if (isDevParticipantDatabase()) {
    const token = randomUUID();
    const error = await createDevPhoneSession(getPool(), suppliedPhone, token);
    if (error) return error;
    await saveSession(token);
    revalidatePath("/", "layout");
    return "";
  }
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  const phone = normalizeParticipantPhone(suppliedPhone);
  if (!name || name.length > 60) return "Informe um nome de até 60 caracteres.";
  if (!phone) return "Confira o número com DDD. Para outros países, inclua + e o código do país.";
  await ensureDatabase();
  const profile = await currentProfile();
  if (profile?.registered) return "";
  const token = randomUUID();
  const client = await getPool().connect();
  const conflict = "Não foi possível combinar esse nome e número. Confira os dados ou fale com a organização.";
  try {
    await client.query("BEGIN");
    const values = [profile?.id ?? randomUUID(), name, name.toLocaleLowerCase("pt-BR"), phone];
    const { rows } = await client.query<{ id: string }>(profile
      ? `UPDATE users SET name=$2, name_key=$3, phone=$4 WHERE id=$1 AND phone IS NULL RETURNING id`
      : `INSERT INTO users (id, name, name_key, phone) VALUES ($1,$2,$3,$4)
         ON CONFLICT (phone) DO UPDATE SET name_key=EXCLUDED.name_key
         WHERE users.name_key=EXCLUDED.name_key AND users.id NOT LIKE 'wa-dev:%' RETURNING id`, values);
    if (!rows.length) {
      await client.query("ROLLBACK");
      return conflict;
    }
    if (!profile) await client.query("INSERT INTO user_sessions (token, user_id) VALUES ($1, $2)", [token, rows[0].id]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    if (error instanceof Error && "constraint" in error && error.constraint === "users_phone_idx") return conflict;
    throw error;
  } finally {
    client.release();
  }
  if (!profile) await saveSession(token);
  revalidatePath("/", "layout");
  return "";
}
