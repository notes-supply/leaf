import { CORAL, CREAM, EARTH, GOLD, GREEN, INK, SKY } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";
import type { TrueFormId } from "@sequoia-leaf/raid/content/graid.ts";

import { STUDS } from "./risetime.ts";

export const RING = { rx: 18, ry: 11 } as const;

const hash = (a: number, b: number): number => {
  const n = Math.imul(a * 374761393 + b * 668265263, 1274126177);
  return ((n ^ (n >>> 13)) >>> 0) % 1000;
};

type Paint = (i: number, n: number, band: 0 | 1, c: number) => string | null;

const PAINTS: Readonly<Record<TrueFormId, Paint>> = {
  worm: (i, n, band) => {
    const piece = Math.floor((i / n) * 22);
    if (hash(piece, 1) < 120) return null;
    if (hash(piece, 2) < 380) return band === 0 ? CREAM : "#e9d8b8";
    return band === 0 ? GREEN[3] : GREEN[2];
  },
  rock: (i, n, band) => {
    const step = hash(Math.floor((i / n) * 16), 3) < 500 ? 0 : 1;
    return (band + step) % 2 === 0 ? EARTH[0] : CORAL;
  },
  greg: (i, n, band, c) => {
    const at = Math.floor((i / n) * 48);
    if (at % 12 === 5 || at % 12 === 6) return band === 0 ? "#e9d8b8" : INK;
    return hash(at * 2 + band, Math.floor(c / 2)) < 90 ? CREAM : band === 0 ? SKY[1] : SKY[0];
  },
  whitefox: (_i, _n, band) => (band === 0 ? GOLD[2] : GOLD[1]),
  moth: (i, n, band) => {
    const at = Math.floor((i / n) * 30);
    if (band === 0 && hash(at, 5) < 160) return null;
    return at % 5 === 0 ? CREAM : band === 0 ? SKY[3] : SKY[2];
  },
};

const pointAt = (a: number, out: number): { x: number; y: number } => ({
  x: Math.round(Math.cos(a - Math.PI / 2) * (RING.rx + out)),
  y: Math.round(Math.sin(a - Math.PI / 2) * (RING.ry + out * 0.6)),
});

function outside(g: Ctx, kind: TrueFormId, x: number, y: number, a: number, i: number): void {
  if (kind === "whitefox" && i % 9 === 0) {
    for (const out of [3, 4]) {
      const p = pointAt(a, out);
      R(g, x + p.x, y + p.y, 1, 1, out === 3 ? GOLD[2] : GOLD[1]);
    }
  } else if (kind === "moth" && hash(i, 7) < 70) {
    const p = pointAt(a, 3);
    R(g, x + p.x, y + p.y + 1, 1, 1, SKY[3]);
  } else if (kind === "worm" && hash(i, 8) < 50) {
    const p = pointAt(a, 3);
    R(g, x + p.x, y + p.y, 1, 1, CREAM);
  }
}

export function drawRing(g: Ctx, kind: TrueFormId, x: number, y: number, quarters: number, c: number, snap = 1): void {
  const paint = PAINTS[kind];
  const n = Math.round(RING.rx * 9 * snap);
  const shown = Math.round((n * quarters) / STUDS);
  const grow = Math.round(snap * 2) - 2;
  for (let i = 0; i < shown; i++) {
    const a = (i / n) * Math.PI * 2;
    for (const out of [2 + grow, -2 - grow]) {
      const p = pointAt(a, out);
      R(g, x + p.x, y + p.y, 1, 1, INK);
    }
  }
  for (let i = 0; i < shown; i++) {
    const a = (i / n) * Math.PI * 2;
    for (const [out, band] of [
      [1 + grow, 0],
      [0, 1],
      [-1 - grow, 1],
    ] as const) {
      const col = paint(i, n, band, c);
      const p = pointAt(a, out);
      if (col) R(g, x + p.x, y + p.y, 1, 1, col);
    }
    outside(g, kind, x, y, a, i);
  }
  for (let s = 0; s < STUDS; s++) {
    const p = pointAt((s / STUDS) * Math.PI * 2, 0);
    const lit = s < quarters || (s === 0 && quarters > 0);
    R(g, x + p.x - 2, y + p.y - 1, 5, 3, INK);
    R(g, x + p.x - 1, y + p.y, 3, 1, lit ? GOLD[2] : GOLD[0]);
  }
}
