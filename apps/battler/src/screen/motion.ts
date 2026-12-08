import { type Move, moveAt } from "@sequoia-leaf/figures/move.ts";
import type { Form, Unit } from "@sequoia-leaf/raid";

import { FV } from "./board.ts";
import type { Pt } from "./geometry.ts";
import type { Body } from "./looks.ts";

export interface Blow {
  readonly from: number;
  readonly at: number;
  readonly bx: number;
  readonly by: number;
  readonly hop: number;
}

export interface Actor {
  unit: Unit;
  x: number;
  y: number;
  move: (Move & { under: boolean }) | null;
  left: boolean;
  bornAt: number;
  blow: Blow | null;
  hurtAt: number;
  hx: number;
  hy: number;
  hard: boolean;
  wind: { readonly from: number; readonly at: number; readonly body: Body } | null;
  castUntil: number;
  held: { readonly at: number; readonly lands: number; readonly aim: number; readonly left: boolean } | null;
  dread: { readonly from: number; readonly until: number } | null;
  fallAt: number;
  tumble: 1 | -1;
  gone: boolean;
  rising: boolean;
  form: Form;
  shy: { readonly from: number; readonly until: number; readonly dir: 1 | -1 } | null;
  hopAt: number;
  landAt: number;
  shieldAt: number;
  giftAt: number;
  hpShown: number;
  phase: number;
  plate: { readonly x: number; readonly foot: number } | null;
}

export function actorFor(unit: Unit, at: Pt, bornAt: number): Actor {
  return {
    unit,
    x: at.x,
    y: at.y,
    move: null,
    left: unit.side !== FV.ours,
    bornAt,
    blow: null,
    hurtAt: -99,
    hx: 0,
    hy: 0,
    hard: false,
    wind: null,
    castUntil: -99,
    held: null,
    dread: null,
    fallAt: Infinity,
    tumble: 1,
    gone: false,
    rising: false,
    form: unit.form,
    shy: null,
    hopAt: -99,
    landAt: -99,
    shieldAt: -99,
    giftAt: -99,
    hpShown: unit.hp,
    phase: (unit.id * 0.37) % 1,
    plate: null,
  };
}

export interface Pose {
  dx: number;
  dy: number;
  lift: number;
  rise: number;
  sx: number;
  sy: number;
  lean: number;
  turn: number;
  cast: boolean;
  tint: "flash" | "hurt" | null;
  alpha: number;
  flip: boolean;
}

export const TUMBLE = 8;
const BACK = 3;

function blowPose(p: Pose, b: Blow | null, c: number): void {
  if (!b || c < b.from || c >= b.at + BACK) return;
  let k: number;
  if (c < b.at) {
    const t = (c - b.from) / Math.max(1e-9, b.at - b.from);
    k = t < 0.45 ? -0.35 * (t / 0.45) : -0.35 + 1.35 * ((t - 0.45) / 0.55) ** 2;
    p.lean += t < 0.45 ? -1 : 1;
    p.lift += Math.sin(t * Math.PI) * b.hop;
    if (b.hop > 0 && t > 0.3) {
      p.sy += 1;
      p.sx -= 1;
    }
  } else {
    k = 1 - (c - b.at) / BACK;
    if (c - b.at < 1) {
      p.sx += 1;
      p.sy -= 1;
      p.lean += 1;
    }
  }
  p.dx += b.bx * k;
  p.dy += b.by * k;
}

function hurtPose(p: Pose, a: Actor, c: number): void {
  const d = c - a.hurtAt;
  if (d < 0 || d >= 4) return;
  const k = 1 - d / 4;
  p.dx += a.hx * k;
  p.dy += a.hy * k;
  if (d < 2) {
    p.sx += a.hard ? 2 : 1;
    p.sy -= a.hard ? 2 : 1;
  }
  if (d < 3) p.tint = d < 1 ? "flash" : "hurt";
}

function hopPose(p: Pose, a: Actor, c: number): void {
  const d = c - a.hopAt;
  if (d >= 0 && d < 6) {
    p.lift += Math.sin((d / 6) * Math.PI) * 5;
    if (d < 3) {
      p.sy += 1;
      p.sx -= 1;
    }
  } else if (d >= 6 && d < 8) {
    p.sx += 1;
    p.sy -= 1;
  }
  const landed = c - a.landAt;
  if (landed >= 0 && landed < 3) {
    const s = landed < 1.5 ? 2 : 1;
    p.sx += s;
    p.sy -= s;
  }
  const born = c - a.bornAt;
  if (born >= 0 && born < 4) p.lift += (4 - born) * 2;
}

function movePose(p: Pose, a: Actor, c: number): void {
  if (!a.move) return;
  const m = moveAt(a.move, c);
  p.lift += m.lift;
  if (a.move.arc >= 6) {
    if (m.k > 0.15 && m.k < 0.85) {
      p.sy += 2;
      p.sx -= 1;
    }
  } else if (m.k < 0.15) p.sy -= 1;
  else if (m.k > 0.85) {
    p.sx += 1;
    p.sy -= 1;
  } else p.lean += 1;
}

const BODIES: Readonly<
  Record<Body, { wind: (p: Pose, k: number, c: number) => void; after?: (p: Pose, d: number) => void }>
> = {
  rear: { wind: (p, k) => (p.sy += Math.round(2 * k)) },
  crouch: {
    wind: (p, k) => {
      p.sy -= Math.round(2 * k);
      p.sx += Math.round(k);
    },
    after: (p, d) => {
      if (d < 1.5) p.sy += 2;
    },
  },
  rise: {
    wind: (p, k) => {
      p.sy += Math.round(3 * k);
      p.lift += Math.round(2 * k);
      p.sx -= Math.round(k);
    },
    after: (p, d) => {
      const s = Math.round(4 * (1 - d / 4));
      p.sx += s;
      p.sy -= s;
    },
  },
  shake: { wind: (p, k, c) => (p.dx += k > 0.15 ? (Math.floor(c * 2) % 2 === 0 ? 1 : -1) : 0) },
  lean: { wind: (p, k) => (p.lean -= Math.round(2 * k)), after: (p, d) => (p.lean += d < 2 ? 2 : 0) },
  puff: {
    wind: (p, k) => {
      p.sx += Math.round(2 * k);
      p.sy += Math.round(k);
    },
    after: (p, d) => {
      if (d < 2) p.sy -= 1;
    },
  },
  wobble: {
    wind: (p, k, c) => {
      const w = Math.round(Math.sin(c * 1.4) * 1.5 * k);
      p.sx += w;
      p.sy -= w;
    },
  },
  stare: { wind: (p, k) => (p.lean += Math.round(1.5 * k)), after: (p, d) => (p.lean += d < 2 ? 2 : 0) },
  still: { wind: () => undefined },
  rustle: { wind: (p, k, c) => (p.cast = k > 0.35 || Math.floor(c) % 2 === 0) },
  dig: { wind: (p, k) => (p.sy -= Math.round(5 * k)) },
  fade: {
    wind: (p, k) => {
      p.lift += Math.round(5 * k);
      p.alpha *= 1 - 0.5 * k;
    },
  },
  spin: {
    wind: (p, k, c) => {
      p.sy -= Math.round(k);
      if (k > 0.6) p.flip = Math.floor(c) % 2 === 0;
    },
    after: (p, d) => (p.flip = d < 3 && Math.floor(d * 2) % 2 === 0),
  },
};

function windPose(p: Pose, a: Actor, c: number): void {
  const w = a.wind;
  if (!w || c < w.from) return;
  const body = BODIES[w.body];
  if (c < w.at) {
    const k = (c - w.from) / Math.max(1e-9, w.at - w.from);
    body.wind(p, k, c);
    if (k > 0.4 && w.body !== "still" && w.body !== "rustle") p.cast = true;
  } else if (c - w.at < 4) body.after?.(p, c - w.at);
}

function dreadPose(p: Pose, a: Actor, c: number): void {
  const d = a.dread;
  if (!d || c < d.from || c >= d.until) return;
  const k = (c - d.from) / Math.max(1e-9, d.until - d.from);
  p.sy -= k > 0.5 ? 2 : 1;
  p.sx += 1;
  if (k > 0.65) p.dx += Math.floor(c) % 2 === 0 ? 1 : -1;
}

function shyPose(p: Pose, a: Actor, c: number): void {
  const s = a.shy;
  if (!s || c < s.from || c >= s.until) return;
  const lean = Math.min(2, Math.round((c - s.from) * 0.6));
  p.lean += (a.left ? -s.dir : s.dir) * lean;
  p.dx += s.dir;
}

function fallPose(p: Pose, a: Actor, c: number): void {
  const d = c - a.fallAt;
  if (d < 0) return;
  const t = Math.min(1, d / (TUMBLE - 1));
  p.rise += Math.round(Math.sin(t * Math.PI) * 5);
  p.turn = a.tumble * (Math.PI / 2) * (1 - (1 - t) * (1 - t));
  if (t >= 1) p.sx += 1;
}

export function poseOf(a: Actor, c: number): Pose {
  const p: Pose = {
    dx: 0,
    dy: 0,
    lift: 0,
    rise: 0,
    sx: 0,
    sy: 0,
    lean: 0,
    turn: 0,
    cast: c < a.castUntil,
    tint: null,
    alpha: 1,
    flip: false,
  };
  movePose(p, a, c);
  hopPose(p, a, c);
  windPose(p, a, c);
  blowPose(p, a.blow, c);
  hurtPose(p, a, c);
  dreadPose(p, a, c);
  shyPose(p, a, c);
  fallPose(p, a, c);
  return p;
}
