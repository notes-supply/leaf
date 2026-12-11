/**
 * The Hollow's log: a great fallen sequoia, open at one end, moss along its back, a light in its windows and a
 * lantern hung by its door. One drawing for the two places it is seen: the home of the Critters screen
 * (`critters/hollowart.ts` paints its woods round it) and the Hollow in the town's woods (`townart.ts` stands it
 * as a piece), so the two are always the same log.
 */
import { BARK, CREAM, EARTH, GOLD, GREEN, INK, LEAF, PAPER, STONE } from "@sequoia-leaf/kit/palette.ts";
import { ell, paint, R } from "@sequoia-leaf/kit/pix.ts";
import { hash, makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";

import { pnoise } from "./critters/scenery.ts";
import { at, spr, type Sprite, type Sprites } from "./sprites.ts";

const WOOD = ["#1c1019", "#2a1519", ...BARK] as const;

/** A log where it lies: its door's middle and radii, how far along its far end is, its foot and how tall it stands. */
export interface Log {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly end: number;
  readonly base: number;
  readonly tall: number;
}

export const topOf = (log: Log, x: number): number =>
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
export function door(log: Log, x: number, y: number): string | null {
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

/** Where on a log its lantern hangs, its two windows are lit and the smoke of its pipe rises from. */
export interface Marks {
  readonly lamp: Pt;
  readonly windows: readonly [Pt, Pt];
  readonly chimney: Pt;
}

/** A point on a log's back, `u` of the way along it from its door. */
export function backOf(log: Log, u: number): Pt {
  const x = log.cx + Math.round((log.end - log.cx) * u);
  return { x, y: topOf(log, x) + 2 };
}

/** Where the twig over a log's door grows from. */
const twigOf = (log: Log): Pt => ({ x: log.cx + 3, y: topOf(log, log.cx + 3) });

export function marksOf(log: Log): Marks {
  const { cx, rx, base, tall } = log;
  const long = log.end - cx;
  const pipe = cx + Math.round(long * 0.8);
  return {
    lamp: { x: cx - rx - 2, y: twigOf(log).y - 3 },
    windows: [
      { x: cx + Math.round(long * 0.42), y: base - Math.round(tall * 0.46) },
      { x: cx + Math.round(long * 0.66), y: base - Math.round(tall * 0.5) },
    ],
    chimney: { x: pipe, y: topOf(log, pipe) - 6 },
  };
}

/**
 * Draws a log and all that is on it: its windows, the shelf mushrooms up its side, the stone pipe for its smoke,
 * the mushrooms on its back, and the twig over its door with a paper lantern hung from it.
 */
export function drawLog(g: CanvasRenderingContext2D, s: Sprites, log: Log): Marks {
  const { cx, rx, base, tall } = log;
  const long = log.end - cx;
  const marks = marksOf(log);
  const { lamp, windows, chimney } = marks;
  g.drawImage(paintLog(log), cx - rx, base - tall - 12);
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
  R(g, chimney.x - 2, chimney.y, 4, 8, STONE[1]);
  R(g, chimney.x - 2, chimney.y, 1, 8, STONE[2]);
  R(g, chimney.x - 3, chimney.y - 1, 6, 2, STONE[0]);
  R(g, chimney.x - 3, chimney.y - 1, 6, 1, STONE[2]);
  const cap = backOf(log, 0.5);
  if (s.mushroom) g.drawImage(s.mushroom.c, cap.x - s.mushroom.ax, cap.y - s.mushroom.ay);
  const small = backOf(log, 0.56);
  if (s.mushlet) g.drawImage(s.mushlet.c, small.x - s.mushlet.ax, small.y - s.mushlet.ay);

  // A twig over the door, and a paper lantern hung from it.
  const twig = twigOf(log);
  for (let i = 0; i <= twig.x - lamp.x; i++) {
    const t = i / Math.max(1, twig.x - lamp.x);
    R(g, twig.x - i, Math.round(twig.y - 9 * Math.sin(t * Math.PI * 0.62)), 1, 1, i % 5 === 4 ? BARK[3] : BARK[1]);
  }
  const hung = s.lanterns[0];
  if (hung) g.drawImage(hung.c, lamp.x - Math.round(hung.c.width / 2), lamp.y - 3);
  return marks;
}

// ---------- the log in the town ----------

/** The log as it lies in the town's woods, in the town's pixels: as long and as tall as the screen's is on a phone. */
const IN_TOWN = { long: 88, tall: 34 } as const;
/** Room on its picture round the log: left of the door for the lantern, and over its back for the twig and what grows there. */
const ROOM = { left: 8, over: 16, under: 2 } as const;

const townLog = (): Log => {
  const rx = Math.round(IN_TOWN.tall * 0.34);
  const cx = rx + ROOM.left;
  const base = IN_TOWN.tall + ROOM.over;
  return {
    cx,
    cy: base - IN_TOWN.tall / 2,
    rx,
    ry: IN_TOWN.tall / 2,
    end: cx + IN_TOWN.long,
    base,
    tall: IN_TOWN.tall,
  };
};

const from = (log: Log, p: Pt): Pt => ({ x: p.x - log.cx, y: p.y - log.base });

/**
 * Where everything on the town's log is, from the foot of its door (the piece's anchor): the marks, how far along
 * its far end is, how far each side of the door its mouth reaches, and a perch on its back.
 */
export function townLogMarks(): Marks & { readonly long: number; readonly mouth: number; readonly perch: Pt } {
  const log = townLog();
  const { lamp, windows, chimney } = marksOf(log);
  return {
    lamp: from(log, lamp),
    windows: [from(log, windows[0]), from(log, windows[1])],
    chimney: from(log, chimney),
    long: IN_TOWN.long,
    mouth: log.rx,
    perch: from(log, backOf(log, 0.3)),
  };
}

const kept: { sprite: Sprite | null } = { sprite: null };

/** The town's log as a picture of its own, under the dark edge every piece of the town has; the foot of its door is its anchor. */
export function townLogSprite(s: Sprites): Sprite {
  if (kept.sprite) return kept.sprite;
  const log = townLog();
  const { c, g } = makeCanvas(log.end + 3, log.base + ROOM.under);
  drawLog(g, s, log);
  kept.sprite = spr(c, log.cx, log.base);
  return kept.sprite;
}
