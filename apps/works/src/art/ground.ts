/**
 * The yard's floor, worked out a pixel at a time: as the yard keeps it (grass, packed earth round the
 * depot, its lane from the gate to the door and the docks, `lane.ts`) on the plots it owns and has
 * cleared, and as the forest left it elsewhere, the lane worn through it too. What lies in the ground is the same in both, and so is the stream. It is the ground
 * source of a yard alone (`ground-source.ts`): any box of it can be painted on its own, the same to
 * the pixel as the whole would be, so the screen paints it a chunk at a time (`floor.ts`).
 */

import type { Land } from "@sequoia-leaf/factory";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { EARTH, GREEN, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, type Pen, rgb } from "@sequoia-leaf/kit/pix.ts";
import { clamp, type Ctx, hash, makeCanvas, type Pt, vnoise } from "@sequoia-leaf/kit/util.ts";

import { groundCache } from "../ground-cache.ts";
import type { Box, Cleared, YardGround } from "../ground-source.ts";
import { type Lane, laneTd } from "../lane.ts";
import { isSeam } from "../seams.ts";
import { shapes } from "../shapes.ts";
import { paintHedge } from "../view/hedge.ts";
import { TILE } from "./belts.ts";
import { lie, LYING, type Lying, patchAt, patchOf, rawAt, seamStakes } from "./lying.ts";
import { nearFerns, trunkBox, trunkPixel } from "./nature.ts";
import { DEEP, PAL, tone } from "./pal.ts";

/** How far the picture runs past the map on each side, for the forest that rings the clearing. */
export const MARGIN = { l: 56, r: 56, t: 88, b: 56 } as const;

/**
 * The ground of a yard alone: its land and the forest round it, as far as `bounds` reach. Painted, it
 * is the yard's own floor over each plot cleared, the forest's elsewhere, and past the ground the
 * colour beyond it.
 */
export interface Ground extends YardGround {
  readonly bounds: Box;
  /** On its site, the country round it: its tiles on no plot are the country's, not drawn (`floorPixels`, `yardTiles`). */
  readonly sited: boolean;
  /**
   * The yard's lane, as its owner last set it (the scene each frame from the layout, a neighbour's before its
   * parts are made): what the floor paints and what stands on it is read with it; null for none.
   */
  lane: Lane | null;
  /**
   * What stands on the floor in a view (flowers on the yard's own plots, what lies in the ground, the forest's
   * trunks and ferns round the clearing), each drawn as a picture made the first time it is in view: the floor
   * itself is the card's (`view/yard-ground.ts`).
   */
  drawThings(p: Pick<Painter, "part">, view: Box, owned: Cleared, until?: number): boolean;
}

/** The flat colours of ground not painted yet: grass on land the yard has cleared, the forest's floor, the stream, and the forest round the map. */
export const ROUGH = { cleared: "#3d6b3a", wild: DEEP[2], water: WATER[0], margin: DEEP[1] } as const;

/** Whether something holds at all four points `r` pixels out from a point. */
const ringed = (x: number, y: number, r: number, of: (ax: number, ay: number) => boolean): boolean =>
  of(x - r, y) && of(x + r, y) && of(x, y - r) && of(x, y + r);

/** By tile of a land: 1 where `on` is set on the tile or on any of the eight round it. */
function nearby(land: Land, on: Uint8Array): Uint8Array {
  const out = new Uint8Array(land.w * land.h);
  for (let ty = 0; ty < land.h; ty++)
    for (let tx = 0; tx < land.w; tx++) {
      if ((on[ty * land.w + tx] ?? 0) === 0) continue;
      for (let y = Math.max(0, ty - 1); y <= Math.min(land.h - 1, ty + 1); y++)
        for (let x = Math.max(0, tx - 1); x <= Math.min(land.w - 1, tx + 1); x++) out[y * land.w + x] = 1;
    }
  return out;
}

/**
 * Past this many pixels from the depot's middle (across, a third shorter), no pixel is the yard's
 * packed earth, nor at its edge: the earth reaches at most 79 pixels out, and its edge 1.6 more.
 */
const EARTH_REACH = 81;

const wanderedY = (x: number, y: number): number => y + (vnoise(x / 6, y / 6, 22) - 0.5) * 7;

/** The stream and its banks at a pixel of tile `here`, or null for neither. */
function streamOf(land: Land, at: Pt): (x: number, y: number, here: number) => string | null {
  const tile = (x: number, y: number): number =>
    clamp(Math.floor((y - at.y) / TILE), 0, land.h - 1) * land.w + clamp(Math.floor((x - at.x) / TILE), 0, land.w - 1);
  const wetNear = nearby(land, land.water);
  const wet = (x: number, y: number): boolean => land.water[tile(x, y)] === 1;
  const dry = (x: number, y: number): boolean => land.water[tile(x, y)] !== 1;
  return (x, y, here) => {
    // The stream wanders at most 3.5 pixels and the bank reaches another 5.
    // The tile and its neighbours cover both, before working out any noise.
    if (wetNear[here] !== 1) return null;
    const jx = x + (vnoise(x / 6, y / 6, 21) - 0.5) * 7;
    const jy = wanderedY(x, y);
    const i = tile(jx, jy);
    if (land.water[i] === 1) return waterAt(land.ford[tile(x, y)] === 1, x, y, jx, jy, wet);
    if (!ringed(jx, jy, 3, dry)) {
      const peb = hash(x >> 1, y >> 1, 53);
      return peb > 0.9 ? STONE[2] : peb > 0.8 ? STONE[1] : EARTH[2];
    }
    return ringed(jx, jy, 5, dry) ? null : EARTH[0];
  };
}

/** The yard's packed earth at a pixel `td` inside its edge (below 0): its rim, a stone, a dark speck, or one of two browns. */
function packedEarth(x: number, y: number, td: number): string {
  if (td > -2.2) return EARTH[0];
  if (hash(x >> 1, y, 43) > 0.994) return STONE[1];
  if (hash(x, y >> 1, 44) > 0.985) return EARTH[0];
  return vnoise(x / 15, y / 8, 41) > 0.62 ? EARTH[2] : EARTH[1];
}

/** How far a pixel is outside the yard's packed earth round the depot (below 0 inside). */
function earthOf(land: Land, at: Pt): (x: number, y: number) => number {
  const cxp = at.x + (land.depot[0] + 0.5) * TILE;
  const cyp = at.y + (land.depot[1] + 0.5) * TILE;
  return (x, y) => {
    const ax = (x - cxp) / 1.35;
    const ay = y - cyp;
    if (ax * ax + ay * ay > EARTH_REACH * EARTH_REACH) return 99;
    return Math.hypot(ax, ay) - (62 + (vnoise(x / 24, y / 24, 5) - 0.5) * 34);
  };
}

/**
 * How far a pixel is outside the lane's edge (below 0 on it), its land's pixel (`lx`, `ly`, whole and on the
 * land) read from the lane's field, its edge wandered a pixel or so by the noise at the pixel (`x`, `y`).
 */
function laneEdge(lane: Lane, lx: number, ly: number, x: number, y: number): number {
  const d = laneTd(lane, lx, ly);
  // Only the lane and its 1.6-pixel rim show. Noise moves the edge by at most 1.2.
  return d >= 3 ? d : d + (vnoise(x / 5, y / 5, 61) - 0.5) * 2.4;
}

/** Tufts in grass: one to a patch of it at most, never quite in line; -1 or 1 on a tuft's pixels (a step of the green darker or lighter), else 0. The country's grass has them too. */
export function tuft(x: number, y: number): number {
  const gx = Math.floor(x / 13);
  const gy = Math.floor(y / 9);
  if (hash(gx, gy, 31) <= 0.62) return 0;
  const dx = x - (gx * 13 + 1 + Math.floor(hash(gx, gy, 32) * 9));
  const dy = y - (gy * 9 + 3 + Math.floor(hash(gx, gy, 33) * 5));
  if ((dx === 0 && dy === 0) || (dx === 2 && dy === 0)) return -1;
  return dx === 1 && dy === -1 ? 1 : 0;
}

/**
 * Uncleared forest floor at a pixel: dark, with a little green coming through. The country's woods
 * have this floor where nothing lights or shades them (`woods` in `art/country/floors.ts`).
 */
export function wildFloor(x: number, y: number): string {
  const n = vnoise(x / 22, y / 16, 7);
  if (hash(x, y, 8) > 0.975) return GREEN[1];
  return n > 0.62 ? GREEN[0] : n < 0.3 ? DEEP[1] : DEEP[2];
}

/**
 * The colour of the floor at a pixel of the yard, as the yard keeps it or, `wild`, as the forest
 * left it. Painted a pixel at a time for every patch of the screen, so what cannot change the
 * colour is not worked out: the soft edge of a patch of ground with nothing near it, the edge of the
 * map far from it, the yard's earth far from the depot; and what is the same for a whole row is
 * worked out once for it.
 *
 * A pixel is asked for in the country's pixels, the land's corner at `at`: a yard alone's corner is
 * at 0, 0, where the page's pixels and the country's are one. Every noise and grain of the floor is
 * the country's at that pixel, so a yard's floor and the country's ground round it, which are drawn
 * from the same noises (`art/country/floors.ts`), line up. `edges` darkens the grass along the land's
 * edge, as a yard alone has it; a yard on its site has the country beyond its plots, and none. `sited`, a yard on its
 * site: ground it has not cleared is the country's, `NOTHING` here, as the card's floor leaves it, but where its lane
 * runs. `lane`, the lane as it is now (asked each time a floor is made; none for a land drawn without its yard).
 */
export function floorOf(
  land: Land,
  at: Pt = { x: 0, y: 0 },
  edges = true,
  sited = false,
  lane: () => Lane | null = () => null,
): (x: number, y: number, wild: boolean) => string {
  const mw = land.w * TILE;
  const mh = land.h * TILE;
  const dep = new Uint8Array(land.w * land.h);
  for (let i = 0; i < dep.length; i++) {
    const raw = rawAt(land, i);
    dep[i] = raw ? LYING.indexOf(raw) + 1 : 0;
  }
  // By tile: whether something lies in the ground on it or any tile round it, as far as its patch reaches.
  const depNear = nearby(land, dep);
  const stream = streamOf(land, at);
  const earth = earthOf(land, at);
  /** How far a pixel of the land is from its edge, as far as the grass darkens along it: none on a site. */
  const edgeOf = edges ? (lx: number, ly: number): number => Math.min(lx, mw - lx, ly, mh - ly) : (): number => 99;

  return (x, y, wild) => {
    const [lx, ly] = [x - at.x, y - at.y];
    // Beyond the map: the forest floor, darker the further out.
    if (lx < 0 || ly < 0 || lx >= mw || ly >= mh) return tone(DEEP, vnoise(x / 12, y / 9, 72) * 2.4);
    const tx = Math.floor(lx / TILE);
    const ty = Math.floor(ly / TILE);
    const here = ty * land.w + tx;
    const bank = stream(x, y, here);
    if (bank) return bank;

    // The lane, worn through whatever lies in the ground and through the forest's floor alike.
    const l = lane();
    const lt = l === null ? 99 : laneEdge(l, lx, ly, x, y);
    if (lt < 0) return packedEarth(x, y, lt);

    // What lies in the ground makes a soft-edged patch round every tile that holds it.
    let d = 0;
    let near = 99;
    if (depNear[here] === 1)
      for (let oy = -1; oy <= 1; oy++)
        for (let ox = -1; ox <= 1; ox++) {
          if (tx + ox < 0 || ty + oy < 0 || tx + ox >= land.w || ty + oy >= land.h) continue;
          const k = dep[(ty + oy) * land.w + tx + ox] ?? 0;
          if (k === 0) continue;
          const far = Math.hypot(lx - (tx + ox + 0.5) * TILE, ly - (ty + oy + 0.5) * TILE);
          if (far < near) {
            near = far;
            d = k;
          }
        }
    const reach = d > 0 ? 12.5 + (vnoise(x / 5, y / 5, 23) - 0.5) * 6 : 0;
    if (d > 0 && near < reach) {
      const rim = near > reach - 1.5;
      const f = hash(x, y, 30 + d);
      const g2 = hash(x >> 1, y >> 1, 40 + d);
      return patchOf(d, rim, f, g2, x, y, wanderedY(x, y));
    }

    if (wild) return sited ? NOTHING : wildFloor(x, y);

    // The packed earth of the yard round the depot, and by the lane.
    const td = Math.min(earth(x, y), lt);
    if (td < 0) return packedEarth(x, y, td);

    // Grass, as in the town: one green with lighter and darker drifts across it, and tufts.
    const n = vnoise(x / 34, y / 13, 3);
    let idx = n > 0.7 ? 3 : n < 0.27 ? 1 : 2;
    // Darker along the map's edge, as much as 34 pixels in.
    const edge = edgeOf(lx, ly);
    if (edge < 34 && edge < 4 + vnoise(x / 26, y / 20, 8) * 30) idx -= 1;
    if (td < 1.6) idx -= 1;
    idx = clamp(idx, 0, 3);
    return tone(GREEN, idx + tuft(x, y));
  };
}

export const FLOWERS = [
  ["..p..", ".pyp.", "..p..", "..G..", ".GG..", "..G.."],
  ["..w..", ".wyw.", "..w..", "..G..", "..GG.", "..G.."],
  [".y.y.", "..r..", ".y.y.", "..G..", ".GG..", "..G.."],
];

/** The tiles whose drawings over the floor can reach into a box: two more round it each way than it covers. */
interface Tiles {
  readonly tx0: number;
  readonly ty0: number;
  readonly tx1: number;
  readonly ty1: number;
}
const tilesUnder = (land: Land, b: Box): Tiles => ({
  tx0: Math.max(0, Math.floor(b.x / TILE) - 2),
  ty0: Math.max(0, Math.floor(b.y / TILE) - 2),
  tx1: Math.min(land.w - 1, Math.floor((b.x + b.w) / TILE) + 2),
  ty1: Math.min(land.h - 1, Math.floor((b.y + b.h) / TILE) + 2),
});

/** What lies in the ground, drawn over the floor: branches, rocks, banks and stumps, none of them in ranks (`lying.ts`). */
function* deposits(g: Ctx, land: Land, t: Tiles): Generator<void, void, undefined> {
  for (let ty = t.ty0; ty <= t.ty1; ty++, yield)
    for (let tx = t.tx0; tx <= t.tx1; tx++) {
      const d = rawAt(land, ty * land.w + tx);
      if (d) lie(g, d, tx, ty);
    }
}

/** One of the great trunks that ring the clearing: how it is drawn (`trunk`), and the box it takes in the yard. */
interface Trunk extends Box {
  readonly hw: number;
  readonly seed: number;
  readonly dim: number;
}

/** A picture painted a pixel at a time, exactly as the kit's `paint` paints it, eight rows a step. */
function* painted(
  w: number,
  h: number,
  at: (x: number, y: number) => string | null,
): Generator<void, HTMLCanvasElement, undefined> {
  const { c, g } = makeCanvas(w, h);
  const img = g.createImageData(w, h);
  const px = new Uint32Array(img.data.buffer);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const col = at(x, y);
      if (col !== null) px[y * w + x] = pack(col);
    }
    if (y % 8 === 7) yield;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Where the great trunks that ring the clearing stand, in the order they are drawn. */
function trunks(land: Land): Trunk[] {
  const mw = land.w * TILE;
  const mh = land.h * TILE;
  const out: Trunk[] = [];
  const stand = (hw: number, height: number, seed: number, dim: number, footX: number, footY: number): void => {
    const b = trunkBox(hw, height);
    out.push({ hw, seed, dim, x: footX - b.ax, y: footY - b.ay, w: b.w, h: b.h });
  };
  // The far side: a rank of trunks with their feet just beyond the map, rising out of the picture.
  for (let x = -30, k = 0; x < mw + 40; k++) {
    const hw = 16 + Math.floor(hash(k, 1, 95) * 14);
    stand(hw, 120, 3 + k * 1.7, 84, x, -4 - Math.floor(hash(k, 2, 95) * 14));
    x += hw * 2 + 18 + Math.floor(hash(k, 3, 95) * 40);
  }
  // Either side: trunks standing one behind another down the edge.
  for (const side of [0, 1])
    for (let y = 70, k = 0; y < mh + 40; k++) {
      const hw = 15 + Math.floor(hash(k, 4 + side, 96) * 6);
      const cx = side === 0 ? -27 - Math.floor(hash(k, 6, 96) * 6) : mw + 27 + Math.floor(hash(k, 7, 96) * 6);
      stand(hw, 230, 11 + k * 2.3 + side * 5, 150, cx, y);
      y += 96 + Math.floor(hash(k, 8 + side, 96) * 50);
    }
  return out;
}

const meets = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const FLOWER_PICS: HTMLCanvasElement[] = [];
/** Small flowers in the grass, where nothing lies in the ground: drawn on all of it, and shown only on the yard's own land. */
function flowers(g: Ctx, land: Land, t: Tiles): void {
  if (FLOWER_PICS.length === 0) FLOWER_PICS.push(...FLOWERS.map((rows) => bitmap(rows, PAL)));
  for (let ty = t.ty0; ty <= t.ty1; ty++)
    for (let tx = t.tx0; tx <= t.tx1; tx++) {
      const i = ty * land.w + tx;
      if (rawAt(land, i) || land.water[i] || (land.tree[i] ?? -1) >= 0 || hash(tx, ty, 97) < 0.86) continue;
      if (Math.hypot(tx - land.depot[0], ty - land.depot[1]) < 6) continue;
      const pic = FLOWER_PICS[Math.floor(hash(tx, ty, 98) * FLOWER_PICS.length)];
      if (pic) g.drawImage(pic, tx * TILE + 3 + Math.floor(hash(tx, ty, 99) * 8), ty * TILE + 5);
    }
}

/** A colour as the four bytes of a pixel, read as one number: red first in memory, and opaque. */
const packed = new Map<string, number>();
export function pack(col: string): number {
  let n = packed.get(col);
  if (n === undefined) {
    const [r, g, b] = rgb(col);
    n = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
    packed.set(col, n);
  }
  return n;
}

/** A pixel `floorOf` leaves to the country under it. */
export const NOTHING = "";

/** The floor of a box, a row at a time, before drawing what stands on it. */
function* floorPixels(
  img: ImageData,
  gr: Ground,
  at: ReturnType<typeof floorOf>,
  b: Box,
  owned: Cleared,
): Generator<void, void, undefined> {
  const { land, bounds: e } = gr;
  const px = new Uint32Array(img.data.buffer);
  const mw = land.w * TILE;
  const mh = land.h * TILE;
  const beyond = pack(BEYOND);
  // The last colour packed: neighbouring pixels are mostly the same colour.
  let col: string = BEYOND;
  let n = beyond;
  for (let row = 0; row < b.h; row++, yield) {
    const y = b.y + row;
    const inY = y >= e.y && y < e.y + e.h;
    const ty = Math.floor(y / TILE);
    for (let k = 0; k < b.w; k++) {
      const x = b.x + k;
      if (!inY || x < e.x || x >= e.x + e.w) {
        px[row * b.w + k] = beyond;
        continue;
      }
      // Off the map both floors are the forest's; on it, whose the plot under the pixel is says which.
      const onMap = x >= 0 && y >= 0 && x < mw && y < mh;
      const c = at(x, y, onMap && !owned(land.plot[ty * land.w + Math.floor(x / TILE)] ?? -1));
      if (c !== col) {
        col = c;
        n = c === NOTHING ? 0 : pack(c);
      }
      px[row * b.w + k] = n;
    }
  }
  if (gr.sited) paintHedge(land, owned, gr.lane?.tiles, b, px, pack);
}

/**
 * What a land shows over its floor's pixels in a box, `g` already moved so that the land's corner is
 * at its 0, 0: flowers on the yard's own plots, on their own tiles, and what lies in the ground.
 */
function* onLand(g: Ctx, land: Land, b: Box, owned: Cleared): Generator<void, void, undefined> {
  const t = tilesUnder(land, b);
  g.save();
  g.beginPath();
  shapes(land).forEach((shape, n) => {
    if (owned(n)) for (const r of shape.rects) g.rect(r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE);
  });
  g.clip();
  flowers(g, land, t);
  g.restore();
  yield;
  yield* deposits(g, land, t);
}

/** What a land shows over its floor in a box (`onLand`), drawn on `g` whose corner is the box's: for a yard on its site, whose ground goes on round it. */
export function* landOver(g: Ctx, land: Land, b: Box, owned: Cleared): Generator<void, void, undefined> {
  g.save();
  try {
    g.translate(-b.x, -b.y);
    yield* onLand(g, land, b, owned);
  } finally {
    g.restore();
  }
}

/**
 * What a box of a land's ground shows: which of the plots under it are cleared (nothing else of the
 * yard changes its floor), by their places in the land's list, in order.
 */
export function keyOf(land: Land, b: Box, cleared: Cleared): string {
  const under: number[] = [];
  for (let ty = Math.max(0, Math.floor(b.y / TILE)); ty < Math.min(land.h, Math.ceil((b.y + b.h) / TILE)); ty++)
    for (let tx = Math.max(0, Math.floor(b.x / TILE)); tx < Math.min(land.w, Math.ceil((b.x + b.w) / TILE)); tx++) {
      const plot = land.plot[ty * land.w + tx] ?? -1;
      if (!under.includes(plot)) under.push(plot);
    }
  let key = "";
  for (const plot of under.toSorted((a, z) => a - z)) if (cleared(plot)) key += `${plot},`;
  return key;
}

/** Always make progress, even in a turn spent on the floor itself. The first draw
 * (and hence upload) must see the whole picture. A draw without a deadline finishes it. */
type Picture = (until?: number) => HTMLCanvasElement | null;
function picture(steps: Generator<void, HTMLCanvasElement, undefined>): Picture {
  let whole: HTMLCanvasElement | null = null;
  return (until) => {
    if (whole) return whole;
    for (;;) {
      const step = steps.next();
      if (step.done === true) return (whole = step.value);
      if (until !== undefined && performance.now() >= until) return null;
    }
  };
}

/** How wide a section of the ferns along the clearing's near edge is, in art pixels. */
const FERNS = 128;

// A branch or rock can reach a few pixels over its tile. Leave four pixels on
// every side, and pack the deposits of one square in a single immutable picture.
// The painter uploads a picture on its first use, so fill every cut before then.
const PAD = 4;
const CUT = TILE + 2 * PAD;
const BLOCK = 16;

interface DepositPic {
  readonly page: ReturnType<typeof groundCache.keep>;
  readonly read: Picture;
  readonly sx: number;
  readonly sy: number;
}

const depositPics = new WeakMap<Land, Map<number, DepositPic>>();

interface Deposit {
  x: number;
  y: number;
  kind: Lying;
  sx: number;
  sy: number;
}

function* paintCuts(
  land: Land,
  { c, g }: ReturnType<typeof makeCanvas>,
  tiles: Deposit[],
): Generator<void, HTMLCanvasElement, undefined> {
  for (const { x, y, kind, sx, sy } of tiles) {
    g.setTransform(1, 0, 0, 1, sx + PAD - x * TILE, sy + PAD - y * TILE);
    lie(g, kind, x, y);
    if (isSeam(land, y * land.w + x)) seamStakes(g, x, y);
    yield;
  }
  return c;
}

function paintBlock(land: Land, pics: Map<number, DepositPic>, tx: number, ty: number): void {
  const x0 = tx - (tx % BLOCK);
  const y0 = ty - (ty % BLOCK);
  const tiles: Deposit[] = [];
  for (let y = y0; y < Math.min(y0 + BLOCK, land.h); y++)
    for (let x = x0; x < Math.min(x0 + BLOCK, land.w); x++) {
      const kind = rawAt(land, y * land.w + x);
      if (kind) tiles.push({ x, y, kind, sx: 0, sy: 0 });
    }

  const cols = Math.ceil(Math.sqrt(tiles.length));
  const canvas = makeCanvas(cols * CUT, Math.ceil(tiles.length / cols) * CUT);
  const { c } = canvas;
  const read = picture(paintCuts(land, canvas, tiles));
  const indices = tiles.map(({ x, y }) => y * land.w + x);
  const page = groundCache.keep(c.width * c.height * 4, () => {
    for (const i of indices) pics.delete(i);
    c.width = 0;
  });
  for (const [k, tile] of tiles.entries()) {
    tile.sx = (k % cols) * CUT;
    tile.sy = Math.floor(k / cols) * CUT;
    pics.set(tile.y * land.w + tile.x, { read, sx: tile.sx, sy: tile.sy, page });
  }
}

/** What stands on a land's floor, drawn a picture at a time over a view (`Ground.drawThings`), clipped to the ground's bounds: no flower on its lane. */
function thingsOn(land: Land, e: Box, ranks: readonly Trunk[], lane: () => Lane | null): Ground["drawThings"] {
  const lying = depositPics.get(land) ?? new Map<number, DepositPic>();
  depositPics.set(land, lying);
  const ferns: Box = { x: e.x, y: land.h * TILE - 12, w: e.w, h: 70 };
  const pictures = new Map<Trunk | number, Picture>();
  return (p, view, owned, until) => {
    const lay = (c: HTMLCanvasElement, x: number, y: number, sx = 0, sy = 0, w = c.width, h = c.height): void => {
      const [x0, y0] = [Math.max(x, e.x, view.x), Math.max(y, e.y, view.y)];
      const [x1, y1] = [Math.min(x + w, e.x + e.w, view.x + view.w), Math.min(y + h, e.y + e.h, view.y + view.h)];
      if (x1 > x0 && y1 > y0) p.part(c, sx + x0 - x, sy + y0 - y, x1 - x0, y1 - y0, x0 - view.x, y0 - view.y);
    };
    const t = tilesUnder(land, view);
    if (FLOWER_PICS.length === 0) FLOWER_PICS.push(...FLOWERS.map((rows) => bitmap(rows, PAL)));
    const worn = lane()?.tiles;
    for (let ty = t.ty0; ty <= t.ty1; ty++)
      for (let tx = t.tx0; tx <= t.tx1; tx++) {
        const i = ty * land.w + tx;
        if (
          worn?.[i] === 1 ||
          !owned(land.plot[i] ?? -1) ||
          rawAt(land, i) ||
          land.water[i] ||
          (land.tree[i] ?? -1) >= 0 ||
          hash(tx, ty, 97) < 0.86
        )
          continue;
        if (Math.hypot(tx - land.depot[0], ty - land.depot[1]) < 6) continue;
        const pic = FLOWER_PICS[Math.floor(hash(tx, ty, 98) * FLOWER_PICS.length)];
        if (pic) lay(pic, tx * TILE + 3 + Math.floor(hash(tx, ty, 99) * 8), ty * TILE + 5);
      }
    for (let ty = t.ty0; ty <= t.ty1; ty++)
      for (let tx = t.tx0; tx <= t.tx1; tx++) {
        const i = ty * land.w + tx;
        const d = rawAt(land, i);
        // What lies on the lane's tiles is worn away by it: the floor's patch stays at its edges.
        if (!d || worn?.[i] === 1) continue;
        let pic = lying.get(i);
        if (pic === undefined) {
          paintBlock(land, lying, tx, ty);
          pic = lying.get(i);
        }
        if (pic) {
          pic.page.touch();
          const c = pic.read(until);
          if (!c) return false;
          lay(c, tx * TILE - PAD, ty * TILE - PAD, pic.sx, pic.sy, CUT, CUT);
        }
      }
    for (const r of ranks) {
      if (!meets(r, view)) continue;
      let read = pictures.get(r);
      if (!read) {
        read = picture(painted(r.w, r.h, trunkPixel(r.hw, r.h, r.seed, r.dim)));
        pictures.set(r, read);
      }
      const pic = read(until);
      if (!pic) return false;
      lay(pic, r.x, r.y);
    }
    // The ferns in sections, each made when first in view: a land however wide never asks the card for a picture wider than its atlas.
    const [s0, s1] = [Math.floor((view.x - ferns.x) / FERNS), (view.x + view.w - ferns.x) / FERNS];
    for (let s = Math.max(0, s0); meets(ferns, view) && s < Math.min(s1, ferns.w / FERNS); s++) {
      let read = pictures.get(s);
      if (!read) {
        read = picture(nearFerns(ferns.w, ferns.h, s * FERNS, Math.min(FERNS, ferns.w - s * FERNS)));
        pictures.set(s, read);
      }
      const pic = read(until);
      if (!pic) return false;
      lay(pic, ferns.x + s * FERNS, ferns.y);
    }
    return true;
  };
}

/** The full backing size, known as soon as the yard is read, before its art is made. */
export function groundBounds(land: Land, sited = false): Box {
  return sited
    ? { x: 0, y: 0, w: land.w * TILE, h: land.h * TILE }
    : { x: -MARGIN.l, y: -MARGIN.t, w: land.w * TILE + MARGIN.l + MARGIN.r, h: land.h * TILE + MARGIN.t + MARGIN.b };
}

/**
 * The ground of a land, to be painted a box at a time: the source of a yard alone, the forest round it;
 * or, `sited`, of a yard on its site with the country drawn round it, its land alone, to its edge, as a
 * neighbour's is drawn (`kept-yards.ts`).
 */
export function makeGround(land: Land, sited = false): Ground {
  const at = floorOf(land, undefined, true, sited, () => gr.lane);
  const ranks = trunks(land);
  const bounds = groundBounds(land, sited);
  const gr: Ground = {
    land,
    bounds,
    sited,
    lane: null,
    // The floor alone. The painter lays what stands on it (`drawThings`) over the finished pixels.
    *painting(g, b, owned) {
      const img = g.createImageData(b.w, b.h);
      yield* floorPixels(img, gr, at, b, owned);
      g.putImageData(img, 0, 0);
    },
    drawThings: thingsOn(land, bounds, ranks, () => gr.lane),
    colour(x, y) {
      const e = bounds;
      return x < e.x || y < e.y || x >= e.x + e.w || y >= e.y + e.h ? null : at(x, y, false);
    },
    key: (b, cleared) => keyOf(land, b, cleared),
    rough(tx, ty, cleared) {
      if (tx < 0 || ty < 0 || tx >= land.w || ty >= land.h) return ROUGH.margin;
      const i = ty * land.w + tx;
      if (land.water[i] === 1) return ROUGH.water;
      if (gr.lane?.tiles[i] === 1) return EARTH[1];
      const patch = patchAt(land, i);
      if (patch) return patchOf(patch, false, 0.5, 0.5, tx * TILE, ty * TILE, ty * TILE);
      return cleared(land.plot[i] ?? -1) ? ROUGH.cleared : sited ? NOTHING : ROUGH.wild;
    },
  };
  return gr;
}

/** Draws water glints over row-indexed `tiles`/`rows` within `[tx0..tx1] × [ty0..ty1]`. */
export function glintsIn(
  g: Pen,
  land: Land,
  tiles: Int32Array,
  rows: Int32Array,
  tx0: number,
  ty0: number,
  tx1: number,
  ty1: number,
  cx: number,
  cy: number,
  t: number,
): void {
  const W = land.w;
  for (let k = rows[ty0] ?? 0, end = rows[ty1 + 1] ?? 0; k < end; k++) {
    const i = tiles[k] ?? 0;
    const tx = i % W;
    if (tx < tx0 || tx > tx1) continue;
    const ty = (i - tx) / W;
    glint(g, land, tx, ty, tx * TILE - cx, ty * TILE - cy, t);
  }
}

/** A patch of water's glints for one moment: a few short bright dashes that drift with the stream. */
export function glint(g: Pen, land: Land, tx: number, ty: number, sx: number, sy: number, t: number): void {
  if (land.water[ty * land.w + tx] !== 1) return;
  const k = hash(tx, ty, 54);
  const phase = (t * 0.35 + k * 7) % 1;
  if (k < 0.45 || phase > 0.6) return;
  const x = sx + 2 + Math.floor(hash(tx, ty, 55) * 9);
  const y = sy + 2 + Math.floor(((k * 31 + t * 5) % 1) * 12);
  g.rect(x, y, phase < 0.3 ? 3 : 2, 1, phase < 0.15 ? WATER[3] : WATER[2]);
}

/** A pixel of the stream: deep in the middle, lighter at its banks, a stepping stone where it is forded. */
function waterAt(
  forded: boolean,
  x: number,
  y: number,
  jx: number,
  jy: number,
  wet: (x: number, y: number) => boolean,
): string {
  const stone = forded ? steppingStone(x & 15, y & 15) : null;
  if (stone) return stone;
  if (!ringed(jx, jy, 3, wet)) return WATER[2];
  if (!ringed(jx, jy, 8, wet)) return WATER[1];
  return (y & 3) === 0 && hash(x >> 2, y, 52) > 0.86 ? WATER[1] : WATER[0];
}

/** Three flat stones across a forded tile, corner to corner, each lit on its top left and dark on its foot: a pixel of one, or null. */
function steppingStone(x: number, y: number): string | null {
  for (const [cx, cy] of [
    [3, 4],
    [8, 8],
    [13, 12],
  ] as const) {
    const dx = x - cx;
    const dy = y - cy;
    if (dx * dx * 0.6 + dy * dy > 4.5) continue;
    if (dy >= 1.5) return STONE[0];
    return dx + dy <= -2 ? STONE[2] : STONE[1];
  }
  return null;
}

/** The colour the view is cleared to before the floor is drawn. */
export const BEYOND = DEEP[0];
export const SHADE = SKY[0];
