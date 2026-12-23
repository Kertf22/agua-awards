import { narrate, narrationCues } from "@/lib/narration";
import { narrationHash, spokenTexts } from "@/lib/wrapped";
import { loadWrapped } from "@/lib/wrapped-server";

/** Only narration of slides this viewer may see can be synthesized: never arbitrary text. */
export async function GET(request: Request, context: { params: Promise<{ hash: string }> }) {
  const { hash } = await context.params;
  const params = new URL(request.url).searchParams;
  const { slides } = await loadWrapped(params.has("demo"));
  const slide = slides?.find((s) => spokenTexts(s).some((t) => narrationHash(t) === hash));
  const text = slide && spokenTexts(slide).find((t) => narrationHash(t) === hash);
  if (!slide || !text) return new Response(null, { status: 404 });
  try {
    // ?cues: when the narrator starts saying each nominee, so tiles appear on cue.
    if (params.has("cues")) {
      if (slide.kind !== "nominees") return new Response(null, { status: 404 });
      const cues = await narrationCues(text, slide.nominees.map((n) => n.title));
      return Response.json({ cues }, { headers: { "Cache-Control": "private, max-age=86400, immutable" } });
    }
    const { audio } = await narrate(text, slide.kind === "nominees");
    // Clips are WAV now; ones cached before that are MP3.
    const type = audio.subarray(0, 4).toString("latin1") === "RIFF" ? "audio/wav" : "audio/mpeg";
    return new Response(new Uint8Array(audio), {
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=86400, immutable" },
    });
  } catch (error) {
    console.error(error);
    return new Response(null, { status: 502 });
  }
}
