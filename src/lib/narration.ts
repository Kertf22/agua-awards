import { ensureDatabase, getPool } from "@/lib/db";
import { medianPitch, wav } from "@/lib/pitch";
import { NARRATION_TAKES, narrationHash, narrationModel, narrationSettings, narrationVoice } from "@/lib/wrapped";

/** When each character of the spoken text starts, in seconds. */
type Alignment = { characters: string[]; starts: number[] };
type Clip = { audio: Buffer; alignment: Alignment | null };

const inFlight = new Map<string, Promise<Clip>>();

/**
 * Returns the narrator clip for `text`, calling ElevenLabs only once per text.
 * With `timed`, a clip cached before timing data existed is generated again.
 */
export function narrate(text: string, timed = false): Promise<Clip> {
  const key = `${narrationHash(text)}${timed ? ":timed" : ""}`;
  let pending = inFlight.get(key);
  if (!pending) {
    pending = cachedOrSynthesized(text, timed).finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  return pending;
}

async function cachedOrSynthesized(text: string, timed: boolean): Promise<Clip> {
  await ensureDatabase();
  const pool = getPool();
  const hash = narrationHash(text);
  const { rows: [cached] } = await pool.query<Clip>("SELECT audio, alignment FROM wrapped_narrations WHERE hash = $1", [hash]);
  if (cached && (cached.alignment || !timed)) return cached;
  const clip = await synthesize(text);
  await pool.query(
    `INSERT INTO wrapped_narrations (hash, audio, alignment) VALUES ($1, $2, $3)
     ON CONFLICT (hash) DO UPDATE SET audio = EXCLUDED.audio, alignment = EXCLUDED.alignment`,
    [hash, clip.audio, JSON.stringify(clip.alignment)],
  );
  return clip;
}

/** The stored clip for `text`, never synthesized; null until the admin syncs it. */
export async function storedNarration(text: string, timed = false): Promise<Clip | null> {
  await ensureDatabase();
  const { rows: [cached] } = await getPool().query<Clip>("SELECT audio, alignment FROM wrapped_narrations WHERE hash = $1", [narrationHash(text)]);
  return cached && (cached.alignment || !timed) ? cached : null;
}

/** Hashes of the clips already stored; a timed clip counts only with its word timing. */
export async function storedNarrations(clips: { text: string; timed: boolean }[]): Promise<Set<string>> {
  if (!clips.length) return new Set();
  await ensureDatabase();
  const { rows } = await getPool().query<{ hash: string; timed: boolean }>(
    "SELECT hash, alignment IS NOT NULL AS timed FROM wrapped_narrations WHERE hash = ANY($1)",
    [clips.map((c) => narrationHash(c.text))],
  );
  const stored = new Map(rows.map((r) => [r.hash, r.timed]));
  return new Set(clips.map((c) => narrationHash(c.text)).filter((hash, i) => stored.has(hash) && (!clips[i].timed || stored.get(hash))));
}

/** Seconds at which each phrase is first spoken, searched in order; null when not found. */
export function narrationCues(alignment: Alignment | null, phrases: string[]) {
  if (!alignment) return phrases.map(() => null);
  const spoken = alignment.characters.join("").toLocaleLowerCase("pt-BR");
  let from = 0;
  return phrases.map((phrase) => {
    const at = spoken.indexOf(phrase.toLocaleLowerCase("pt-BR"), from);
    if (at < 0) return null;
    from = at + phrase.length;
    return alignment.starts[at] ?? null;
  });
}

/**
 * ElevenLabs caps concurrent requests per plan (3 on Starter); extra calls wait their turn.
 * The page's warm-up and the audio route may load separate copies of this module, so the
 * count lives on globalThis to be shared by the whole process.
 */
const MAX_CONCURRENT = 2;
const slots = ((globalThis as { __narrationSlots?: { running: number; queue: (() => void)[] } }).__narrationSlots ??= { running: 0, queue: [] });

async function limited<T>(task: () => Promise<T>): Promise<T> {
  while (slots.running >= MAX_CONCURRENT) await new Promise<void>((resolve) => slots.queue.push(resolve));
  slots.running++;
  try {
    return await task();
  } finally {
    slots.running--;
    slots.queue.shift()?.();
  }
}

/**
 * The same settings deliver each line differently every time, and the deeper takes sound
 * the most like a ceremony host: generate a few and keep the one with the lowest voice.
 */
async function synthesize(text: string): Promise<Clip> {
  let best: { clip: Clip; pitch: number } | null = null;
  for (let take = 0; take < NARRATION_TAKES; take++) {
    const clip = await withRetry(() => limited(() => request(text)));
    const pitch = medianPitch(clip.audio, SAMPLE_RATE);
    if (!best || pitch < best.pitch) best = { clip, pitch };
  }
  return { ...best!.clip, audio: wav(best!.clip.audio, SAMPLE_RATE) };
}

async function withRetry<T>(task: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      if (!(error instanceof RateLimited) || attempt >= 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
    }
  }
}

class RateLimited extends Error {}

/** Raw PCM, so each take's pitch can be measured; 24 kHz is plenty for a voice. */
const SAMPLE_RATE = 24000;

/** Returns raw 16-bit PCM; synthesize() wraps the chosen take as WAV. */
async function request(text: string): Promise<Clip> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("Configure ELEVENLABS_API_KEY.");
  const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${narrationVoice()}/with-timestamps?output_format=pcm_${SAMPLE_RATE}`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      model_id: narrationModel(),
      language_code: "pt",
      seed: Math.floor(Math.random() * 4_294_967_295),
      voice_settings: narrationSettings(),
    }),
  });
  if (response.status === 429) throw new RateLimited(await response.text());
  if (!response.ok) throw new Error(`ElevenLabs ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const body = (await response.json()) as {
    audio_base64: string;
    alignment?: { characters: string[]; character_start_times_seconds: number[] } | null;
  };
  return {
    audio: Buffer.from(body.audio_base64, "base64"),
    alignment: body.alignment ? { characters: body.alignment.characters, starts: body.alignment.character_start_times_seconds } : null,
  };
}

/** Generates every clip in order ahead of playback; failures fall back to captions later. */
export async function warmNarrations(clips: { text: string; timed: boolean }[]) {
  if (!process.env.ELEVENLABS_API_KEY) return;
  for (const { text, timed } of clips) {
    try {
      await narrate(text, timed);
    } catch (error) {
      console.error(error);
      return;
    }
  }
}
