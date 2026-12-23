/**
 * The ceremony's music: recorded tracks from public/wrapped/trilha when present, otherwise an
 * original score synthesized with Web Audio. That score is a heroic I – ♭VI – ♭VII – I
 * progression (C – A♭ – B♭ – C) at 72 BPM, with a brass fanfare, string pads, timpani, cymbal
 * swells and a concert-hall reverb. The drumroll before each winner is always synthesized.
 */
const BPM = 72;
const BEAT = 60 / BPM;
const LOOP_BEATS = 32;
const VOLUME = 0.5;

const CHORDS: { at: number; notes: number[] }[] = [
  { at: 0, notes: [48, 55, 60, 64, 67] }, // C
  { at: 8, notes: [44, 51, 56, 60, 63] }, // A♭
  { at: 16, notes: [46, 53, 58, 62, 65] }, // B♭
  { at: 24, notes: [48, 55, 60, 64, 67] }, // C
];

/** Fanfare: [beat, length in beats, MIDI note]. */
const FANFARE: [number, number, number][] = [
  [0, 1.5, 67], [1.5, 0.5, 67], [2, 2, 72], [4, 1, 76], [5, 1, 74], [6, 2, 72],
  [8, 1.5, 68], [9.5, 0.5, 72], [10, 2, 75], [12, 3, 80], [15, 1, 77],
  [16, 1.5, 70], [17.5, 0.5, 74], [18, 2, 77], [20, 2, 74], [22, 2, 77],
  [24, 1, 79], [25, 1, 76], [26, 1, 79], [27, 5, 84],
];

const freq = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export type Music = {
  setPaused(paused: boolean): void;
  setMuted(muted: boolean): void;
  /** Lower the music while narration speaks. */
  duck(on: boolean): void;
  /** Snare drumroll that ends in a cymbal crash and a full-orchestra hit. */
  drumroll(seconds: number): void;
  /** Crossfades to the track at `url`, from its start; a no-op while it already plays. */
  cue(url: string, options?: { fade?: number }): void;
  stop(): void;
};

/** Mastered tracks are loud: this keeps them under the narration. */
const TRACK_VOLUME = 0.7;

/**
 * With `tracks`, recorded songs cued per part replace the synthesized score; the drumroll
 * stays synthesized on top of them.
 */
export function startMusic(tracks = false): Music {
  const ctx = new AudioContext();

  // score → roll (dips under the drumroll) → duck (narration) → master → hall
  const score = ctx.createGain();
  const roll = ctx.createGain();
  const duckGain = ctx.createGain();
  const master = ctx.createGain();
  const compressor = ctx.createDynamicsCompressor();
  const reverb = ctx.createConvolver();
  const wet = ctx.createGain();
  master.gain.value = VOLUME;
  // Recorded tracks carry their own room; the hall is for the synthesized score.
  wet.gain.value = tracks ? 0 : 0.45;
  score.connect(roll).connect(duckGain).connect(master);
  master.connect(compressor).connect(ctx.destination);
  master.connect(reverb).connect(wet).connect(compressor);
  reverb.buffer = hallImpulse(ctx, 3.8);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  function brass(midi: number, at: number, dur: number, vol: number, out: AudioNode = score) {
    const f = freq(midi);
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    filter.type = "lowpass";
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(250, at);
    filter.frequency.linearRampToValueAtTime(Math.min(f * 6, 6000), at + 0.1);
    filter.frequency.linearRampToValueAtTime(Math.min(f * 3, 4000), at + dur);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(vol, at + 0.06);
    gain.gain.setValueAtTime(vol * 0.85, at + dur);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur + 0.35);
    filter.connect(gain).connect(out);
    for (const detune of [-9, 0, 9]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = f;
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(at);
      osc.stop(at + dur + 0.4);
    }
  }

  function strings(midi: number, at: number, dur: number, vol: number) {
    const f = freq(midi);
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    filter.type = "lowpass";
    filter.frequency.value = 1900;
    lfo.frequency.value = 5.2;
    depth.gain.value = f * 0.005;
    lfo.connect(depth);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(vol, at + 0.7);
    gain.gain.setValueAtTime(vol, at + dur);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur + 0.9);
    filter.connect(gain).connect(score);
    for (const detune of [-12, 12]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = f;
      osc.detune.value = detune;
      depth.connect(osc.frequency);
      osc.connect(filter);
      osc.start(at);
      osc.stop(at + dur + 1);
    }
    lfo.start(at);
    lfo.stop(at + dur + 1);
  }

  function timpani(midi: number, at: number, vol: number, out: AudioNode = score) {
    const f = freq(midi);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(f * 1.12, at);
    osc.frequency.exponentialRampToValueAtTime(f, at + 0.08);
    gain.gain.setValueAtTime(vol, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.6);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + 1.7);
    mallet(at, vol * 0.5, out);
  }

  function mallet(at: number, vol: number, out: AudioNode) {
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = noise;
    filter.type = "lowpass";
    filter.frequency.value = 400;
    gain.gain.setValueAtTime(vol, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
    src.connect(filter).connect(gain).connect(out);
    src.start(at, Math.random());
    src.stop(at + 0.15);
  }

  /** A crash, or with `swell` a cymbal roll that rises until `at`. */
  function cymbal(at: number, vol: number, swell = 0, out: AudioNode = score) {
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = noise;
    src.loop = true;
    filter.type = "highpass";
    filter.frequency.value = 5500;
    const start = at - swell;
    gain.gain.setValueAtTime(0.0001, start);
    if (swell) gain.gain.exponentialRampToValueAtTime(vol, at);
    else gain.gain.linearRampToValueAtTime(vol, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 2.8);
    src.connect(filter).connect(gain).connect(out);
    src.start(start);
    src.stop(at + 3);
  }

  /** Military-style snare roll: fast strokes in a crescendo. */
  function snareRoll(from: number, to: number, out: AudioNode) {
    const length = to - from;
    for (let t = 0, i = 0; t < length; t += 1 / 24, i++) {
      const at = from + t;
      const vol = (0.06 + 0.5 * (t / length) ** 1.6) * (i % 2 ? 0.8 : 1) * (0.9 + Math.random() * 0.2);
      const src = ctx.createBufferSource();
      const band = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      src.buffer = noise;
      band.type = "bandpass";
      band.frequency.value = 2200;
      band.Q.value = 0.7;
      gain.gain.setValueAtTime(vol, at);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
      src.connect(band).connect(gain).connect(out);
      src.start(at, Math.random());
      src.stop(at + 0.08);
      // Drum-shell body under the snare wires.
      const body = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      body.type = "triangle";
      body.frequency.setValueAtTime(220, at);
      body.frequency.exponentialRampToValueAtTime(160, at + 0.03);
      bodyGain.gain.setValueAtTime(vol * 0.35, at);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
      body.connect(bodyGain).connect(out);
      body.start(at);
      body.stop(at + 0.06);
    }
  }

  function kick(at: number, out: AudioNode) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(120, at);
    osc.frequency.exponentialRampToValueAtTime(40, at + 0.2);
    gain.gain.setValueAtTime(1, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + 0.55);
  }

  function timpaniRoll(midi: number, from: number, to: number, startVol: number, endVol: number, out: AudioNode = score) {
    const length = to - from;
    for (let t = 0, i = 0; t < length; t += 0.06, i++) {
      const vol = startVol + (endVol - startVol) * (t / length);
      timpani(midi + (i % 2 ? 0 : -0.3), from + t, vol, out);
    }
  }

  /** Schedules one 32-beat pass of the score. */
  function playLoop(start: number, pass: number) {
    const b = (beat: number) => start + beat * BEAT;
    CHORDS.forEach(({ at, notes }, i) => {
      const dur = 8 * BEAT;
      notes.forEach((n) => strings(n + 12, b(at), dur, 0.022));
      strings(notes[0] - 12, b(at), dur, 0.03);
      // Sustained horn chord under the melody, louder on the final chord.
      notes.slice(1).forEach((n) => brass(n, b(at), dur * 0.95, i === 3 ? 0.03 : 0.018));
      for (let beat = 0; beat < 8; beat += 2) timpani(notes[0] - 12 + (beat % 4 ? 7 : 0), b(at + beat), 0.45);
      timpaniRoll(notes[0] - 12, b(at + 7), b(at + 8), 0.08, 0.3);
    });
    if (pass % 2 === 0) FANFARE.forEach(([at, len, n]) => brass(n, b(at), len * BEAT, 0.07));
    else FANFARE.forEach(([at, len, n]) => brass(n - 12, b(at), len * BEAT, 0.045));
    cymbal(b(0), 0.12);
    cymbal(b(24), 0.16, 4 * BEAT);
  }

  let timer: ReturnType<typeof setInterval> | undefined;
  if (!tracks) {
    // Grand entrance: cymbal swell and timpani roll into the first chord.
    const first = ctx.currentTime + 2.2;
    cymbal(first, 0.18, 2.1);
    timpaniRoll(36, ctx.currentTime + 0.1, first, 0.05, 0.45);

    let pass = 0;
    let nextLoop = first;
    playLoop(nextLoop, pass++);
    nextLoop += LOOP_BEATS * BEAT;
    timer = setInterval(() => {
      // Schedule each pass a few seconds ahead of time.
      if (nextLoop - ctx.currentTime < 4) {
        playLoop(nextLoop, pass++);
        nextLoop += LOOP_BEATS * BEAT;
      }
    }, 500);
  }

  // Recorded tracks, each with its own fader into the score bus.
  const decks = new Map<string, { audio: HTMLAudioElement; fader: GainNode }>();
  let current: string | undefined;
  let paused = false;
  function deck(url: string) {
    let found = decks.get(url);
    if (!found) {
      const audio = new Audio(url);
      audio.loop = true;
      audio.preload = "auto";
      const fader = ctx.createGain();
      fader.gain.value = 0;
      ctx.createMediaElementSource(audio).connect(fader).connect(score);
      found = { audio, fader };
      decks.set(url, found);
    }
    return found;
  }

  return {
    setPaused(next) {
      paused = next;
      // A suspended context silences recorded tracks without stopping them: pause those too.
      const playing = current ? deck(current).audio : undefined;
      if (next) {
        void ctx.suspend();
        playing?.pause();
      } else {
        void ctx.resume();
        void playing?.play().catch(() => {});
      }
    },
    setMuted(muted) {
      master.gain.setTargetAtTime(muted ? 0 : VOLUME, ctx.currentTime, 0.05);
    },
    duck(on) {
      duckGain.gain.setTargetAtTime(on ? 0.35 : 1, ctx.currentTime, 0.2);
    },
    drumroll(seconds) {
      const now = ctx.currentTime;
      const hit = now + seconds;
      // The music steps back for the roll; recorded tracks hand over to the winner's fanfare
      // at the hit, while the synthesized score returns after its own orchestra hit.
      roll.gain.cancelScheduledValues(now);
      roll.gain.setTargetAtTime(0.08, now, 0.1);
      if (tracks) roll.gain.setTargetAtTime(1, hit, 0.02);
      else roll.gain.setTargetAtTime(1, hit + 2, 0.8);
      // The sting skips the narration duck: the roll plays in the silence before the name.
      const sting = ctx.createGain();
      sting.connect(master);
      snareRoll(now, hit, sting);
      timpaniRoll(36, now, hit, 0.04, 0.35, sting);
      cymbal(hit, 0.3, 0, sting);
      timpani(36, hit, 1, sting);
      kick(hit, sting);
      // A brass chord would clash with a recorded track's key.
      if (!tracks) {
        [60, 64, 67, 72, 76].forEach((n) => brass(n, hit, 2.6, 0.07, sting));
        [36, 48].forEach((n) => brass(n, hit, 2.6, 0.08, sting));
      }
    },
    cue(url, { fade = 1.5 } = {}) {
      if (!tracks || url === current) return;
      const now = ctx.currentTime;
      if (current) {
        const old = deck(current);
        old.fader.gain.cancelScheduledValues(now);
        old.fader.gain.setTargetAtTime(0, now, fade / 4);
        setTimeout(() => { if (old !== decks.get(current ?? "")) old.audio.pause(); }, fade * 1000 + 300);
      }
      current = url;
      const next = deck(url);
      next.audio.currentTime = 0;
      next.fader.gain.cancelScheduledValues(now);
      next.fader.gain.setValueAtTime(0, now);
      next.fader.gain.setTargetAtTime(TRACK_VOLUME, now, fade / 4);
      if (!paused) void next.audio.play().catch(() => {});
    },
    stop() {
      clearInterval(timer);
      decks.forEach(({ audio }) => audio.pause());
      void ctx.close();
    },
  };
}

function hallImpulse(ctx: AudioContext, seconds: number) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  return impulse;
}
