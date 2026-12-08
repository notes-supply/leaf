import { BARK } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, type Rect } from "@sequoia-leaf/kit/util.ts";

import { G } from "./game.ts";
import type { Sprite } from "./sprites.ts";

export interface Prop {
  kind: string;
  x: number;
  y: number;
  z: number;
  sprite: Sprite | null;
  hit: Rect | null;
  place: string | null;
  bumpAt: number;
  hops: boolean;
  tap: ((p: Prop, wx: number, wy: number, own: boolean) => void) | null;
  extra: ((g: Ctx, sx: number, sy: number) => void) | null;
  tip: readonly [string, string] | null;
  ref: string | null;
}

export interface Light {
  x: number;
  y: number;
  r: number;
  power: number;
  boost: number;
  phase: number;
}

export interface Standing {
  readonly z: number;
  paint(g: Ctx, cx: number, cy: number): void;
}

export function crate(g: Ctx, x: number, y: number): void {
  R(g, x, y, 6, 5, BARK[1]);
  R(g, x + 1, y + 1, 4, 3, BARK[3]);
  R(g, x + 1, y + 2, 4, 1, BARK[2]);
  R(g, x + 1, y, 4, 1, BARK[4]);
}

export function makeProp(kind: string, sprite: Sprite | null, x: number, y: number, o: Partial<Prop> = {}): Prop {
  return {
    kind,
    x,
    y,
    z: y,
    sprite,
    hit: sprite ? { x: x - sprite.ax, y: y - sprite.ay, w: sprite.c.width, h: sprite.c.height } : null,
    place: null,
    bumpAt: -9,
    hops: false,
    tap: null,
    extra: null,
    tip: null,
    ref: null,
    ...o,
  };
}

const masks = new Map<HTMLCanvasElement, Uint8ClampedArray>();
function solidAt(s: Sprite, x: number, y: number): boolean {
  let m = masks.get(s.c);
  if (!m) {
    const g = s.c.getContext("2d");
    if (!g) return true;
    m = g.getImageData(0, 0, s.c.width, s.c.height).data;
    masks.set(s.c, m);
  }
  const px = Math.floor(x);
  const py = Math.floor(y);
  if (px < 0 || py < 0 || px >= s.c.width || py >= s.c.height) return false;
  return (m[(py * s.c.width + px) * 4 + 3] ?? 0) > 40;
}

export function propUnder(props: readonly Prop[], wx: number, wy: number): Prop | null {
  let best: Prop | null = null;
  for (const p of props) {
    if (!p.hit || !p.tap) continue;
    const small = p.hit.w < 16;
    const pad = small ? 3 : 0;
    if (wx < p.hit.x - pad || wy < p.hit.y - pad || wx >= p.hit.x + p.hit.w + pad || wy >= p.hit.y + p.hit.h + pad)
      continue;
    if (!small && p.sprite && !solidAt(p.sprite, wx - p.hit.x, wy - p.hit.y)) continue;
    if (!best || p.z > best.z) best = p;
  }
  return best;
}

export function flame(g: Ctx, x: number, y: number, w: number, h: number, col: string, ph: number): void {
  for (let r = 0; r < h; r++) {
    const k = r / h;
    const half = w * (1 - k) ** 0.8 * (0.85 + 0.15 * Math.sin(G.t * 17 + r * 0.9 + ph));
    const sway = Math.sin(G.t * 9 + r * 0.55 + ph) * k * 2.2;
    const x0 = Math.round(x + sway - half);
    const x1 = Math.round(x + sway + half);
    if (x1 > x0) R(g, x0, Math.round(y - r), x1 - x0, 1, col);
  }
}
