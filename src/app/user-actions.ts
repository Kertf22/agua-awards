"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { endAdminSession } from "@/lib/admin";
import { ensureDatabase, getPool } from "@/lib/db";
import { createPhoneSession } from "@/lib/phone-login";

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

export async function enter(_previous: string, formData: FormData): Promise<string> {
  const token = randomUUID();
  await ensureDatabase();
  const error = await createPhoneSession(getPool(), String(formData.get("phone") ?? ""), token);
  if (error) return error;
  await saveSession(token);
  revalidatePath("/", "layout");
  return "";
}
