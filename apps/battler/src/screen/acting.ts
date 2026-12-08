import {
  charging,
  cheering,
  dazed,
  falling,
  gathering,
  pushing,
  recoiling,
  ringing,
  standing,
  throwing,
  walking,
} from "@sequoia-leaf/figures/acts.ts";
import { handOf, handsOf, type Stance } from "@sequoia-leaf/figures/rig.ts";
import { rigOf } from "@sequoia-leaf/figures/sprites.ts";
import { clamp } from "@sequoia-leaf/kit/util.ts";
import type { UnitKind } from "@sequoia-leaf/raid";

import type { Pt } from "./geometry.ts";
import { LOOKS } from "./looks.ts";
import type { Actor } from "./motion.ts";

export const aimAt = (dx: number, dy: number): number =>
  clamp(Math.round(Math.atan2(Math.abs(dx), dy) / (Math.PI / 8)), 3, 6);

const OUT = 7;
const KEEN = 18;
const SPENT = 12;

type Clip = (a: Actor, c: number, tick: number) => Stance | null;

const suffering: Clip = (a, c, tick) => {
  if (c >= a.fallAt) return falling(c - a.fallAt, a.tumble < 0);
  const hurt = c - a.hurtAt;
  if (hurt >= 0 && hurt < 5) return recoiling(hurt, a.hx < 0, a.hard);
  return a.unit.stunUntil > tick ? dazed(c) : null;
};
const rings = (kind: UnitKind): boolean => LOOKS[kind]?.lands === "call";
const ringFor: Clip = (a, c) => {
  const h = a.held;
  if (h && c < h.lands + SPENT) return ringing(1, c - h.at, clamp((c - h.lands) / SPENT, 0, 1), h.left);
  const w = a.wind;
  if (!w || c < w.from || c >= w.at) return null;
  return ringing((c - w.from) / Math.max(1e-9, w.at - w.from), -1, 0, a.left);
};
const casting: Clip = (a, c, tick) => {
  if (rings(a.unit.kind)) return ringFor(a, c, tick);
  const h = a.held;
  if (h && c < h.lands) return charging(c - h.at, h.lands - c, h.left);
  if (h && c < h.lands + SPENT) return pushing(c - h.lands, h.left, h.aim);
  const w = a.wind;
  if (!w || c < w.from || c >= w.at + OUT) return null;
  return c < w.at ? gathering((c - w.from) / Math.max(1e-9, w.at - w.from), a.left) : throwing(1, c - w.at, a.left, 4);
};
const attacking: Clip = (a, c) => {
  const b = a.blow;
  if (!b || c < b.from || c >= b.at + OUT) return null;
  const left = Math.abs(b.bx) > 0.2 ? b.bx < 0 : a.left;
  return throwing((c - b.from) / Math.max(1e-9, b.at - b.from), c - b.at, left, aimAt(b.bx, b.by));
};
const moving: Clip = (a, c) => {
  if (a.move && a.move.arc < 6) return walking(c, a.left);
  const hop = c - a.hopAt;
  return hop >= 0 && hop < 6 ? cheering(hop / 6, a.left) : null;
};
const CLIPS: readonly Clip[] = [suffering, casting, attacking, moving];

export function stanceOf(a: Actor, c: number, tick: number): Stance | null {
  if (!rigOf(a.unit.kind)) return null;
  for (const clip of CLIPS) {
    const s = clip(a, c, tick);
    if (s) return s;
  }
  const b = a.blow;
  return standing(c, a.left, a.phase, b !== null && c >= b.from && c < b.at + KEEN);
}

export function handAt(a: Actor, c: number, tick: number, both = false): Pt | null {
  const s = stanceOf(a, c, tick);
  if (!s) return null;
  const hand = both ? handsOf(s) : handOf(s);
  return { x: a.x + hand.x, y: a.y - 2 + hand.y };
}
