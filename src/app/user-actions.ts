"use server";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { ensureDatabase, getPool } from "@/lib/db";

export async function enter(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (!name || name.length > 60) return;
  await ensureDatabase();
  const pool = getPool();
  const { rows } = await pool.query<{ id: string }>(
    "INSERT INTO users (id, name, name_key) VALUES ($1, $2, $3) ON CONFLICT (name_key) DO UPDATE SET name_key = EXCLUDED.name_key RETURNING id",
    [randomUUID(), name, name.toLocaleLowerCase("pt-BR")],
  );
  const token = randomUUID();
  await pool.query("INSERT INTO user_sessions (token, user_id) VALUES ($1, $2)", [token, rows[0].id]);
  (await cookies()).set("agua_session", token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 * 10 });
  revalidatePath("/", "layout");
}
