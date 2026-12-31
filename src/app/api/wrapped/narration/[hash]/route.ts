import { narrate, narrationCues, storedNarration } from "@/lib/narration";
import { narrationHash, spokenTexts } from "@/lib/wrapped";
import { loadWrapped } from "@/lib/wrapped-server";

/**
 * Only narration of slides this viewer may see is served: never arbitrary text.
 * The ceremony plays only clips the admin synced; the demo synthesizes on first play.
 */
export async function GET(request: Request, context: { params: Promise<{ hash: string }> }) {
  const { hash } = await context.params;
  const params = new URL(request.url).searchParams;
  const demo = params.has("demo");
  const slides = await loadWrapped(demo ? "demo" : "narration");
  const slide = slides?.find((s) => spokenTexts(s).some((t) => narrationHash(t) === hash));
  const text = slide && spokenTexts(slide).find((t) => narrationHash(t) === hash);
  if (!slide || !text) return new Response(null, { status: 404 });
  try {
    const timed = slide.kind === "nominees";
    const clip = demo ? await narrate(text, timed) : await storedNarration(text, timed);
    if (!clip) return new Response(null, { status: 404 });
    // ?cues: when the narrator starts saying each nominee, so tiles appear on cue.
    if (params.has("cues")) {
      if (slide.kind !== "nominees") return new Response(null, { status: 404 });
      const cues = narrationCues(clip.alignment, slide.nominees.map((n) => n.title));
      return Response.json({ cues }, { headers: { "Cache-Control": "private, max-age=86400, immutable" } });
    }
    // Clips are WAV now; ones cached before that are MP3.
    const type = clip.audio.subarray(0, 4).toString("latin1") === "RIFF" ? "audio/wav" : "audio/mpeg";
    return new Response(new Uint8Array(clip.audio), {
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=86400, immutable" },
    });
  } catch (error) {
    console.error(error);
    return new Response(null, { status: 502 });
  }
}
