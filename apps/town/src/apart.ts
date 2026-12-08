import type { Dir } from "@sequoia-leaf/kit/skin.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { dirOf } from "./motion.ts";

// In milliseconds.
export const BACK_WITHIN = 10 * 60_000;

export interface Stood {
  x: number;
  y: number;
  dir: Dir;
}

export const stood = (a: Stood, now: number): string => JSON.stringify({ x: a.x, y: a.y, dir: a.dir, at: now });

export function stoodAt(kept: string | null, now: number): Stood | null {
  try {
    const v: unknown = JSON.parse(kept ?? "null");
    if (typeof v !== "object" || v === null || !("x" in v) || !("y" in v) || !("dir" in v) || !("at" in v)) return null;
    const { x, y, dir, at } = v;
    if (typeof x !== "number" || typeof y !== "number" || typeof dir !== "number" || typeof at !== "number")
      return null;
    return now >= at && now - at <= BACK_WITHIN ? { x, y, dir: dirOf(dir, 0) } : null;
  } catch {
    return null;
  }
}

const ACROSS = 10;
export const MOST = 21;
// In pixels.
export const PACE = 50;
const ROUND: readonly Pt[] = Array.from({ length: (2 * MOST + 1) ** 2 }, (_, i) => ({
  x: (i % (2 * MOST + 1)) - MOST,
  y: Math.floor(i / (2 * MOST + 1)) - MOST,
}))
  .filter((d) => Math.hypot(d.x, d.y) <= MOST)
  .toSorted((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));

export interface Placed extends Pt {
  tall: number;
}

export function crowds(a: Placed, b: Placed): boolean {
  const across = Math.max(0, ACROSS - Math.abs(a.x - b.x));
  const high = Math.max(0, Math.min(a.y, b.y) - Math.max(a.y - a.tall, b.y - b.tall));
  return across * high * 3 > ACROSS * Math.min(a.tall, b.tall);
}

export function beside(who: Placed, taken: readonly Placed[], fits: (p: Pt) => boolean): Placed {
  const probe = { x: 0, y: 0, tall: who.tall };
  for (let i = 0; i < ROUND.length; i++) {
    const d = ROUND[i];
    if (!d) continue;
    probe.x = who.x + d.x;
    probe.y = who.y + d.y;
    let blocked = false;
    for (let j = 0; j < taken.length; j++) {
      const t = taken[j];
      if (t && crowds(t, probe)) {
        blocked = true;
        break;
      }
    }
    if (!blocked && fits(probe)) return { x: probe.x, y: probe.y, tall: who.tall };
  }
  return who;
}

// In pixels.
export const SLOW = 24;

export interface Someone extends Placed {
  id: string;
  seated: boolean;
  vx: number;
  vy: number;
}

const SLOW_SQ = SLOW * SLOW;
const stopped = (a: Someone): boolean => a.vx * a.vx + a.vy * a.vy < SLOW_SQ;
const order = (a: Someone, b: Someone): number =>
  a.seated !== b.seated ? (a.seated ? -1 : 1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const along = (a: Someone, b: Someone): boolean => stopped(a) || stopped(b) || a.vx * b.vx + a.vy * b.vy > 0;

const apartBuf = {
  drawn: [] as Someone[],
  group: [] as Someone[],
  moved: [] as Someone[],
  relevant: [] as Placed[],
};

function overlapsAny(s: Someone, list: readonly Someone[], count: number): boolean {
  for (let k = 0; k < count; k++) {
    const o = list[k];
    if (o && along(o, s) && crowds(o, s)) return true;
  }
  return false;
}

const ALWAYS = (): boolean => true;

function placeMoved(moved: readonly Someone[], drawn: Someone[], relevant: Placed[], out: Map<string, Pt>): void {
  for (let i = 0; i < moved.length; i++) {
    const s = moved[i];
    if (!s) continue;
    relevant.length = 0;
    for (let j = 0; j < drawn.length; j++) {
      const d = drawn[j];
      if (d && along(d, s)) relevant.push(d);
    }
    const at = beside(s, relevant, ALWAYS);
    drawn.push({ ...s, x: at.x, y: at.y });
    if (at.x !== s.x || at.y !== s.y) out.set(s.id, { x: at.x - s.x, y: at.y - s.y });
  }
}

export function apart(everybody: readonly Someone[]): Map<string, Pt> {
  const { drawn, group, moved, relevant } = apartBuf;
  drawn.length = 0;
  const out = new Map<string, Pt>();
  for (let pass = 0; pass < 2; pass++) {
    const walking = pass === 1;
    group.length = 0;
    for (let i = 0; i < everybody.length; i++) {
      const s = everybody[i];
      if (s && stopped(s) !== walking) group.push(s);
    }
    if (group.length === 0) continue;
    group.sort(order);
    const prevDrawn = drawn.length;
    moved.length = 0;
    for (let i = 0; i < group.length; i++) {
      const s = group[i];
      if (!s) continue;
      if (overlapsAny(s, drawn, prevDrawn) || overlapsAny(s, group, i)) moved.push(s);
      else drawn.push(s);
    }
    placeMoved(moved, drawn, relevant, out);
  }
  return out;
}

export function ease(at: Pt, to: Pt, dt: number): void {
  const d = Math.hypot(to.x - at.x, to.y - at.y);
  const k = d <= 0 ? 1 : Math.min(1, (PACE * dt) / d);
  at.x += (to.x - at.x) * k;
  at.y += (to.y - at.y) * k;
}
