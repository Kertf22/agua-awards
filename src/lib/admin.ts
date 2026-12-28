import { createHmac, timingSafeEqual } from "node:crypto";
import { io } from "next/cache";
import { cookies } from "next/headers";

const COOKIE = "agua-admin";

function adminPassword(user: string) {
  if (user === "admin") return process.env.ADMIN_PASSWORD?.trim();
  if (user === "thiago") return process.env.ADMIN_THIAGO_PASSWORD?.trim();
}

function signature(user: string, expires: string, password: string) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("Configure ADMIN_SESSION_SECRET com pelo menos 32 caracteres.");
  return createHmac("sha256", secret).update(`admin-v3:${user}:${expires}:`).update(password).digest("hex");
}
export async function isAdmin() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return false;
  const [user, expires, mac, extra] = token.split(".");
  const password = adminPassword(user);
  if (!password || extra !== undefined || !/^\d+$/.test(expires) || !/^[a-f0-9]{64}$/.test(mac)) return false;
  await io();
  if (Number(expires) < Date.now()) return false;
  return timingSafeEqual(Buffer.from(mac, "hex"), Buffer.from(signature(user, expires, password), "hex"));
}
export async function requireAdmin() {
  if (!(await isAdmin())) throw new Error("Acesso não autorizado.");
}
export async function startAdminSession(user: string, supplied: string) {
  const password = adminPassword(user);
  if (!password) return false;
  const expected = Buffer.from(password);
  const input = Buffer.from(supplied);
  if (input.length !== expected.length || !timingSafeEqual(input, expected)) return false;

  const expires = String(Date.now() + 8 * 60 * 60 * 1000);
  (await cookies()).set(COOKIE, `${user}.${expires}.${signature(user, expires, password)}`, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 8 * 60 * 60 });
  return true;
}
export async function endAdminSession() { (await cookies()).delete(COOKIE); }
