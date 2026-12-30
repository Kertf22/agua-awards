import { serveWhatsAppMedia } from "@/lib/whatsapp-media";
import { isDevParticipantDatabase } from "@/lib/dev-database";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isDevParticipantDatabase()) return new Response(null, { status: 404 });
  return serveWhatsAppMedia(request, (await context.params).id, "testing");
}
