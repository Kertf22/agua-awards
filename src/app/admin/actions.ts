"use server";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { currentUser } from "@/lib/user";
import { isDevParticipantDatabase } from "@/lib/dev-database";
import { cleanCategoryName, participationError } from "@/lib/participation";
import { redirect } from "next/navigation";
import { notifyChange } from "@/lib/notify-change";
import { endAdminSession, requireAdmin, startAdminSession } from "@/lib/admin";
import { ensureDatabase, getPool, slugify } from "@/lib/db";

function field(data: FormData, key: string) { return String(data.get(key) ?? "").trim(); }
export async function login(data: FormData) {
  const user = field(data, "username");
  const supplied = Buffer.from(field(data, "password"));
  const expected = Buffer.from(process.env.ADMIN_PASSWORD?.trim() ?? "");
  const section = field(data, "secao");
  const tab = section === "temporadas" || (section === "participantes" && isDevParticipantDatabase()) ? section : null;
  if (!expected.length || user !== "admin" || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    redirect(tab ? `/admin?erro=login&secao=${tab}` : "/admin?erro=login");
  }
  await startAdminSession();
  redirect(tab ? `/admin?secao=${tab}` : "/admin");
}
export async function logout() { await endAdminSession(); redirect("/admin"); }
function resultsDate(data: FormData) {
  const value = field(data, "resultsAt");
  const date = new Date(`${value}:00-03:00`);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || !Number.isFinite(date.getTime()) ||
      new Date(date.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 16) !== value) {
    throw new Error("Informe uma data e hora válidas para a divulgação.");
  }
  return date;
}

export async function updateSeasonResults(data: FormData) {
  await requireAdmin();
  await ensureDatabase();
  await getPool().query("UPDATE seasons SET results_at = $1 WHERE id = $2", [resultsDate(data), field(data, "id")]);
  notifyChange();
}

export async function createSeason(data: FormData) {
  await requireAdmin(); await ensureDatabase();
  const name = field(data, "name").slice(0, 80);
  if (!name) throw new Error("Informe o nome da temporada.");
  const resultsAt = resultsDate(data);
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(7345201)");
    await client.query("UPDATE seasons SET active = false WHERE active");
    await client.query("INSERT INTO seasons (id, name, active, results_at) VALUES ($1, $2, true, $3)", [randomUUID(), name, resultsAt]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  notifyChange();
}
function categoryFailure(error: unknown) {
  const reason = participationError(error);
  if (!reason) throw error;
  return reason;
}

export async function updateCategory(data: FormData) {
  await requireAdmin(); await ensureDatabase();
  const id = field(data, "id"); const name = field(data, "name").slice(0, 60);
  if (name.length < 3 || !cleanCategoryName(name)) return "Use ao menos três caracteres e inclua letras ou números.";
  const nomineeType = field(data, "nomineeType");
  if (nomineeType !== "text" && nomineeType !== "image" && nomineeType !== "person") return "Selecione o tipo de indicação.";
  try {
    await getPool().query("UPDATE categories SET name=$1, description=$2, emoji=$3, nominee_type=$5 WHERE id=$4 AND season_id=(SELECT id FROM seasons WHERE active)", [name, field(data,"description").slice(0,200), field(data,"emoji").slice(0,8) || "🏆", id, nomineeType]);
  } catch (error) { return categoryFailure(error); }
  notifyChange();
}
export async function addCategory(data: FormData) {
  await requireAdmin(); await ensureDatabase();
  const name = field(data,"name").slice(0,60);
  if (name.length < 3 || !cleanCategoryName(name)) return "Use ao menos três caracteres e inclua letras ou números.";
  const slug = `${slugify(name) || "categoria"}-${randomUUID().slice(0,8)}`;
  const nomineeType = field(data, "nomineeType");
  if (nomineeType !== "text" && nomineeType !== "image" && nomineeType !== "person") return "Selecione o tipo de indicação.";
  const creator = await currentUser();
  if (!creator) redirect("/");
  try {
    await getPool().query("INSERT INTO categories (id, season_id, slug, name, description, emoji, nominee_type, created_by) VALUES ($1,(SELECT id FROM seasons WHERE active),$2,$3,$4,$5,$6,$7)", [randomUUID(),slug,name,field(data,"description").slice(0,200),field(data,"emoji").slice(0,8) || "🏆", nomineeType,creator.id]);
  } catch (error) { return categoryFailure(error); }
  notifyChange();
}
export async function deleteCategory(data: FormData) {
  await requireAdmin(); await ensureDatabase();
  await getPool().query("DELETE FROM categories WHERE id=$1 AND season_id=(SELECT id FROM seasons WHERE active)", [field(data,"id")]); notifyChange();
}
export async function updateNominee(data: FormData) {
  await requireAdmin(); await ensureDatabase();
  const title = field(data,"title").slice(0,280); if (title.length < 2) throw new Error("Título inválido.");
  await getPool().query("UPDATE nominees SET title=$1, author=$2, caption=$4 WHERE id=$3 AND category_id IN (SELECT id FROM categories WHERE season_id=(SELECT id FROM seasons WHERE active))", [title,field(data,"author").slice(0,60) || "Anônimo",field(data,"id"),field(data,"caption").slice(0,280) || null]); notifyChange();
}
export async function deleteNominee(data: FormData) {
  await requireAdmin(); await ensureDatabase();
  await getPool().query("DELETE FROM nominees WHERE id=$1 AND category_id IN (SELECT id FROM categories WHERE season_id=(SELECT id FROM seasons WHERE active))", [field(data,"id")]); notifyChange();
}
