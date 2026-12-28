import type { Pool } from "pg";
import { isDevParticipantDatabase } from "./dev-database";
import { normalizeParticipantPhone } from "./participation";

/** Some Brazilian WhatsApp profiles still use the pre-migration eight-digit mobile number. */
function phoneCandidates(value: string) {
  const compact = value.trim().replace(/[\s().-]/g, "");
  const legacy = /^(?:\+?55)?([1-9]\d[6-9]\d{7})$/.exec(compact);
  if (legacy) return { exact: `+55${legacy[1]}`, legacy: null };
  const exact = normalizeParticipantPhone(value);
  if (!exact) return null;
  const mobile = /^(\+55[1-9]\d)9([6-9]\d{7})$/.exec(exact);
  return { exact, legacy: mobile ? mobile[1] + mobile[2] : null };
}

export async function createPhoneSession(pool: Pool, value: string, token: string) {
  const dev = isDevParticipantDatabase();
  const production = process.env.NODE_ENV === "production" &&
    (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production");
  if (!dev && !production) return "Login por número indisponível.";
  const phone = phoneCandidates(value);
  if (!phone) return "Confira o número do WhatsApp com DDD.";
  // Prefer an exact match. Only a WhatsApp-created account can use the legacy fallback.
  const result = await pool.query(`INSERT INTO user_sessions (token, user_id)
    SELECT $1, id FROM users WHERE (current_database()='testing') = $4
      AND (phone=$2 OR ($4 AND phone=$3 AND id LIKE 'wa-dev:%'))
    ORDER BY (phone=$2) DESC LIMIT 1`, [token, phone.exact, phone.legacy, dev]);
  return result.rowCount ? "" : "Número não encontrado. Use o WhatsApp já cadastrado no Água Awards.";
}
