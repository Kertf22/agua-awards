import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { rankNominees } from "@/lib/db";
import type { Category, Nominee } from "@/lib/types";

export type WrappedNominee = Pick<Nominee, "id" | "title" | "imageUrl" | "saidBy" | "votes">;

type SlideBase = {
  id: string;
  /**
   * Narrator script, shown as captions and sent to text-to-speech.
   * Bracketed delivery tags such as "[excited]" are spoken as tone, never shown.
   */
  narration: string;
  audioUrl?: string;
};

export type WrappedSlide = SlideBase & (
  | { kind: "intro" | "video"; videoUrl: string }
  | { kind: "category"; emoji: string; name: string }
  | { kind: "nominees"; name: string; nominees: WrappedNominee[] }
  | {
      kind: "winner"; name: string; emoji: string; winners: WrappedNominee[]; position: number;
      /** Spoken after the drumroll, as the winner appears. */
      revealNarration?: string;
      revealAudioUrl?: string;
    }
  | { kind: "outro"; categories: number }
);

const points = (n: number) => `${n} ${n === 1 ? "ponto" : "pontos"}`;

function list(names: string[]) {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
}

function toWrapped({ id, title, imageUrl, saidBy, votes }: Nominee): WrappedNominee {
  return { id, title, imageUrl, saidBy, votes };
}

const OPENING_SPEECH = [
  "Senhoras e senhores... boa noite, e sejam muito bem-vindos ao Água Awards!",
  "[dramatic pause] Esta é a noite em que celebramos o que o grupo produziu de mais memorável nesta temporada.",
  "As mentiras mais descaradas, as ideias mais bostas e as figurinhas mais duvidosas.",
  "Vocês indicaram. Vocês votaram. [long pause] E agora... chegou a hora da verdade.",
  "Que comece a premiação.",
].join(" ");

export function buildWrapped(categories: Category[], nominees: Nominee[]): WrappedSlide[] {
  const byCategory = Map.groupBy(nominees, (n) => n.categoryId);
  const contested = categories.filter((c) => byCategory.has(c.id));

  const slides: WrappedSlide[] = [{
    id: "intro",
    kind: "intro",
    videoUrl: "/wrapped/abertura.mp4",
    narration: OPENING_SPEECH,
  }];

  contested.forEach((category) => {
    // Nominees are announced in submission order, so the order never hints at the winner.
    const entries = byCategory.get(category.id) ?? [];
    const ranked = rankNominees(entries);
    const key = `categoria-${category.slug}`;

    slides.push(
      {
        id: `${key}-abertura`,
        kind: "category",
        emoji: category.emoji || "✦",
        name: category.name,
        narration: `${category.name}.`,
      },
      {
        id: `${key}-indicados`,
        kind: "nominees",
        name: category.name,
        nominees: entries.map(toWrapped),
        // Photo/video nominees each get the stage, so the narrator pauses between names.
        narration: entries.some((n) => n.imageUrl)
          ? `Os indicados são... ${entries.map((n) => `[long pause] ${n.title}.`).join(" ")}`
          : `Os indicados são: ${list(entries.map((n) => n.title))}.`,
      },
    );

    for (const position of [3, 2, 1]) {
      const winners = ranked.filter(n => n.position === position && n.votes > 0);
      if (!winners.length && position !== 1) continue;
      const place = position === 3 ? "terceiro" : "segundo";
      const top = winners[0]?.votes;
      slides.push({
        id: `${key}-lugar-${position}`,
        kind: "winner",
        position,
        name: category.name,
        emoji: ["", "🥇", "🥈", "🥉"][position],
        winners: winners.map(toWrapped),
        narration: !winners.length
          ? `Ninguém pontuou em ${category.name}. Fica para a próxima!`
          : position !== 1
            ? `[dramatic pause] Em ${place} lugar...`
            : winners.length === 1
              ? `[dramatic pause] E o Água Award de ${category.name} vai para...`
              : `[dramatic pause] Em ${category.name}, temos um empate! O prêmio vai para...`,
        revealNarration: top
          ? `${list(winners.map(n => n.title))}! Com ${points(top)}${winners.length > 1 ? " cada" : ""}.`
          : undefined,
      });
    }
  });

  if (contested.length) {
    slides.push({
      id: "video-encerramento",
      kind: "video",
      videoUrl: "/wrapped/encerramento.mp4",
      narration: "",
    });
  }

  slides.push({
    id: "encerramento",
    kind: "outro",
    categories: contested.length,
    narration: "Esse foi o Água Awards. Obrigado por votar, e até a próxima temporada!",
  });
  return slides;
}

/** Which recorded track plays in each part of the ceremony. */
export type Soundtrack = { intro: string; categories: string[]; winners: string[]; outro: string };

/**
 * Tracks in public/wrapped/trilha replace the synthesized score: abertura.mp3, categoria-N.mp3
 * (rotated across categories), vencedor-N.mp3 (rotated across reveals) and encerramento.mp3.
 */
export function wrappedSoundtrack(): Soundtrack | undefined {
  const dir = join(process.cwd(), "public/wrapped/trilha");
  const url = (name: string) => (existsSync(join(dir, `${name}.mp3`)) ? `/wrapped/trilha/${name}.mp3` : undefined);
  const numbered = (prefix: string) => {
    const found: string[] = [];
    for (let n = 1; ; n++) {
      const next = url(`${prefix}-${n}`);
      if (!next) return found;
      found.push(next);
    }
  };
  const intro = url("abertura");
  const outro = url("encerramento");
  const categories = numbered("categoria");
  const winners = numbered("vencedor");
  if (!intro || !outro || !categories.length || !winners.length) return undefined;
  return { intro, categories, winners, outro };
}

/** Default narrator: "Sarah", a confident TV-host voice from the ElevenLabs library. */
export const narrationVoice = () => process.env.ELEVENLABS_VOICE_ID || "EXAVITQu4vr4xnSDxMaL";
export const narrationModel = () => process.env.ELEVENLABS_MODEL || "eleven_v4";

/** Takes generated per line; the deepest-sounding one is kept. */
export const NARRATION_TAKES = 3;

/** Stays close to the cloned voice; tuned by ear in the ElevenLabs studio. */
export function narrationSettings() {
  switch (narrationModel()) {
    // v4 takes only stability and similarity; tags like [long pause] work as in v3.
    case "eleven_v4": return { stability: 0.5, similarity_boost: 0.94 };
    // v3 takes only stability 0, 0.5 or 1.
    case "eleven_v3": return { stability: 1 };
    default: return { stability: 0.6, similarity_boost: 0.9, style: 0.1, use_speaker_boost: true };
  }
}

/** Narration is addressed by everything that shapes the audio, so stale audio never plays. */
export function narrationHash(text: string) {
  const key = [narrationVoice(), narrationModel(), JSON.stringify(narrationSettings()), `deepest of ${NARRATION_TAKES}`, text].join("\n");
  return createHash("sha256").update(key).digest("hex").slice(0, 24);
}

/**
 * Points each slide at its narrator clip in /api/wrapped/narration. With `stored`, only clips
 * the admin already synced get audio; the rest play with captions. The demo, without
 * `stored`, synthesizes on first play.
 */
export function withNarration(slides: WrappedSlide[], demo = false, stored?: ReadonlySet<string>): WrappedSlide[] {
  if (!process.env.ELEVENLABS_API_KEY) return slides;
  const url = (text: string) => {
    const hash = narrationHash(text);
    return !stored || stored.has(hash) ? `/api/wrapped/narration/${hash}${demo ? "?demo=1" : ""}` : undefined;
  };
  return slides.map((slide) => ({
    ...slide,
    audioUrl: slide.kind === "video" ? undefined : url(slide.narration),
    ...(slide.kind === "winner" && slide.revealNarration ? { revealAudioUrl: url(slide.revealNarration) } : {}),
  }));
}

/** Every text this slide speaks. */
export function spokenTexts(slide: WrappedSlide) {
  if (slide.kind === "video") return [];
  return slide.kind === "winner" && slide.revealNarration ? [slide.narration, slide.revealNarration] : [slide.narration];
}

/** Every clip the ceremony can play, once each; nominee lists also need word timing. */
export function narrationClips(slides: WrappedSlide[]) {
  const timed = new Map<string, boolean>();
  for (const slide of slides) {
    for (const text of spokenTexts(slide)) timed.set(text, timed.get(text) || slide.kind === "nominees");
  }
  return [...timed].map(([text, timed]) => ({ text, timed }));
}

/** Clips the demo generates ahead of playback. */
export function spokenClips(slides: WrappedSlide[]) {
  // The opening MP4 has its own audio. Only request the scripted fallback on video failure.
  return narrationClips(slides.filter(slide => slide.kind !== "intro"));
}
