/**
 * Pooled draw-order buffers, GPU-placed light stamps, dusk gradient cache, string-wire baking,
 * and scratch helpers shared by `draw.ts` and `townart.ts`.
 */

import { framesOf, portrait } from "@sequoia-leaf/figures/sprites.ts";
import { CREAM, GOLD, PAPER, SKY } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { widthOf } from "@sequoia-leaf/kit/text.ts";
import { clamp, type Ctx, lerp, makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";
import type { FigureId } from "@sequoia-leaf/raid/content/catalog.ts";

import { HOP } from "./actors.ts";
import { type Actor, G } from "./game.ts";
import { gpuCanvas } from "./gpu.ts";
import type { Light, Prop, Standing } from "./props.ts";
import type { Sprite } from "./sprites.ts";

function radial(stops: readonly (readonly [number, string])[], size = 64): HTMLCanvasElement {
  const { c, g } = makeCanvas(size, size, true);
  const half = size / 2;
  const gr = g.createRadialGradient(half, half, 0, half, half, half);
  for (const [at, col] of stops) gr.addColorStop(at, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}

const SPARK_STOPS: readonly (readonly [number, string])[] = [
  [0, "rgba(255,236,170,1)"],
  [0.5, "rgba(255,200,110,0.35)"],
  [1, "rgba(255,180,90,0)"],
];

const radials: {
  hole: HTMLCanvasElement | null;
  warm: HTMLCanvasElement | null;
  spark: HTMLCanvasElement | null;
  spark12: HTMLCanvasElement | null;
  spark7: HTMLCanvasElement | null;
} = {
  hole: null,
  warm: null,
  spark: null,
  spark12: null,
  spark7: null,
};

/** A light's reach, as a hole to cut out of the dusk; its warmth; and spark halos (created lazily). */
const holeCanvas = (): HTMLCanvasElement =>
  (radials.hole ??= radial([
    [0, "rgba(0,0,0,1)"],
    [0.35, "rgba(0,0,0,0.85)"],
    [0.7, "rgba(0,0,0,0.32)"],
    [1, "rgba(0,0,0,0)"],
  ]));
const warmCanvas = (): HTMLCanvasElement =>
  (radials.warm ??= radial([
    [0, "rgba(255,196,120,1)"],
    [0.4, "rgba(255,160,90,0.5)"],
    [1, "rgba(255,140,80,0)"],
  ]));
export const sparkCanvas = (): HTMLCanvasElement => (radials.spark ??= radial(SPARK_STOPS, 64));
export const spark12Canvas = (): HTMLCanvasElement => (radials.spark12 ??= radial(SPARK_STOPS, 12));
export const spark7Canvas = (): HTMLCanvasElement => (radials.spark7 ??= radial(SPARK_STOPS, 7));

const duskCache: { cy: number; night: number; grad: CanvasGradient | null } = { cy: NaN, night: NaN, grad: null };

export function resetDuskCache(): void {
  duskCache.grad = null;
  radials.hole = null;
  radials.warm = null;
  radials.spark = null;
  radials.spark12 = null;
  radials.spark7 = null;
}

const smooth = (a: number, b: number, v: number): number => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

function duskGradient(d: Ctx, cy: number, night: number): CanvasGradient {
  const qNight = Math.round(night * 256);
  if (duskCache.grad && duskCache.cy === cy && duskCache.night === qNight) return duskCache.grad;
  const fall = d.createLinearGradient(0, 40 - cy, 0, 190 - cy);
  fall.addColorStop(
    0,
    `rgba(${lerp(32, 20, night)},${lerp(14, 10, night)},${lerp(50, 26, night)},${lerp(0.06, 0.96, night)})`,
  );
  fall.addColorStop(
    1,
    `rgba(${lerp(32, 20, night)},${lerp(14, 10, night)},${lerp(50, 26, night)},${lerp(0.46, 0.98, night)})`,
  );
  duskCache.cy = cy;
  duskCache.night = qNight;
  duskCache.grad = fall;
  return fall;
}

const lightInView = (l: Light, cx: number, cy: number, r: number, w: number, h: number): boolean =>
  l.x - cx + r >= 0 && l.x - cx - r <= w && l.y - cy + r >= 0 && l.y - cy - r <= h;

/** Paints dusk with punched light holes and additive warmth; returns the fade-to-ink amount. */
export function drawDuskLayer(
  g: Ctx,
  dusk: { c: HTMLCanvasElement; g: Ctx },
  lamps: readonly Light[],
  cx: number,
  cy: number,
  w: number,
  h: number,
): number {
  const night = smooth(0, 0.75, G.dark);
  const out = smooth(0.55, 1, G.dark);
  const d = dusk.g;
  d.globalCompositeOperation = "source-over";
  d.globalAlpha = 1;
  d.clearRect(0, 0, w, h);
  d.fillStyle = duskGradient(d, cy, night);
  d.fillRect(0, 0, w, h);
  d.globalCompositeOperation = "destination-out";
  const hole = holeCanvas();
  for (const l of lamps) {
    const r = l.r * (1 + l.boost * 0.3) * (1 - out * 0.6);
    if (!lightInView(l, cx, cy, r, w, h)) continue;
    d.globalAlpha = clamp(l.power * (0.93 + 0.07 * Math.sin(G.t * 6 + l.phase)) + l.boost * 0.3, 0, 1) * (1 - out);
    d.drawImage(hole, l.x - cx - r, l.y - cy - r, r * 2, r * 2);
  }
  d.globalAlpha = 1;
  g.drawImage(dusk.c, 0, 0);
  g.globalCompositeOperation = "lighter";
  const warm = warmCanvas();
  for (const l of lamps) {
    const r = l.r * (1 + l.boost * 0.3) * 0.9;
    if (!lightInView(l, cx, cy, r, w, h)) continue;
    g.globalAlpha = clamp(0.13 * l.power + l.boost * 0.14, 0, 0.5) * (1 - out);
    g.drawImage(warm, l.x - cx - r, l.y - cy - r, r * 2, r * 2);
  }
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 1;
  return out;
}

export interface DrawItem {
  z: number;
  prop: Prop | null;
  actor: Actor | null;
  other: Standing | null;
}
export const orderPool: DrawItem[] = [];
export const ZERO_PT: Pt = { x: 0, y: 0 };
export const scratchStand: { x: number; y: number } = { x: 0, y: 0 };

export function pushItem(
  len: number,
  z: number,
  prop: Prop | null,
  actor: Actor | null,
  other: Standing | null,
): number {
  let it = orderPool[len];
  if (!it) {
    it = { z, prop, actor, other };
    orderPool.push(it);
  } else {
    it.z = z;
    it.prop = prop;
    it.actor = actor;
    it.other = other;
  }
  return len + 1;
}

export function sortPool(len: number): void {
  for (let i = 1; i < len; i++) {
    const cur = orderPool[i];
    if (!cur) continue;
    let j = i - 1;
    while (j >= 0 && (orderPool[j]?.z ?? 0) > cur.z) {
      const prev = orderPool[j];
      if (prev) orderPool[j + 1] = prev;
      j--;
    }
    orderPool[j + 1] = cur;
  }
}

export function bumped(p: Prop): Pt {
  const since = G.t - p.bumpAt;
  if (since >= 0.4) return ZERO_PT;
  const k = 1 - since / 0.4;
  return p.hops
    ? { x: 0, y: -Math.round(Math.abs(Math.sin(since * 16)) * 4 * k) }
    : { x: Math.round(Math.sin(since * 50) * 1.7 * k), y: 0 };
}

export function standingInto(a: Actor, out: { x: number; y: number }): { x: number; y: number } {
  const { x, y } = a.aside;
  if (!a.seat) {
    out.x = a.x + x;
    out.y = a.y + y;
    return out;
  }
  const k = clamp((G.t - a.sat) / 0.22, 0, 1);
  out.x = lerp(a.seat.from.x, a.seat.x, k) + x;
  out.y = lerp(a.seat.from.y, a.seat.y, k) - Math.sin(k * Math.PI) * 5 + y;
  return out;
}

export const hopOf = (a: Actor): number => (a.hop > 0 ? Math.abs(Math.sin((1 - a.hop / HOP) * Math.PI)) * 5 : 0);

const nameWidths = new Map<string, number>();
export function nameWidth(ctx: Ctx, name: string, px: number): number {
  const key = `${px}:${name}`;
  const had = nameWidths.get(key);
  if (had !== undefined) return had;
  if (nameWidths.size >= 256) nameWidths.clear();
  const w = widthOf(ctx, name, px);
  nameWidths.set(key, w);
  return w;
}

/** Pre-bakes static light-string wires and bulb sockets onto one canvas. */
export function bakeStringsCanvas(
  strings: readonly { wire: readonly Pt[]; bulbs: readonly { x: number; y: number }[] }[],
): { pic: HTMLCanvasElement; x: number; y: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strings) {
    for (const p of s.wire) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x + 1);
      maxY = Math.max(maxY, p.y + 1);
    }
    for (const b of s.bulbs) {
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + 2);
      maxY = Math.max(maxY, b.y + 2);
    }
  }
  if (!Number.isFinite(minX)) return null;
  const { c, g } = makeCanvas(maxX - minX, maxY - minY);
  g.fillStyle = SKY[0];
  for (const s of strings) {
    for (const p of s.wire) g.fillRect(p.x - minX, p.y - minY, 1, 1);
    for (const b of s.bulbs) g.fillRect(b.x - minX, b.y - minY, 2, 2);
  }
  return { pic: c, x: minX, y: minY };
}

/** Viewport-culled glowing bulbs along the town's light strings. */
export function drawStringBulbs(
  g: Ctx,
  strings: readonly { chase: number; bulbs: readonly { x: number; y: number; c: number }[] }[],
  bulbsPal: readonly string[],
  cx: number,
  cy: number,
  _glow: HTMLCanvasElement,
): void {
  const vw = g.canvas.width;
  const vh = g.canvas.height;
  const bulbGlow = spark12Canvas();
  for (const s of strings) {
    for (let i = 0; i < s.bulbs.length; i++) {
      const b = s.bulbs[i];
      if (!b) continue;
      const sx = b.x - cx;
      const sy = b.y - cy;
      if (sx + 7 < 0 || sx - 5 > vw || sy + 7 < 0 || sy - 5 > vh) continue;
      const wave = clamp(1 - Math.abs((G.t - s.chase) * 26 - i), 0, 1);
      const on = 0.62 + 0.38 * Math.sin(G.t * 1.6 + i * 1.9) + wave;
      R(g, sx, sy, 2, 2, wave > 0.3 ? CREAM : (bulbsPal[b.c] ?? CREAM));
      g.globalAlpha = clamp(0.16 * on + wave * 0.3, 0, 0.6);
      g.drawImage(bulbGlow, sx - 5, sy - 5);
      g.globalAlpha = 1;
    }
  }
}

/** Selects the newest hanging lanterns across `slots` from today's count and rise times. */
export function pickLanterns(
  slots: readonly Pt[],
  all: number,
  ups: readonly number[],
): { n: number; at: Pt; hung: number }[] {
  return slots.flatMap((_, k) => {
    const n = all - Math.min(all, slots.length) + k;
    const at = slots[n % slots.length];
    return at && n < all ? [{ n, at, hung: ups[n - (all - ups.length)] ?? 0 }] : [];
  });
}

/** Appends pooled lantern lights into `out` without per-frame object allocations. */
export function appendLanternLights(
  out: Light[],
  pool: Light[],
  list: readonly { at: Pt; hung: number }[],
  treeX: number,
  treeY: number,
  rise: number,
): void {
  let li = 0;
  for (const l of list) {
    if (G.now - l.hung < rise) continue;
    let ll = pool[li];
    if (!ll) {
      ll = { x: 0, y: 0, r: 17, power: 0.75, boost: 0, phase: 0 };
      pool.push(ll);
    }
    ll.x = treeX + l.at.x;
    ll.y = treeY + l.at.y + 5;
    ll.phase = l.at.x;
    out.push(ll);
    li++;
  }
}

/** Reusable per-frame actor and standing lists for the town scene. */
export function makeSceneBuffers(
  standing: readonly Standing[],
  player: Actor,
  cinfy: Actor,
  getLive: () => readonly Actor[],
  getTools: () => readonly Standing[],
): {
  others: () => readonly Standing[];
  people: () => readonly Actor[];
  walkers: () => readonly Actor[];
  awake: () => readonly Actor[];
} {
  const peopleBuf: Actor[] = [];
  const othersBuf: Standing[] = [];
  const walkersBuf: Actor[] = [];
  const awakeBuf: Actor[] = [];
  return {
    others() {
      const tools = getTools();
      if (tools.length === 0) return standing;
      othersBuf.length = 0;
      othersBuf.push(...standing, ...tools);
      return othersBuf;
    },
    people() {
      peopleBuf.length = 0;
      peopleBuf.push(...G.folk, ...G.visitors, ...getLive(), player, cinfy);
      return peopleBuf;
    },
    walkers() {
      walkersBuf.length = 0;
      walkersBuf.push(player, ...getLive());
      return walkersBuf;
    },
    awake() {
      awakeBuf.length = 0;
      awakeBuf.push(...walkersBuf, ...G.folk);
      return awakeBuf;
    },
  };
}

/** One raid figure as a camp prop sprite grid (facing right, then left). */
export function characterSprites(kind: FigureId): Sprite[][] {
  return [false, true].map((left) => {
    const f = framesOf(kind, left);
    return (f.flies ? [0, 1, 2, 3] : [0]).flatMap((hover) =>
      ([0, 1] as const).map((beat) => {
        const c = portrait(kind, { beat, left });
        return { c, ax: f.ax, ay: c.height + hover };
      }),
    );
  });
}

/** Parcel sprite painted over the town crate. */
export function parcelSprite(crate: Sprite): Sprite {
  const { c, g } = makeCanvas(crate.c.width, crate.c.height);
  g.drawImage(gpuCanvas(crate.c), 0, 0);
  R(g, 5, 1, 2, c.height - 2, GOLD[0]);
  R(g, 1, 6, c.width - 2, 1, GOLD[0]);
  R(g, 4, 5, 4, 3, PAPER[2]);
  return { c, ax: crate.ax, ay: crate.ay };
}

/** Populates the town's nine crabs and pond glints from deterministic seeds. */
export function initCrabsAndGlints(
  crabs: {
    n: number;
    hx: number;
    hy: number;
    x: number;
    y: number;
    aside: number;
    shyTo: number;
    shyUntil: number;
    moving: boolean;
    hop: number;
    clack: number;
    lost: boolean;
    bolt: number;
    z: number;
    perched: boolean;
  }[],
  glints: { x: number; y: number; ph: number }[],
  lostCrab: number,
  homes: readonly { x: number; y: number; perched: boolean }[],
  glintRect: { x: number; y: number; w: number; h: number },
  pondDist: (x: number, y: number) => number,
  random: () => number,
  placeCrabs: () => void,
): void {
  let home = 0;
  for (let n = 1; n <= 9; n++) {
    const lost = n === lostCrab;
    const at = (lost ? null : homes[home++]) ?? { x: 0, y: 0, perched: false };
    crabs.push({
      n,
      hx: at.x,
      hy: at.y,
      x: at.x,
      y: at.y,
      aside: 0,
      shyTo: at.x,
      shyUntil: 0,
      moving: false,
      hop: 0,
      clack: 0,
      lost,
      bolt: 0,
      z: at.y + (at.perched ? 8 : 0),
      perched: at.perched,
    });
  }
  placeCrabs();
  for (let tries = 0; glints.length < 26 && tries < 1000; tries++) {
    const x = glintRect.x + random() * glintRect.w;
    const y = glintRect.y + random() * glintRect.h;
    if (pondDist(x, y) < -5) glints.push({ x: Math.round(x), y: Math.round(y), ph: random() * 6.28 });
  }
}
