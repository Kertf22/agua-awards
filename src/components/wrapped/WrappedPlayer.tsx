"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { Soundtrack, WrappedNominee, WrappedSlide } from "@/lib/wrapped";
import { startMusic, type Music } from "./music";
import { LiveReactions } from "./LiveReactions";
import styles from "./wrapped.module.css";

/** Photo/video nominees each get the stage; the last one holds this long before the full list. */
const SPOT_LAST_MS = 2600;
/** How long the full list stays up before the winner slide. */
const GRID_HOLD_MS = 3500;

/** Drumroll between "vai para..." and the winner's name. */
const ROLL_MS = 2800;

/** Delivery tags like "[excited]" shape the voice but never appear in captions. */
const caption = (text: string) => text.replace(/\[[^\]]*\]\s*/g, "");

/** Breathing room after the narrator finishes, so slides don't cut off abruptly. */
const TAIL_MS: Record<WrappedSlide["kind"], number> = { intro: 900, video: 0, category: 2200, nominees: 1200, winner: 3000, outro: 2500 };

/** Fallback timing while a slide has no narration audio. */
function duration(slide: WrappedSlide) {
  switch (slide.kind) {
    case "video": return 0;
    case "intro": return 14000;
    case "category": return 4500;
    case "nominees": return Math.min(4000 + slide.nominees.length * 1100, 15000);
    case "winner": return 8500;
    case "outro": return 7000;
  }
}

const THEMES: Record<WrappedSlide["kind"], string> = {
  intro: styles.themeMelon,
  video: styles.themeMelon,
  category: styles.themeRind,
  nominees: styles.themeCream,
  winner: styles.themeGold,
  outro: styles.themeMelon,
};

export function WrappedPlayer({ slides, soundtrack }: { slides: WrappedSlide[]; soundtrack?: Soundtrack }) {
  const [started, setStarted] = useState(false);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [captions, setCaptions] = useState(false);
  const [audioMs, setAudioMs] = useState<number>();
  const [revealAudioMs, setRevealAudioMs] = useState<number>();
  const [revealed, setRevealed] = useState(false);
  /** Seconds at which the narrator names each nominee (null: not found in the timing data). */
  const [cues, setCues] = useState<(number | null)[]>();
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [muted, setMuted] = useState(false);
  const lobbyRef = useRef<HTMLAudioElement>(null);
  const [lobbyPlaying, setLobbyPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const videoProgress = useRef<HTMLSpanElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const revealAudioRef = useRef<HTMLAudioElement>(null);
  const musicRef = useRef<Music>(null);
  const slide = slides[index];
  const finished = index === slides.length - 1;
  const videoUrl = slide.kind === "video" || (slide.kind === "intro" && !failed.has(slide.videoUrl))
    ? slide.videoUrl : undefined;
  const voiced = !videoUrl && Boolean(slide.audioUrl) && !failed.has(slide.id);
  const revealId = `${slide.id}-revelacao`;
  const reveal = slide.kind === "winner" && slide.winners.length > 0 ? slide : null;
  const revealVoiced = voiced && Boolean(reveal?.revealAudioUrl) && !failed.has(revealId);
  const cued = voiced && slide.kind === "nominees";
  // A voiced slide holds still until its audio is ready, so animations line up with the voice.
  const waiting = started && (
    (voiced && audioMs === undefined) || (revealVoiced && revealAudioMs === undefined) || (cued && cues === undefined)
  );
  const tileDelays = slide.kind === "nominees"
    ? slide.nominees.map((n, i) => {
        if (!cued) return 700 + i * 1100;
        const cue = cues?.[i];
        if (cue != null) return cue * 1000;
        // Without timing data, estimate from where the name sits in the script.
        return (slide.narration.indexOf(n.title) / slide.narration.length) * (audioMs ?? 0);
      })
    : [];

  // Winner timeline: "vai para..." → drumroll → reveal and the winner's name → applause.
  const suspenseMs = voiced ? (audioMs ?? 0) + 250 : 1500;
  const revealMs = reveal ? suspenseMs + ROLL_MS : 1800;
  // Photo/video nominees are shown one at a time, then together before the winner.
  const gridAt = slide.kind === "nominees" && slide.nominees.some((n) => n.imageUrl)
    ? Math.max(...tileDelays) + SPOT_LAST_MS
    : undefined;
  const baseMs = videoUrl || waiting
    ? undefined
    : reveal
      ? revealMs + (revealVoiced ? revealAudioMs ?? 0 : 0) + TAIL_MS.winner
      : voiced ? (audioMs ?? 0) + TAIL_MS[slide.kind] : duration(slide);
  const ms = baseMs !== undefined && gridAt !== undefined ? Math.max(baseMs, gridAt + GRID_HOLD_MS) : baseMs;

  // Each category has its own track from its title card to the reveal, where a fanfare takes over.
  const round = Math.max(slides.slice(0, index + 1).filter((s) => s.kind === "category").length - 1, 0);
  const fanfare = Boolean(reveal && revealed);
  const track = videoUrl || !soundtrack ? undefined
    : slide.kind === "intro" ? soundtrack.intro
    : slide.kind === "outro" ? soundtrack.outro
    : fanfare ? soundtrack.winners[round % soundtrack.winners.length]
    : soundtrack.categories[round % soundtrack.categories.length];

  const fail = useCallback((id: string) => setFailed((f) => new Set(f).add(id)), []);

  const show = useCallback((target: number) => {
    const next = Math.min(Math.max(target, 0), slides.length - 1);
    if (next === index) return;
    setIndex(next);
    setAudioMs(undefined);
    setRevealAudioMs(undefined);
    setRevealed(false);
    setCues(undefined);
    setPaused(false);
  }, [index, slides.length]);
  const go = useCallback((step: number) => show(index + step), [show, index]);

  useEffect(() => () => musicRef.current?.stop(), []);
  useEffect(() => musicRef.current?.setMuted(muted), [muted]);
  // The fanfare lands on the drumroll's final hit; other changes crossfade.
  useEffect(() => {
    if (started && track) musicRef.current?.cue(track, { fade: fanfare ? 0.05 : 1.5 });
  }, [started, track, fanfare]);
  // Select the next track before resuming so the previous fanfare stays silent.
  useEffect(() => musicRef.current?.setPaused(paused || Boolean(videoUrl)), [paused, videoUrl]);
  useEffect(() => {
    const music = musicRef.current;
    if (!music || waiting) return;
    music.duck(voiced);
  }, [slide, voiced, waiting]);

  useEffect(() => {
    if (!cued || !slide.audioUrl) return;
    const url = new URL(slide.audioUrl, window.location.href);
    url.searchParams.set("cues", "1");
    let current = true;
    fetch(url)
      .then((response) => (response.ok ? response.json() : { cues: [] }))
      .then((body: { cues: (number | null)[] }) => current && setCues(body.cues))
      .catch(() => current && setCues([]));
    return () => { current = false; };
  }, [cued, slide.audioUrl]);

  // A clip that takes too long (or never loads) falls back to captions and timed slides.
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => { fail(slide.id); fail(revealId); }, 30000);
    return () => clearTimeout(timer);
  }, [waiting, slide.id, revealId, fail]);

  const onVideoError = useCallback(() => {
    if (slide.kind === "intro") fail(slide.videoUrl);
    else go(1);
  }, [slide, fail, go]);

  useEffect(() => {
    const video = videoRef.current;
    if (!started || !video) return;
    if (paused) {
      video.pause();
      return;
    }
    let active = true;
    video.play().catch((error) => {
      if (!active) return;
      if (error.name === "NotAllowedError") setPaused(true);
      else onVideoError();
    });
    return () => { active = false; };
  }, [started, videoUrl, paused, onVideoError]);

  useEffect(() => {
    const audio = lobbyRef.current;
    if (!audio || started) return;
    audio.volume = 0.35;
    // Browsers may require a user gesture. The music button stays available.
    void audio.play().catch(() => {});
    return () => audio.pause();
  }, [started, soundtrack?.intro]);

  function start() {
    lobbyRef.current?.pause();
    musicRef.current = startMusic(Boolean(soundtrack));
    if (videoUrl) musicRef.current.setPaused(true);
    setStarted(true);
  }

  useEffect(() => {
    if (!started) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowRight") go(1);
      else if (event.key === "ArrowLeft") go(-1);
      else if (event.key === " ") { event.preventDefault(); setPaused((p) => !p); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [started, go]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (paused) audio.pause();
    else if (!waiting) audio.play().catch(() => {});
  }, [paused, index, started, waiting]);

  useEffect(() => {
    const audio = revealAudioRef.current;
    if (!audio || !revealed) return;
    if (paused) audio.pause();
    else audio.play().catch(() => {});
  }, [paused, revealed]);

  // Keep the preloaded element mounted across the start screen and the first slide.
  const videoElement = videoUrl && (
    <video
      ref={videoRef}
      className={styles.presentationVideo}
      hidden={!started}
      key={videoUrl}
      src={videoUrl}
      preload="auto"
      playsInline
      muted={muted}
      onError={onVideoError}
      onEnded={() => go(1)}
      onTimeUpdate={({ currentTarget: video }) => {
        if (videoProgress.current && video.duration) {
          videoProgress.current.style.width = `${100 * video.currentTime / video.duration}%`;
        }
      }}
    />
  );

  if (!started) {
    return (
      <div className={`${styles.stage} ${styles.themeMelon}`}>
        <LiveReactions started={started} />
        {videoElement}
        {soundtrack && (
          <>
            <audio
              ref={lobbyRef}
              src={soundtrack.intro}
              loop
              onPlaying={() => setLobbyPlaying(true)}
              onPause={() => setLobbyPlaying(false)}
            />
            <button type="button" className={styles.lobbyMusic} onClick={() => {
              const audio = lobbyRef.current;
              if (!audio) return;
              if (audio.paused) void audio.play().catch(() => {});
              else audio.pause();
            }}>
              {lobbyPlaying ? "♪ Pausar música" : "♪ Tocar música"}
            </button>
          </>
        )}
        <div className={styles.rays} aria-hidden />
        <div className={styles.center}>
          <Logo />
          <button type="button" onClick={start} className={`${styles.play} ${styles.rise}`} style={{ "--i": 4 } as CSSProperties}>
            <span aria-hidden>▶</span> Começar
          </button>
          <a href="/admin" className={`${styles.ghost} ${styles.rise}`} style={{ "--i": 5 } as CSSProperties}>Voltar à administração</a>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`${styles.stage} ${THEMES[slide.kind]}`}
      data-paused={paused || waiting || undefined}
      style={{ "--reveal": `${revealMs}ms` } as CSSProperties}
    >
      <LiveReactions started={started} />
      {videoElement}
      <div className={styles.progress} aria-hidden>
        {slides.map((s, i) => (
          <span key={s.id} className={styles.track}>
            <span
              ref={videoUrl && i === index ? videoProgress : undefined}
              key={i === index ? `${s.id}-${ms}` : s.id}
              className={i < index ? styles.done : i === index && ms ? styles.running : undefined}
              style={i === index && ms ? { animationDuration: `${ms}ms` } : undefined}
              onAnimationEnd={i === index && !videoUrl && !finished ? () => go(1) : undefined}
            />
          </span>
        ))}
      </div>

      <div className={styles.toolbar}>
        <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Continuar" : "Pausar"}>{paused ? "▶" : "❚❚"}</button>
        <button type="button" onClick={() => setMuted((m) => !m)} aria-pressed={!muted} aria-label={videoUrl ? (muted ? "Ativar som do vídeo" : "Silenciar vídeo") : (muted ? "Ativar música" : "Silenciar música")}>{muted ? "🔇" : "♪"}</button>
        <button type="button" onClick={() => setCaptions((c) => !c)} aria-pressed={captions} aria-label="Legendas">CC</button>
        <a href="/admin" aria-label="Fechar">✕</a>
      </div>

      {voiced && (
        <audio
          key={`audio-${slide.id}`}
          ref={audioRef}
          src={slide.audioUrl}
          preload="auto"
          onCanPlayThrough={(e) => {
            const ms = e.currentTarget.duration * 1000;
            setAudioMs((current) => current ?? ms);
          }}
          onError={() => fail(slide.id)}
        />
      )}
      {revealVoiced && (
        <audio
          key={`audio-${revealId}`}
          ref={revealAudioRef}
          src={reveal?.revealAudioUrl}
          preload="auto"
          onCanPlayThrough={(e) => {
            const ms = e.currentTarget.duration * 1000;
            setRevealAudioMs((current) => current ?? ms);
          }}
          onError={() => fail(revealId)}
        />
      )}
      {reveal && !waiting && (
        <>
          {/* Paused together with the slide, so the roll and reveal keep their place. */}
          <span
            key={`roll-${slide.id}`}
            className={styles.timer}
            style={{ animationDuration: `${suspenseMs}ms` }}
            onAnimationEnd={() => musicRef.current?.drumroll(ROLL_MS / 1000)}
          />
          <span
            key={`reveal-${slide.id}`}
            className={styles.timer}
            style={{ animationDuration: `${revealMs}ms` }}
            onAnimationEnd={() => setRevealed(true)}
          />
        </>
      )}

      <button type="button" className={styles.prev} onClick={() => go(-1)} aria-label="Slide anterior" />
      <button type="button" className={styles.next} onClick={() => go(1)} aria-label="Próximo slide" />

      {!videoUrl && <div key={slide.id} className={styles.slide} aria-live="polite">
        <SlideView slide={slide} tileDelays={tileDelays} gridAt={gridAt} onRestart={() => show(0)} />
      </div>}

      {captions && slide.narration && (
        <p key={`cc-${slide.id}-${revealed}`} className={styles.caption}>
          {caption(revealed && reveal?.revealNarration ? reveal.revealNarration : slide.narration)}
        </p>
      )}
    </div>
  );
}

function d(i: number) {
  return { "--i": i } as CSSProperties;
}

/** Grid for tied winners: columns grow with the tie so every winner fits on one screen. */
function tieGrid(count: number): CSSProperties | undefined {
  if (count < 2) return undefined;
  const cols = count === 3 ? 3 : count <= 4 ? 2 : count <= 6 ? 3 : 4;
  const colsNarrow = count <= 6 ? 2 : 3;
  return {
    "--cols": cols,
    "--rows": Math.ceil(count / cols),
    "--cols-narrow": colsNarrow,
    "--rows-narrow": Math.ceil(count / colsNarrow),
  } as CSSProperties;
}

function SlideView({ slide, tileDelays, gridAt, onRestart }: {
  slide: WrappedSlide;
  tileDelays: number[];
  gridAt?: number;
  onRestart: () => void;
}) {
  switch (slide.kind) {
    case "video": return null;
    case "intro":
      return (
        <div className={styles.center}>
          <Logo tag="Cerimônia de premiação" />
        </div>
      );
    case "category":
      return (
        <div className={styles.center}>
          <span className={styles.emoji} aria-hidden>{slide.emoji}</span>
          <h2 className={`${styles.mega} ${styles.slam}`} style={d(1)}>{slide.name}</h2>
        </div>
      );
    case "nominees": {
      const shown = slide.nominees.slice(0, 8);
      const hidden = slide.nominees.length - shown.length;
      if (gridAt !== undefined) {
        return (
          <>
            {slide.nominees.map((n, i) => {
              const from = tileDelays[i];
              const until = tileDelays[i + 1] ?? gridAt;
              return (
                <div
                  key={n.id}
                  className={styles.spotlight}
                  style={{ animationDelay: `${from}ms`, animationDuration: `${Math.max(until - from, 400)}ms` }}
                >
                  <p className={styles.kicker}>{slide.name}</p>
                  {n.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={n.imageUrl} alt="" className={styles.spotImage} />
                  )}
                  <h2 className={styles.spotName}>{n.title}</h2>
                </div>
              );
            })}
            <div className={`${styles.column} ${styles.gridReveal}`} style={{ animationDelay: `${gridAt}ms` }}>
              <p className={styles.kicker}>Os indicados em</p>
              <h2 className={styles.title}>{slide.name}</h2>
              <ul className={styles.nominees}>
                {shown.map((n, i) => <NomineeTile key={n.id} nominee={n} delayMs={gridAt + i * 90} />)}
              </ul>
              {hidden > 0 && <p className={styles.lead}>e mais {hidden}</p>}
            </div>
          </>
        );
      }
      return (
        <div className={styles.column}>
          <p className={`${styles.kicker} ${styles.rise}`}>Os indicados em</p>
          <h2 className={`${styles.title} ${styles.rise}`} style={d(1)}>{slide.name}</h2>
          <ul className={styles.nominees}>
            {shown.map((n, i) => <NomineeTile key={n.id} nominee={n} delayMs={tileDelays[i]} />)}
          </ul>
          {hidden > 0 && <p className={`${styles.lead} ${styles.rise}`} style={{ animationDelay: `${tileDelays[shown.length]}ms` }}>e mais {hidden}</p>}
        </div>
      );
    }
    case "winner": {
      const [first] = slide.winners;
      return (
        <div className={styles.center}>
          {first && <Confetti />}
          <p className={`${styles.kicker} ${styles.suspense}`}>E o Água Award de {slide.name} vai para…</p>
          {first ? (
            <div className={styles.reveal}>
              <span className={styles.rays} aria-hidden />
              <p className={styles.kicker}>{slide.winners.length > 1 ? "Empate! Vencedores" : `${slide.emoji} Vencedor`}</p>
              <div className={`${styles.winners} ${slide.winners.length > 1 ? styles.tie : ""}`} style={tieGrid(slide.winners.length)}>
                {slide.winners.map((w) => (
                  <div key={w.id} className={styles.winner}>
                    {w.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={w.imageUrl} alt="" className={styles.winnerImage} />
                    )}
                    <h2 className={styles.title}>{w.title}</h2>
                    {w.saidBy && <p className={styles.lead}>— {w.saidBy}</p>}
                  </div>
                ))}
              </div>
              <p className={styles.points}>{first.votes} {first.votes === 1 ? "ponto" : "pontos"}</p>
              {slide.runnersUp.length > 0 && (
                <p className={styles.runners}>
                  {slide.runnersUp.map((r, i) => <span key={r.id}>{slide.winners.length + i + 1}º {r.title} · {r.votes}</span>)}
                </p>
              )}
            </div>
          ) : (
            <div className={styles.reveal}>
              <h2 className={styles.title}>Ninguém pontuou 🫗</h2>
              <p className={styles.lead}>Fica para a próxima.</p>
            </div>
          )}
        </div>
      );
    }
    case "outro":
      return (
        <div className={styles.center}>
          <h2 className={`${styles.mega} ${styles.slam}`}>Obrigado<br />por votar</h2>
          <p className={`${styles.lead} ${styles.rise}`} style={d(2)}>Até a próxima temporada.</p>
          <div className={`${styles.actions} ${styles.rise}`} style={d(3)}>
            <button type="button" onClick={onRestart} className={styles.play}>↺ Assistir de novo</button>
            <a href="/ranking" className={styles.ghost}>Ver ranking completo</a>
          </div>
        </div>
      );
  }
}

/** The Água Awards lockup: the Safadão bottle beside the wordmark. */
function Logo({ tag }: { tag?: string }) {
  return (
    <div className={styles.logo}>
      <div className={styles.bottleWrap} aria-hidden>
        <span className={styles.halo} />
        {/* eslint-disable-next-line @next/next/no-img-element -- decorative cutout, fixed size */}
        <img src="/brand/safadao-melancia.png" alt="" width={140} height={468} className={styles.bottle} />
      </div>
      <h1 className={styles.wordmark}>
        <span className={styles.wordTop}>Água</span>
        <span className={styles.wordBottom}>Awards</span>
        {tag && <span className={styles.wordTag}>{tag}</span>}
      </h1>
    </div>
  );
}

/** Appears when the narrator says this nominee's name. */
function NomineeTile({ nominee, delayMs }: { nominee: WrappedNominee; delayMs: number }) {
  return (
    <li className={`${styles.tile} ${styles.pop}`} style={{ animationDelay: `${delayMs}ms` }}>
      {nominee.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={nominee.imageUrl} alt="" />
      )}
      <span>{nominee.title}</span>
    </li>
  );
}

const PIECES = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: 0.1 + ((i * 13) % 20) / 10,
  spin: (i * 47) % 360,
  color: ["#ff5a4f", "#3fa36b", "#fff3d6", "#1c1c1c"][i % 4],
}));

function Confetti() {
  return (
    <div className={styles.confetti} aria-hidden>
      {PIECES.map((p, i) => (
        <span key={i} style={{ left: `${p.left}%`, animationDelay: `calc(var(--reveal) + ${p.delay}s)`, rotate: `${p.spin}deg`, background: p.color }} />
      ))}
    </div>
  );
}
