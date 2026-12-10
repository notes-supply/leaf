import { note, penta, type Voice } from "@sequoia-leaf/kit/voice.ts";

import {
  arrivalOrder,
  arriveAt,
  BLACK,
  END_LINE,
  flareAt,
  HOP,
  LETTER,
  lightStart,
  RANK,
  type Show,
  starAt,
  STARS,
  tagAt,
} from "./grovepicture.ts";

/** A sound of the ceremony: when it starts, in seconds of the show, and what it sounds. */
export type Beat = readonly [number, () => void];

/** The ceremony's sounds, sounded by `voice`: the page's Web Audio, or the Discord videos' sound track. */
export function beats(s: Show, voice: Voice): Beat[] {
  const { tone, noise } = voice;
  const out: Beat[] = [];
  const ev = (at: number, fn: () => void): void => void out.push([at, fn]);
  if (s.tell > 0) {
    ev(0, () => {
      noise(0.45, 1400, { vol: 0.07, slide: 0.25 });
      tone(note(-26), 1.8, { type: "sine", vol: 0.13, attack: 0.35 });
      tone(note(-14), 1.4, { type: "sine", vol: 0.04, attack: 0.5, at: 0.2 });
    });
    ev(0.45, () => tone(note(31), 0.25, { type: "sine", vol: 0.05 }));
    ev(0.56, () => tone(note(33), 0.44, { type: "sine", vol: 0.035, slide: 0.42 }));
    ev(1.0, () => {
      tone(note(21), 1.1, { type: "sine", vol: 0.13 });
      tone(note(28), 0.7, { type: "sine", vol: 0.05, at: 0.02 });
      tone(note(-15), 0.45, { type: "sine", vol: 0.16, slide: 0.6 });
      noise(0.6, 1600, { vol: 0.05, slide: 0.3, q: 0.8 });
    });
    ev(1.6, () => {
      const chord = s.best === "leaf" ? [0, 4, 7] : s.best === "lantern" ? [0, 4, 7, 12] : [0, 4, 7, 11, 14];
      chord.forEach((semi, k) => tone(note(semi - 12), 1.6, { type: "sine", vol: 0.06, attack: 0.25, at: k * 0.04 }));
      if (s.best !== "leaf") tone(note(12), 1.4, { type: "sine", vol: 0.07, at: 0.1 });
      if (s.best === "aurora")
        for (let k = 0; k < 8; k++) tone(penta(7 + k), 0.3, { type: "sine", vol: 0.04, at: 0.15 + k * 0.08 });
      noise(0.9, 4200, { vol: 0.03, slide: 1.6, q: 0.6 });
    });
  }
  s.list.forEach((p, i) => {
    const f = p.finish;
    const rank = RANK[f];
    if (s.tell > 0) {
      ev(lightStart(i), () => tone(penta(5 + i), 0.22, { type: "triangle", vol: 0.045 }));
      ev(flareAt(i), () =>
        tone(penta(8 + rank * 2 + (i % 3)), 0.18, {
          type: f === "leaf" ? "triangle" : "sine",
          vol: 0.04 + rank * 0.02,
        }),
      );
    }
    const start = s.starts[i] ?? 0;
    const s0 = start + (f === "aurora" ? BLACK : 0);
    if (f === "aurora")
      ev(start + 0.001, () => tone(note(-5), BLACK + 0.05, { type: "sine", vol: 0.12, attack: 0.04 }));
    ev(s0 + 0.0005, () => {
      tone(110, 0.14, { type: "sine", vol: 0.2, slide: 0.55 });
      noise(0.18, 900, { vol: 0.08, slide: 3, q: 0.7 });
    });
    ev(s0 + 0.1, () => noise(0.2, 700, { vol: 0.06, slide: 4, q: 0.8 }));
    ev(s0 + 0.35, () => {
      if (f === "leaf") {
        tone(penta(5), 0.25, { type: "sine", vol: 0.1 });
        tone(penta(7), 0.3, { type: "sine", vol: 0.06, at: 0.05 });
      } else if (f === "lantern") {
        for (const [fq, vol] of [
          [note(12), 0.12],
          [note(19), 0.06],
          [note(24), 0.04],
        ] as const)
          tone(fq, 1.2, { type: "sine", vol });
        tone(note(0), 0.9, { type: "triangle", vol: 0.05 });
      } else {
        [0, 4, 7, 11, 14, 19].forEach((semi, k) => tone(note(semi), 2.2, { type: "sine", vol: 0.055, at: k * 0.03 }));
        for (const semi of [-12, -5]) tone(note(semi), 2.0, { type: "triangle", vol: 0.06 });
        for (let k = 0; k < 10; k++) tone(penta(8 + k), 0.25, { type: "sine", vol: 0.035, at: 0.1 + k * 0.06 });
      }
    });
    for (let k = 0; k < p.says.name.length; k += 2)
      ev(s0 + 0.3 + k * LETTER, () => tone(note(24 + (k % 4)), 0.03, { type: "square", vol: 0.022 }));
    for (let j = 0; j < STARS[f]; j++)
      ev(s0 + starAt(p, j), () => {
        tone(penta(7 + j * 2 + rank), 0.16, { type: "square", vol: 0.045 });
        tone(penta(7 + j * 2 + rank) * 2, 0.12, { type: "sine", vol: 0.04, at: 0.01 });
      });
    ev(s0 + tagAt(p), () => {
      if (p.says.owned) {
        tone(note(19), 0.08, { type: "square", vol: 0.05 });
        tone(note(26), 0.14, { type: "square", vol: 0.04, at: 0.05 });
      } else {
        tone(note(24), 0.3, { type: "sine", vol: 0.09 });
        tone(note(31), 0.4, { type: "sine", vol: 0.05, at: 0.06 });
      }
    });
  });
  if (s.list.length > 1) {
    arrivalOrder(s).forEach((_k, slot) => {
      ev(s.end + arriveAt(slot) + HOP, () => {
        tone(penta(3 + slot), 0.16, { type: "triangle", vol: 0.07 });
        noise(0.05, 600, { vol: 0.04 });
      });
    });
    ev(s.end + END_LINE, () =>
      [0, 4, 7, 12].forEach((semi, k) => tone(note(semi), 0.9, { type: "sine", vol: 0.05, at: k * 0.07 })),
    );
  }
  return out;
}
