/**
 * What a sound is, apart from what plays it: a tone or a band of noise with its shape, and the notes of the game's
 * scale. The page plays them with Web Audio (`sound.ts`); the Discord videos write them into the video's sound track
 * (`apps/town/src/video/synth.ts`).
 */
export interface Tone {
  type?: OscillatorType;
  vol?: number;
  slide?: number;
  at?: number;
  attack?: number;
}

export interface Hiss {
  vol?: number;
  at?: number;
  slide?: number;
  q?: number;
}

/** Something that sounds tones and noise, `at` seconds after now. */
export interface Voice {
  readonly tone: (freq: number, dur: number, o?: Tone) => void;
  readonly noise: (dur: number, freq: number, o?: Hiss) => void;
}

export const note = (semi: number): number => 440 * 2 ** (semi / 12);
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
export const penta = (i: number): number => note(PENTA[((i % PENTA.length) + PENTA.length) % PENTA.length] ?? 0);
