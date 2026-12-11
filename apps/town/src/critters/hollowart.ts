/**
 * The hollow: a great fallen sequoia in the dusk woods, open at one end, moss along its back and a light in
 * its windows. Painted once for a view, with the places its critters stand.
 */
import { BARK, CREAM, EARTH, GOLD, GREEN, INK, LEAF, PAPER, STONE } from "@sequoia-leaf/kit/palette.ts";
import { ell, paint, R } from "@sequoia-leaf/kit/pix.ts";
import { clamp, hash, makeCanvas, type Pt, type Rect } from "@sequoia-leaf/kit/util.ts";

import { DEEP, drawFern, paintTrunk } from "../ground.ts";
import { at, type Sprite, type Sprites } from "../sprites.ts";
import { farWoods, paintSky, pnoise, TILE } from "./scenery.ts";

/** Where a critter may stand: on the log's back, on the ground before it, or in its door. */
export interface Spot extends Pt {
  readonly on: "back" | "ground" | "door";
  /** How far to either side it may stray. */
  readonly room: number;
}

export interface Hollow {
  readonly back: HTMLCanvasElement;
  /** What is drawn over whoever stands there: the near lip of the door, and the ferns in front. */
  readonly front: HTMLCanvasElement;
  readonly horizon: number;
  readonly spots: readonly Spot[];
  /** Where the lantern's light, the windows' and the chimney's smoke come from. */
  readonly lamp: Pt;
  readonly windows: readonly Pt[];
  readonly chimney: Pt;
  /** Where the way leaves the view: a party sets off and comes home by it. */
  readonly way: Pt;
  /** The middle of the ground before the log, where a moment is played. */
  readonly fore: Pt;
}

const WOOD = ["#1c1019", "#2a1519", ...BARK] as const;
const GREENS = [GREEN[0], GREEN[1], GREEN[2], GREEN[3]] as const;

interface Log {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly end: number;
  readonly base: number;
  readonly tall: number;
}

const topOf = (log: Log, x: number): number =>
  log.base - log.tall + Math.round(pnoise(x, 0, 12, 4096, 201) * 3 - 1 + Math.max(0, x - (log.end - 14)) * 0.35);
const footOf = (log: Log, x: number): number => log.base - Math.round(pnoise(x, 1, 8, 4096, 202) * 2);
/** Where the far end is broken off: the wood stands in splinters. */
const endOf = (log: Log, y: number): number =>
  log.end - Math.round(hash(y >> 1, 4, 203) * 5 + Math.abs(y - log.cy) * 0.1);

function bark(log: Log, x: number, y: number): string {
  const top = topOf(log, x);
  const foot = footOf(log, x);
  const v = (y - top) / Math.max(1, foot - top);
  // Moss lies along the back and hangs over it in places.
  const moss = 3 + pnoise(x, 3, 6, 4096, 204) * 4 + (hash(x >> 1, 5, 205) > 0.74 ? 2 + hash(x >> 1, 6, 205) * 4 : 0);
  if (y - top < moss) {
    if (y === top) return hash(x, 7, 206) > 0.82 ? LEAF : GREEN[4];
    return y - top > moss - 1.5 ? GREEN[2] : hash(x, y, 207) > 0.8 ? GREEN[4] : GREEN[3];
  }
  let idx = 6.2 - 5.2 * v ** 0.85;
  const grain = y / 4.6 + 1.1 * pnoise(x, y * 3, 30, 4096, 208);
  const f = grain - Math.floor(grain);
  if (f < 0.2) idx -= 1.4;
  else if (f > 0.62 && f < 0.8) idx += 0.7;
  idx += (hash(x >> 1, y, 209) - 0.5) * 0.7;
  if (y >= foot - 1 || x >= endOf(log, y) - 1) idx = Math.min(idx, 1.3);
  return at(WOOD, idx);
}

/** The door: the cut end seen at a slant, rings in the wood round a dark way in with a warm floor. */
function door(log: Log, x: number, y: number): string | null {
  const dx = (x + 0.5 - log.cx) / log.rx;
  const dy = (y + 0.5 - log.cy) / log.ry;
  const e = Math.hypot(dx, dy);
  if (e > 1) return null;
  const rim = 5.2 / log.rx;
  if (e > 1 - 1.2 / log.rx) return WOOD[2];
  if (e > 1 - rim) return Math.floor((1 - e) * log.rx) % 2 === 0 ? EARTH[2] : BARK[4];
  if (e > 1 - rim - 1.3 / log.rx) return WOOD[1];
  // Inside: a floor of straw the lamp lights, and the dark going back.
  if (dy > 0.56) return hash(x, y, 211) > 0.72 ? GOLD[1] : dy > 0.66 ? GOLD[0] : EARTH[1];
  const warm = Math.hypot(dx - 0.1, dy - 0.7);
  if (warm < 0.62) return warm < 0.4 ? BARK[1] : WOOD[1];
  return dy < -0.25 ? INK : WOOD[0];
}

function paintLog(log: Log): HTMLCanvasElement {
  const x0 = log.cx - log.rx;
  const y0 = log.base - log.tall - 12;
  return paint(log.end - x0 + 2, log.base - y0 + 2, (px, py) => {
    const x = px + x0;
    const y = py + y0;
    const face = door(log, x, y);
    if (face !== null) return face;
    if (x < log.cx || x >= endOf(log, y) || y < topOf(log, x) || y > footOf(log, x)) return null;
    return bark(log, x, y);
  });
}

function windowAt(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ell(g, x, y, r + 1.4, r + 1.4, WOOD[1]);
  ell(g, x, y, r, r, GOLD[1]);
  ell(g, x - 0.5, y - 1, r - 1.6, r - 2, GOLD[2]);
  R(g, x - r, y, r * 2, 1, WOOD[2]);
  R(g, x, y - r, 1, r * 2, WOOD[2]);
}

function ground(w: number, h: number, horizon: number, log: Log, path: (x: number) => number): HTMLCanvasElement {
  return paint(w, h - horizon, (x, d) => {
    const y = horizon + d;
    if (d < 2) return at(DEEP, d + hash(x >> 1, d, 71) * 0.8);
    const off = Math.abs(y - path(x));
    const half = x < log.cx - 8 ? 0 : 4 + Math.min(3, (x - log.cx) * 0.05);
    if (off < half) {
      if (off > half - 1.3) return hash(x >> 1, y, 46) > 0.35 ? EARTH[0] : GREEN[1];
      return hash(x >> 1, y, 43) > 0.985 ? EARTH[0] : pnoise(x, y * 4, 15, 4096, 41) > 0.62 ? EARTH[2] : EARTH[1];
    }
    const n = pnoise(x, y * 5, 30, 4096, 3);
    let idx = n > 0.68 ? 3 : n < 0.3 ? 1 : 2;
    // Darker under the trees at either side, at the back, and in the log's shade.
    if (Math.min(x, w - x) < 10 + pnoise(x, y, 26, 4096, 8) * 30) idx -= 1;
    if (d < 6) idx -= 1;
    if (x > log.cx - log.rx && x < log.end + 6 && y > log.base - 2 && y < log.base + 4) idx -= 1.4;
    const gx = Math.floor(x / 12);
    const gy = Math.floor(y / 5);
    const dx = x - (gx * 12 + 1 + Math.floor(hash(gx, gy, 32) * 8));
    const dy = y - (gy * 5 + 1 + Math.floor(hash(gx, gy, 33) * 3));
    if (hash(gx, gy, 31) > 0.6 && dy === 0 && (dx === 0 || dx === 2)) idx -= 1;
    if (hash(gx, gy, 31) > 0.6 && dy === -1 && dx === 1) idx += 1;
    return at(GREENS, idx);
  });
}

/**
 * Paints the hollow for a view `w` by `h`, the log in the middle of `free`: the part of the view nothing lies over.
 * `pause` lets a frame go by between its sky, its woods, its ground and the rest, which are each painted a pixel
 * at a time: in one go they held the opening for 120 ms on a slow machine drawing without a graphics card.
 */
export async function paintHollow(
  s: Sprites,
  w: number,
  h: number,
  free: Rect,
  pause: () => Promise<void>,
): Promise<Hollow> {
  const floor = free.y + free.h;
  const horizon = Math.round(free.y + free.h * 0.58);
  const sunX = Math.round(free.x + free.w * 0.8);
  const tall = clamp(Math.round(free.h * 0.27), 30, 46);
  const long = clamp(Math.round(free.w * 0.6), 84, 150);
  const rx = Math.round(tall * 0.34);
  const cx = Math.round(free.x + free.w * 0.5 - long * 0.5);
  const base = horizon + Math.round((floor - horizon) * 0.44);
  const log: Log = { cx, cy: base - tall / 2, rx, ry: tall / 2, end: cx + long, base, tall };
  const path = (x: number): number => base + 9 + Math.round((x - cx) * 0.035 + pnoise(x, 0, 20, 4096, 44) * 2);

  const back = makeCanvas(w, h);
  const g = back.g;
  await pause();
  g.drawImage(paintSky(w, horizon, sunX), 0, 0);
  await pause();
  // The woods behind, the trunks standing aside where the sun goes down.
  g.drawImage(
    paint(w, horizon, (x, y) =>
      Math.abs(x - sunX) < 22 && y > horizon * 0.35 ? null : farWoods(x + TILE, y, horizon),
    ),
    0,
    0,
  );
  await pause();
  g.drawImage(ground(w, h, horizon, log, path), 0, horizon);
  await pause();

  const things: { c: HTMLCanvasElement; x: number; y: number }[] = [];
  const stand = (sp: Sprite | undefined, x: number, y: number): void => {
    if (sp) things.push({ c: sp.c, x: Math.round(x) - sp.ax, y: Math.round(y) - sp.ay });
  };
  const wide = free.w > 150;
  const left = paintTrunk(wide ? 17 : 11, horizon + 12, 3, 70);
  things.push({
    c: left.c,
    x: Math.round(Math.min(cx - rx - 26, free.x + free.w * 0.08)) - left.ax,
    y: horizon + 10 - left.ay,
  });
  if (wide) {
    const mid = paintTrunk(9, horizon + 8, 5, 60);
    things.push({ c: mid.c, x: Math.round(cx + long + 46) - mid.ax, y: horizon + 5 - mid.ay });
  }
  stand(s.bushes[0], cx + long * 0.14, horizon + 6);
  stand(s.bushes[2], cx + long * 0.86, horizon + 5);
  stand(s.bushes[1], cx - rx - 40, horizon + 7);
  stand(s.tree, cx + long + (wide ? 22 : 14), horizon + 8);
  things.sort((a, b) => a.y + a.c.height - (b.y + b.c.height));
  for (const t of things) g.drawImage(t.c, t.x, t.y);

  // The log's shade on the ground, then the log.
  g.globalAlpha = 0.35;
  ell(g, cx + long * 0.5, base + 1, long * 0.56, 4, INK);
  g.globalAlpha = 1;
  g.drawImage(paintLog(log), cx - rx, base - tall - 12);
  const windows: Pt[] = [
    { x: cx + Math.round(long * 0.42), y: base - Math.round(tall * 0.46) },
    { x: cx + Math.round(long * 0.66), y: base - Math.round(tall * 0.5) },
  ];
  windows.forEach((p, i) => windowAt(g, p.x, p.y, i === 0 ? 4 : 3));
  // Shelf mushrooms up its side, and a stone pipe for the smoke.
  for (const [u, v] of [
    [0.22, 0.52],
    [0.27, 0.62],
    [0.83, 0.58],
  ] as const) {
    const [x, y] = [cx + Math.round(long * u), base - Math.round(tall * v)];
    R(g, x, y, 5, 1, CREAM);
    R(g, x + 1, y + 1, 4, 1, PAPER[0]);
  }
  const chimney = { x: cx + Math.round(long * 0.8), y: topOf(log, cx + Math.round(long * 0.8)) - 6 };
  R(g, chimney.x - 2, chimney.y, 4, 8, STONE[1]);
  R(g, chimney.x - 2, chimney.y, 1, 8, STONE[2]);
  R(g, chimney.x - 3, chimney.y - 1, 6, 2, STONE[0]);
  R(g, chimney.x - 3, chimney.y - 1, 6, 1, STONE[2]);
  const onBack = (u: number): Pt => {
    const x = cx + Math.round(long * u);
    return { x, y: topOf(log, x) + 2 };
  };
  const cap = onBack(0.5);
  if (s.mushroom) g.drawImage(s.mushroom.c, cap.x - s.mushroom.ax, cap.y - s.mushroom.ay);
  const small = onBack(0.56);
  if (s.mushlet) g.drawImage(s.mushlet.c, small.x - s.mushlet.ax, small.y - s.mushlet.ay);

  // A twig over the door, and a paper lantern hung from it.
  const twig = { x: cx + 3, y: topOf(log, cx + 3) };
  const lamp = { x: cx - rx - 2, y: twig.y - 3 };
  for (let i = 0; i <= twig.x - lamp.x; i++) {
    const t = i / Math.max(1, twig.x - lamp.x);
    R(g, twig.x - i, Math.round(twig.y - 9 * Math.sin(t * Math.PI * 0.62)), 1, 1, i % 5 === 4 ? BARK[3] : BARK[1]);
  }
  const hung = s.lanterns[0];
  if (hung) g.drawImage(hung.c, lamp.x - Math.round(hung.c.width / 2), lamp.y - 3);

  stand(s.ferns[0], cx - rx - 12, base + 6);
  stand(s.flowers[0], cx + long * 0.34, base + 5);
  stand(s.flowers[1], cx + long + 12, base + 9);
  stand(s.rocks[0], cx + long + 4, base + 3);
  stand(s.mushlet, cx - rx - 22, base + 12);
  for (const t of things.splice(things.length - 5)) g.drawImage(t.c, t.x, t.y);

  const front = makeCanvas(w, h);
  // The near lip of the door, drawn again over whoever stands in it.
  front.g.drawImage(
    paint(rx * 2 + 2, tall + 2, (px, py) => {
      const x = px + cx - rx;
      const y = py + base - tall;
      const e = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - log.cy) / log.ry);
      return e > 1 - 5.2 / rx && (x < cx - rx * 0.45 || y > log.cy + log.ry * 0.74) ? door(log, x, y) : null;
    }),
    cx - rx,
    base - tall,
  );
  for (const [x, size] of [
    [6, 22],
    [24, 15],
    [w - 28, 19],
    [w - 50, 14],
  ] as const)
    drawFern(front.g, x, h + 3, size, [DEEP[1], DEEP[2]], 100 + x);

  const fore = { x: Math.round(cx + long * 0.5), y: base + Math.round((floor - base) * 0.55) };
  const spots: Spot[] = [
    { x: fore.x - 6, y: base + 12, on: "ground", room: 14 },
    { ...onBack(0.3), on: "back", room: 8 },
    { x: cx + Math.round(long * 0.84), y: base + 8, on: "ground", room: 10 },
    { x: cx + 2, y: base - 3, on: "door", room: 0 },
    { x: cx + Math.round(long * 0.2), y: base + 7, on: "ground", room: 10 },
    { ...onBack(0.68), on: "back", room: 7 },
  ];
  return { back: back.c, front: front.c, horizon, spots, lamp, windows, chimney, way: { x: w + 14, y: path(w) }, fore };
}
