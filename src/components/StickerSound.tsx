"use client";

import { useRef, useState } from "react";

export function useStickerSound(src: string, title: string) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!/^\/api\/(dev|whatsapp)-media\//.test(src) || !src.endsWith("?sound=1")) {
    return { audio: null, toggle: null };
  }

  function togglePlayback() {
    const player = ref.current;
    if (!player) return;
    if (!player.paused) {
      player.pause();
      return;
    }
    document.querySelectorAll<HTMLAudioElement>("audio[data-sticker]").forEach(other => {
      if (other !== player) other.pause();
    });
    if (failed) player.load();
    setFailed(false);
    player.play().catch(error => {
      if (error.name !== "AbortError") setFailed(true);
    });
  }

  const label = failed ? "Tentar reproduzir novamente" : playing ? "Pausar som" : "Reproduzir som";
  const audio = (
    <audio
      data-sticker
      ref={ref}
      src={`${src}&audio=1`}
      preload="none"
      onPlay={() => setPlaying(true)}
      onPause={() => setPlaying(false)}
      onEnded={() => setPlaying(false)}
      onError={() => { setPlaying(false); setFailed(true); }}
    />
  );
  const toggle = (
    <button
      type="button"
      aria-label={`${label} de ${title}`}
      title={label}
      onClick={togglePlayback}
      className={`grid size-11 shrink-0 cursor-pointer place-items-center rounded-full shadow-sm ring-1 ring-white/30 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-water-dark ${playing ? "bg-aqua text-abyss" : "bg-abyss/90 text-white hover:bg-abyss"}`}
    >
      <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M11 4 5.5 9H2v6h3.5l5.5 5z" />
        {failed ? <path d="M18 8v5m0 3v.1" /> : playing
          ? <path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" />
          : <path d="m16 9 6 6m0-6-6 6" />}
      </svg>
    </button>
  );
  return { audio, toggle };
}

export function StickerSound({ src, title }: { src: string; title: string }) {
  const { audio, toggle } = useStickerSound(src, title);
  return <>{audio}{toggle}</>;
}
