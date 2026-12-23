import { getPool } from "@/lib/db";
import { isDevParticipantDatabase } from "@/lib/dev-database";
import { cookies } from "next/headers";
import { z } from "zod";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!isDevParticipantDatabase() || !z.uuid().safeParse(id).success) return new Response(null, { status: 404 });
  const token = (await cookies()).get("agua_session")?.value;
  if (!token) return new Response(null, { status: 401 });
  const audio = new URL(request.url).searchParams.get("audio") === "1";
  const { rows } = await getPool().query<{ mime: string; body: Buffer }>(
    `SELECT CASE WHEN $3 THEN audio_mime ELSE mime END AS mime,
            CASE WHEN $3 THEN audio ELSE body END AS body FROM dev_whatsapp_media
     WHERE nominee_id=$1 AND (NOT $3 OR audio IS NOT NULL) AND current_database()='testing'
       AND EXISTS (SELECT 1 FROM user_sessions s JOIN users u ON u.id=s.user_id
                   WHERE s.token=$2 AND u.phone IS NOT NULL)`, [id, token, audio],
  );
  if (!rows.length) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(rows[0].body), { headers: {
    "Content-Type": rows[0].mime, "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin",
  } });
}
