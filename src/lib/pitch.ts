/** Median voice pitch in Hz of 16-bit mono PCM, or Infinity when nothing is voiced. */
export function medianPitch(pcm: Buffer, sampleRate: number) {
  // Halve the rate first: speech pitch sits far below 6 kHz and this halves the work.
  const rate = sampleRate / 2;
  const samples = new Float32Array(Math.floor(pcm.length / 4));
  for (let i = 0; i < samples.length; i++) samples[i] = (pcm.readInt16LE(i * 4) + pcm.readInt16LE(i * 4 + 2)) / 65536;

  const frame = Math.round(rate * 0.04);
  const hop = Math.round(rate * 0.01);
  const minLag = Math.floor(rate / 400);
  const maxLag = Math.ceil(rate / 70);
  const window = Float32Array.from({ length: frame }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frame - 1)));
  const w = new Float32Array(frame);
  const pitches: number[] = [];

  for (let start = 0; start + frame <= samples.length; start += hop) {
    let energy = 0;
    for (let i = 0; i < frame; i++) {
      w[i] = samples[start + i] * window[i];
      energy += w[i] * w[i];
    }
    // Skip silence and breaths.
    if (Math.sqrt(energy / frame) < 0.02) continue;
    let bestLag = 0;
    let best = -Infinity;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let sum = 0;
      for (let i = 0; i + lag < frame; i++) sum += w[i] * w[i + lag];
      if (sum > best) {
        best = sum;
        bestLag = lag;
      }
    }
    // Only clearly periodic frames are voiced speech.
    if (best / energy > 0.45) pitches.push(rate / bestLag);
  }

  if (!pitches.length) return Infinity;
  pitches.sort((a, b) => a - b);
  return pitches[Math.floor(pitches.length / 2)];
}

/** Wraps 16-bit mono PCM in a WAV header so browsers can play it. */
export function wav(pcm: Buffer, sampleRate: number) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
