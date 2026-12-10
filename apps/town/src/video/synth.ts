import type { Hiss, Tone, Voice } from "@sequoia-leaf/kit/voice.ts";

/** The sound track's samples a second: AAC at 48 kHz, whose packets of 1,024 samples are 21.3 ms. */
export const RATE = 48_000;
const QUIET = 0.0001;

const envelope = (t: number, dur: number, vol: number, attack: number): number =>
  t < attack
    ? QUIET * (vol / QUIET) ** (t / attack)
    : vol * (QUIET / vol) ** Math.min(1, (t - attack) / (dur - attack));
const freqAt = (freq: number, t: number, dur: number, slide: number | undefined): number =>
  slide === undefined ? freq : freq * slide ** Math.min(1, t / dur);
const wave = (type: OscillatorType, phase: number): number => {
  const p = phase - Math.floor(phase);
  if (type === "sine") return Math.sin(2 * Math.PI * p);
  if (type === "square") return p < 0.5 ? 1 : -1;
  if (type === "sawtooth") return 2 * p - 1;
  return 1 - 4 * Math.abs(p - 0.5);
};

/**
 * The page's sounds written into samples instead of played: each tone and noise shaped as Web Audio shapes it in
 * `kit/sound.ts` (a short exponential rise to its volume, an exponential fall to nothing at its end, a frequency
 * sliding exponentially), at `RATE`, and as loud as the page plays them at full volume.
 */
export function makeSynth(seconds: number): Voice & { readonly samples: Float32Array; at(t: number): void } {
  const samples = new Float32Array(Math.ceil(seconds * RATE));
  let now = 0;
  // The noise is the same every time, so a clip made twice is the same clip.
  let seed = 0x2545f491;
  const hiss = (): number => {
    seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  const span = (at: number | undefined, dur: number): { from: number; n: number } => ({
    from: Math.round((now + (at ?? 0)) * RATE),
    n: Math.round(dur * RATE),
  });
  return {
    samples,
    at(t) {
      now = t;
    },
    tone: (freq: number, dur: number, o: Tone = {}) => {
      const { from, n } = span(o.at, dur);
      const vol = o.vol ?? 0.2;
      const attack = o.attack ?? 0.008;
      let phase = 0;
      for (let k = 0; k < n && from + k < samples.length; k++) {
        const t = k / RATE;
        phase += freqAt(freq, t, dur, o.slide) / RATE;
        if (from + k >= 0)
          samples[from + k] =
            (samples[from + k] ?? 0) + wave(o.type ?? "triangle", phase) * envelope(t, dur, vol, attack);
      }
    },
    noise: (dur: number, freq: number, o: Hiss = {}) => {
      const { from, n } = span(o.at, dur);
      const vol = o.vol ?? 0.2;
      const q = o.q ?? 1.2;
      let x1 = 0;
      let x2 = 0;
      let y1 = 0;
      let y2 = 0;
      for (let k = 0; k < n && from + k < samples.length; k++) {
        const t = k / RATE;
        // A band-pass biquad, as Web Audio's BiquadFilterNode makes one, retuned each sample as its frequency slides.
        const w = (2 * Math.PI * Math.min(RATE * 0.45, freqAt(freq, t, dur, o.slide))) / RATE;
        const alpha = Math.sin(w) / (2 * q);
        const x = hiss();
        const y = (alpha * x - alpha * x2 + 2 * Math.cos(w) * y1 - (1 - alpha) * y2) / (1 + alpha);
        x2 = x1;
        x1 = x;
        y2 = y1;
        y1 = y;
        if (from + k >= 0) samples[from + k] = (samples[from + k] ?? 0) + y * envelope(t, dur, vol, 0.01);
      }
    },
  };
}

/** Samples as 16-bit little-endian PCM, at the page's full volume (`kit/sound.ts`'s master gain of 0.5). */
export function pcm16(samples: Float32Array): Uint8Array {
  const out = new Uint8Array(samples.length * 2);
  const v = new DataView(out.buffer);
  for (const [i, s] of samples.entries())
    v.setInt16(i * 2, Math.max(-32_767, Math.min(32_767, Math.round(s * 0.5 * 32_767))), true);
  return out;
}
