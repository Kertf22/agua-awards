import { serveWhatsAppMedia } from "@/lib/whatsapp-media";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (new URL(process.env.DATABASE_URL ?? "http://localhost").pathname !== "/neondb") return new Response(null, { status: 404 });
  return serveWhatsAppMedia(request, (await context.params).id, "neondb");
}
