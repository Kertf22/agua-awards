import { createHmac, timingSafeEqual } from "node:crypto";
import { io } from "next/cache";
import { cookies } from "next/headers";

const COOKIE = "agua-admin";
function signature(value: string) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("Configure ADMIN_SESSION_SECRET com pelo menos 32 caracteres.");
  return createHmac("sha256", secret).update("admin-v2:").update(value).digest("hex");
}
export async function isAdmin() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || !process.env.ADMIN_PASSWORD?.trim()) return false;
  const [expires, mac] = token.split(".");
  if (!expires || !mac || !/^\d+$/.test(expires) || !/^[a-f0-9]{64}$/.test(mac)) return false;
  await io();
  if (Number(expires) < Date.now()) return false;
  return timingSafeEqual(Buffer.from(mac, "hex"), Buffer.from(signature(expires), "hex"));
}
export async function requireAdmin() {
  if (!(await isAdmin())) throw new Error("Acesso não autorizado.");
}
export async function startAdminSession() {
  const expires = String(Date.now() + 8 * 60 * 60 * 1000);
  (await cookies()).set(COOKIE, `${expires}.${signature(expires)}`, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 8 * 60 * 60 });
}
export async function endAdminSession() { (await cookies()).delete(COOKIE); }
