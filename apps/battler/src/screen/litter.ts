import { CREAM, INK, PAPER, WATER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { clamp, type Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Fight, FightEvent } from "@sequoia-leaf/raid";

import { clockNow, fightNow, FV } from "./board.ts";
import { burst } from "./fx.ts";
import type { Pt } from "./geometry.ts";
import type { Actor } from "./motion.ts";
import { snd } from "./sounds.ts";
import { V } from "./stage.ts";

type Kind = "chips" | "halves" | "print" | "ring" | "bank";
interface Left {
  readonly fight: Fight;
  readonly kind: Kind;
  readonly at: Pt;
  readonly n: number;
  readonly t0: number;
}
const L: { left: Left[]; cracked: Map<number, number>; pools: Map<number, boolean>; fight: Fight | null } = {
  left: [],
  cracked: new Map(),
  pools: new Map(),
  fight: null,
};

const DRIES = 20;
const MELTS = 80;
const LASTS: Partial<Record<Kind, number>> = { print: DRIES, ring: DRIES, bank: MELTS };
const CHIP_PER = 8;
const MOST = 6;

function current(): Fight | null {
  const f = fightNow();
  if (L.fight !== f) {
    L.left = [];
    L.cracked.clear();
    L.pools.clear();
    L.fight = f;
  }
  return f;
}

export function leave(kind: Kind, at: Pt, n = 1): void {
  const fight = current();
  if (fight) L.left.push({ fight, kind, at, n, t0: clockNow() });
}

const CRACK = { n: 26, wave: "square", hiss: 5200, slide: 0.4, vol: 0.03 } as const;
export function cracked(a: Actor, total: number): void {
  if (!current()) return;
  L.cracked.set(a.unit.id, total);
  burst(a.x, a.y - 6, 4, [CREAM, PAPER[2]], { speed: 26, ttl: 0.3 });
  snd.ability(CRACK);
}

const PAT = { n: -7, wave: "triangle", hiss: 900, slide: 0.8, vol: 0.05 } as const;
const CRUNCH = { n: -12, wave: "square", hiss: 2400, slide: 0.5, vol: 0.06 } as const;
export function pooled(ev: Extract<FightEvent, { t: "pool" }>): void {
  if (!current()) return;
  const was = L.pools.get(ev.group) ?? false;
  L.pools.set(ev.group, ev.on);
  if (ev.on && !was) snd.ability(PAT);
  if (ev.on) return;
  for (const id of ev.ids) {
    const a = FV.actors[id];
    if (a && a.unit.alive)
      burst(a.x, a.y - 1, 6, [CREAM, WATER[3]], { speed: 30, toward: -Math.PI / 2, spread: 2, ttl: 0.35 });
  }
  snd.ability(CRUNCH);
}

const scatter = (i: number, seed: number): number => ((i * 73 + seed * 151) % 97) / 97;

function chips(g: Ctx, x: number, y: number, n: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const cx = Math.round(x + (scatter(i, seed) - 0.5) * 12);
    const cy = Math.round(y + (scatter(i + 7, seed) - 0.5) * 4);
    R(g, cx - 1, cy - 1, 4, 3, INK);
    R(g, cx, cy, 2, 1, i % 2 === 0 ? CREAM : PAPER[2]);
  }
}

function halves(g: Ctx, x: number, y: number): void {
  for (const side of [-1, 1] as const) {
    const hx = x + side * 4 - (side === 1 ? 3 : 0);
    R(g, hx - 1, y - 2, 6, 4, INK);
    R(g, hx, y - 1, 4, 2, CREAM);
    R(g, hx + (side === 1 ? 0 : 1), y - 1, 3, 1, PAPER[1]);
    R(g, hx + (side === 1 ? 0 : 3), y - 2, 1, 1, CREAM);
  }
}

function print(g: Ctx, x: number, y: number, k: number): void {
  g.globalAlpha = 0.6 * (1 - k);
  R(g, x - 5, y - 1, 10, 3, WATER[2]);
  R(g, x - 3, y - 2, 6, 1, WATER[2]);
  g.globalAlpha = 1;
}

function wetRing(g: Ctx, x: number, y: number, k: number): void {
  g.globalAlpha = 0.8 * (1 - k);
  R(g, x - 8, y - 4, 16, 1, WATER[2]);
  R(g, x - 8, y + 3, 16, 1, WATER[2]);
  R(g, x - 11, y - 3, 3, 1, WATER[2]);
  R(g, x + 8, y - 3, 3, 1, WATER[2]);
  R(g, x - 11, y + 2, 3, 1, WATER[2]);
  R(g, x + 8, y + 2, 3, 1, WATER[2]);
  R(g, x - 12, y - 2, 1, 4, WATER[2]);
  R(g, x + 11, y - 2, 1, 4, WATER[2]);
  g.globalAlpha = 1;
}

const LUMPS: readonly (readonly [x: number, w: number, h: number])[] = [
  [-12, 6, 3],
  [-8, 6, 4],
  [-3, 6, 3],
  [2, 6, 4],
  [7, 5, 3],
];
function bank(g: Ctx, x: number, y: number, k = 0): void {
  const low = k > 0.5 ? 1 : 0;
  for (const [dx, w, h] of LUMPS) R(g, x + dx - 1, y - h - 1 + low, w + 2, h + 2 - low, INK);
  for (const [dx, w, h] of LUMPS) {
    R(g, x + dx, y - h + low, w, h - low, PAPER[2]);
    R(g, x + dx, y - 1, w, 1, WATER[3]);
  }
}

export function drawLitter(g: Ctx): void {
  const f = current();
  if (!f) return;
  const c = clockNow();
  L.left = L.left.filter((l) => c < l.t0 + (LASTS[l.kind] ?? Infinity));
  L.left.forEach((l, i) => {
    if (c < l.t0) return;
    const x = Math.round(V.bx + l.at.x);
    const y = Math.round(V.by + l.at.y);
    if (l.kind === "chips") chips(g, x, y, l.n, i + 1);
    else if (l.kind === "halves") halves(g, x, y);
    else if (l.kind === "print") print(g, x, y, clamp((c - l.t0) / DRIES, 0, 1));
    else if (l.kind === "ring") wetRing(g, x, y, clamp((c - l.t0) / DRIES, 0, 1));
    else bank(g, x, y, clamp((c - l.t0) / MELTS, 0, 1));
  });
  for (const a of FV.actors) {
    const pool = a ? f.pools[a.unit.pool] : undefined;
    if (a && !a.gone && a.unit.alive && pool && pool.left > 0) bank(g, Math.round(V.bx + a.x), Math.round(V.by + a.y));
  }
  for (const [id, total] of L.cracked) {
    const a = FV.actors[id];
    if (!a || a.gone || !a.unit.alive) continue;
    const n = clamp(Math.ceil(total / CHIP_PER), 1, MOST);
    chips(g, Math.round(V.bx + a.x), Math.round(V.by + a.y) + 1, n, id + 31);
  }
}
