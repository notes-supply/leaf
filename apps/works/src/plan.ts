/**
 * The yard as a plan: the whole land in one picture, a whole number of pixels to a tile, painted
 * straight from the yard's arrays. Ground the yard owns, plots for sale (dim) and land not for sale
 * (dark); what lies in the ground, quietly, in each thing's own colour; belts and tunnels as lines;
 * machines and gatherers as blocks by kind; the depot, and over the picture the cart stops and the
 * Studies as marks large enough to find.
 *
 * A line is the colour it was painted; unpainted, the colour of the thing it carries; empty, wood.
 * What a line carries is what was last seen on each of its tiles, handed on down the line to tiles
 * that have shown nothing yet, and forgotten a minute after it was last seen: so a line is one
 * colour along its length, not a dot for each thing on it.
 *
 * A plan's picture is kept in ordinary memory, with what it drew as one number for each tile, and
 * only the tiles whose number has changed are painted again: when the rules change the yard (`y.rev`, as the layout is kept), and once for each
 * second of the yard's clock for what the lines carry. It is used for the map (`ui/views.ts`), at
 * 3 pixels to a tile or 2 (`ui/mapprice.ts`), and for the two steps the camera goes furthest out to
 * (`far.ts`), at 8 and 4.
 */

import {
  ALL_ITEMS,
  ALL_KINDS,
  carries,
  FIXED,
  isDir,
  isRaw,
  type Item,
  itemName,
  type Land,
  LEAPFROG,
  LEN_MASK,
  LOOP_BIT,
  nextOf,
  NONE,
  OWN,
  plotState,
  redwoodAt,
  stepTile,
  tunnelOf,
  wayOut,
  waysOf,
  type Yard,
} from "@sequoia-leaf/factory";
import { BARK, CREAM, GOLD, GREEN, INK, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { armMark } from "./art/arm.ts";
import { armAt, PAINTS } from "./art/belts.ts";
import { pack } from "./art/ground.ts";
import { HUE } from "./art/hues.ts";
import { DARK, DEEP } from "./art/pal.ts";
import { WOODS } from "./art/woods.ts";
import { planOutlines } from "./borders.ts";
import { pageOf } from "./kinds/index.ts";
import { layoutRevision } from "./layout-revision.ts";
import { armsAt, type Layout } from "./layout.ts";
import type { PlanSheet } from "./map/plan-sheet.ts";
import type { Window } from "./map/plots.ts";

// ---------- colours ----------

/** One of a colour's three parts, as a number: red at 1, green at 3, blue at 5. */
const part = (hex: string, at: number): number => parseInt(hex.slice(at, at + 2), 16);

/** Two colours mixed: `t` of the way from the first to the second. */
function mix(a: string, b: string, t: number): string {
  const one = (at: number): string =>
    Math.round(part(a, at) + (part(b, at) - part(a, at)) * t)
      .toString(16)
      .padStart(2, "0");
  return `#${one(1)}${one(3)}${one(5)}`;
}

// The plan has seven bits for a line's colour. Goods can share a dye,
// and a catalogue entry must never spill into the tunnel flags.
const HUES = [...new Set(ALL_ITEMS.map((n) => HUE[itemName(n)]))];
const LINE_HUES = Uint8Array.from(ALL_ITEMS, (n) => 8 + HUES.indexOf(HUE[itemName(n)]));

/** Each kind's block, lit and in shade, by its number; nothing for the kinds drawn another way (what carries, the lamp of a pylon, the depot). */
const LOOKS = ALL_KINDS.map((k) => pageOf(k)?.map ?? null);
/** Each kind's lit middle on the map, where it has one (`KindPage.mapMid`). */
const MIDS = ALL_KINDS.map((k) => pageOf(k)?.mapMid ?? null);

/** How much of a thing's colour shows where it lies in the ground: quiet on the yard's own land, quieter beyond. */
const QUIET = [0.5, 0.34, 0.22] as const;
/** The things that lie in the ground, a raw each (a thing of step 0), in the tables' order. */
export const LYING: readonly Item[] = ALL_ITEMS.filter(isRaw);
/** What lies on a tile as the map keeps it in 4 bits: a thing's place among those that lie in the ground, from 1; 0 for nothing. */
const LIES_AT = Uint8Array.from(ALL_ITEMS, (n) => LYING.indexOf(n) + 1);
export const liesOf = (n: number): number => LIES_AT[n] ?? 0;
/**
 * A plan's ground in one light, by whose it is (the yard's, a plot for sale, land not for sale): the
 * ground, water and trunks, the line where land changes hands, and what lies in the ground.
 */
function lightOf(
  grounds: readonly string[],
  waters: readonly string[],
  trunks: readonly string[],
  edge: readonly number[] = [0.45, 0.45, 0.45],
) {
  return {
    grounds,
    waters,
    trunks,
    edges: grounds.map((g, of) => mix(g, INK, edge[of] ?? 0.45)),
    lies: grounds.map((g, of) => LYING.map((n) => mix(g, HUE[itemName(n)], QUIET[of] ?? 0.3))),
  };
}
/** At dusk, a yard alone: the yard's grass at dusk, a plot for sale dim, land not for sale dark. */
const AT_DUSK = lightOf(
  [mix(GREEN[1], SKY[0], 0.22), mix(GREEN[0], DEEP[1], 0.5), DEEP[0]],
  [WATER[1], WATER[0], mix(WATER[0], DEEP[0], 0.5)],
  [BARK[1], BARK[0], mix(BARK[0], DEEP[0], 0.5)],
);
/**
 * In daylight, as the country's map is, the scene laying the dusk over plan and country alike (`inDaylight`): a
 * yard's plan on its own ground's colours, its land not cleared the woods it is (the country's broad wood,
 * `WOODS`), not darker than the free plot beside it; the line round the yard's own land as it is, those between
 * plots for sale faint.
 */
const IN_DAYLIGHT = lightOf(
  [GREEN[2], WOODS[0], mix(WOODS[0], DEEP[1], 0.4)],
  [WATER[0], mix(WATER[0], WOODS[0], 0.3), mix(WATER[0], DEEP[2], 0.5)],
  [BARK[2], BARK[1], mix(BARK[1], DEEP[2], 0.5)],
  [0.45, 0.1, 0.25],
);
const light = { now: AT_DUSK };
/** Plans painted in daylight from here on: with the country, chosen as the page opens, before any plan is painted. */
export function paintInDaylight(): void {
  light.now = IN_DAYLIGHT;
}
/** Whether plans are painted in daylight, the dusk laid over them by the scene. */
export const inDaylight = (): boolean => light.now === IN_DAYLIGHT;
/** A belt's dark bed, and the wood of a line that carries nothing. */
const BED = mix(BARK[0], INK, 0.45);
const WOOD = BARK[2];
/**
 * A line's paint or, unpainted, what it carries, as the map keeps it in 7 bits (never both drawn): 0
 * for neither, a paint as itself (1 to 7), a thing as its colour in the palette from 8 on.
 */
export const lineField = (tint: number, load: number): number => (tint > 0 ? tint : (LINE_HUES[load] ?? 0));
/** The colour a line is drawn in, from its field: its paint's, else its thing's own, else wood. */
export const lineColour = (field: number): string =>
  field === 0 ? WOOD : field < 8 ? (PAINTS[field - 1]?.lit ?? WOOD) : (HUES[field - 8] ?? WOOD);
/** A thing's own colour on a plan. */
export const hueOf = (n: Item): string => HUE[itemName(n)];
/** The depot: its roof, lit and in shade, its planks, and the brass wheel on it. */
const ROOF = [SKY[3], SKY[2]] as const;
/** A mark on a piece in trouble. */
const ALARM = "#ff6b6b";

// ---------- what the plans are painted from, looked at once for all of them ----------

/** A thing a line was last seen carrying is forgotten after this many seconds of the yard's clock without it. */
const FORGET = 60;

/**
 * What every plan is painted from beside the yard's own arrays, by tile: the thing each tile that
 * carries was last seen carrying, and for how many seconds it has not been seen; whose the ground is
 * (0 the yard's, 1 for sale, 2 not for sale); where a plot's edge runs (a bit for the north side and
 * one for the west); which way a tunnel passes under (a bit for east to west, one for north to
 * south); and the tiles of the cart stops and the Studies.
 */
interface Seen {
  land: Land;
  yard: Yard | null;
  rev: number;
  /** The second of the yard's clock last looked at, and a count that moves whenever a plan may have to paint. */
  second: number;
  turn: number;
  carried: Uint8Array;
  age: Uint8Array;
  ground: Uint8Array;
  edge: Uint8Array;
  under: Uint8Array;
  spots: number[];
}
/** What each land's plans are painted from (`look`): a yard's own, never the page's, so your yard's plan and a neighbour's painted in one frame each keep theirs; let go with the land. */
const SEEN = new WeakMap<Land, Seen>();

/** Whose each tile's ground is, where the plots' edges run, where tunnels pass under, and where the stops and Studies stand. */
function lie(s: Seen, y: Yard): void {
  const { land } = y;
  const W = land.w;
  const of = land.plots.map((p) => (y.plots.includes(p.plot) ? 0 : plotState(y, p.plot).state === "for sale" ? 1 : 2));
  for (let i = 0; i < s.ground.length; i++) s.ground[i] = of[land.plot[i] ?? NONE] ?? 2;
  s.under.fill(0);
  s.spots.length = 0;
  for (let i = 0; i < s.ground.length; i++) {
    const x = i % W;
    const here = land.plot[i] ?? NONE;
    const mine = s.ground[i] === 0;
    // An edge where the land above or to the left is another plot, and not both the yard's.
    const north = i >= W && land.plot[i - W] !== here && !(mine && s.ground[i - W] === 0);
    const west = x > 0 && land.plot[i - 1] !== here && !(mine && s.ground[i - 1] === 0);
    s.edge[i] = (north ? 1 : 0) | (west ? 2 : 0);
    const k = y.kind[i] ?? NONE;
    if (pageOf(k)?.spot) s.spots.push(i);
    if (!carries(k)) s.carried[i] = NONE;
    if (tunnelOf(y, i) < 0) continue;
    const step = land.step[(y.dir[i] ?? 0) & 3] ?? 0;
    const way = Math.abs(step) === 1 ? 1 : 2;
    for (let n = 1, j = i + step; n <= (y.span[i] ?? 0) && j >= 0 && j < s.under.length; n++, j += step)
      s.under[j] = (s.under[j] ?? 0) | way;
  }
}

/** Hands what a tile was seen carrying on to a tile it hands to that has shown nothing yet. */
function hand(s: Seen, y: Yard, i: number, to: number): void {
  if (to < 0 || !carries(y.kind[to] ?? NONE) || s.carried[to] !== NONE) return;
  s.carried[to] = s.carried[i] ?? NONE;
  s.age[to] = s.age[i] ?? 0;
}

function markCarried(s: Seen, y: Yard, i: number): void {
  if (i < 0) return;
  const on = y.item[i] ?? NONE;
  if (on === NONE) return;
  s.carried[i] = on;
  s.age[i] = 0;
}

const tunnelEntryOf = (y: Yard, i: number): number =>
  i + (y.land.step[(y.dir[i] ?? 0) & 3] ?? 0) * ((y.span[i] ?? 0) - 1);

function recordWireItems(s: Seen, y: Yard, wire: NonNullable<Yard["wire"]>): void {
  const { segTiles, handSteps } = wire;
  for (let c = 0; c < segTiles.length; c++) markCarried(s, y, segTiles[c] ?? 0);
  for (let o = 0; o < handSteps.length; o++) {
    const i = stepTile(handSteps[o] ?? 0);
    if (!carries(y.kind[i] ?? NONE)) continue;
    markCarried(s, y, i);
    if ((y.span[i] ?? 0) < 0) markCarried(s, y, tunnelEntryOf(y, i));
  }
}

function propagateSegment(s: Seen, y: Yard, wire: NonNullable<Yard["wire"]>, node: number): void {
  const off = wire.segStart[node] ?? 0;
  const raw = wire.segLen[node] ?? 0;
  const len = raw & LEN_MASK;
  const tiles = wire.segTiles;
  for (let k = 0; k < len; k++) {
    const t = tiles[off + k] ?? 0;
    if (s.carried[t] === NONE) continue;
    const next = k + 1 < len ? (tiles[off + k + 1] ?? -1) : (raw & LOOP_BIT) !== 0 ? (tiles[off] ?? -1) : nextOf(y, t);
    hand(s, y, t, next);
  }
}

function propagateNode(s: Seen, y: Yard, i: number): void {
  const k = y.kind[i] ?? NONE;
  if (!carries(k) || pageOf(k)?.sorts) return;
  if ((y.span[i] ?? 0) < 0) {
    const mouth = tunnelEntryOf(y, i);
    if (mouth >= 0 && s.carried[mouth] !== NONE) hand(s, y, mouth, i);
    if (s.carried[i] !== NONE) hand(s, y, i, nextOf(y, i));
    return;
  }
  if (s.carried[i] === NONE) return;
  const ways = waysOf(k);
  if (ways > 0) for (let w = 0; w < ways; w++) hand(s, y, i, wayOut(y, i, w));
  else hand(s, y, i, nextOf(y, i));
}

function propagateWire(s: Seen, y: Yard, wire: NonNullable<Yard["wire"]>): void {
  const { handSteps, nodeOf, segCount } = wire;
  for (let o = handSteps.length - 1; o >= 0; o--) {
    const i = stepTile(handSteps[o] ?? 0);
    const node = nodeOf[i] ?? -1;
    if (node >= 0 && node < segCount) propagateSegment(s, y, wire, node);
    else propagateNode(s, y, i);
  }
}

/**
 * Looks at the yard for every plan: each time, what is on the tiles that carry; and when what stands
 * has changed (`rev`) or the yard's clock has reached another second, the slower things, after which
 * the plans compare what they drew with what there is.
 */
function look(y: Yard): Seen {
  const n = y.kind.length;
  const s = SEEN.get(y.land) ?? {
    land: y.land,
    yard: null,
    rev: -1,
    second: -1,
    turn: 0,
    carried: new Uint8Array(n).fill(NONE),
    age: new Uint8Array(n),
    ground: new Uint8Array(n),
    edge: new Uint8Array(n),
    under: new Uint8Array(n),
    spots: [],
  };
  SEEN.set(y.land, s);
  const wire = y.wire;
  if (wire) recordWireItems(s, y, wire);
  const second = Math.floor(y.tick / 10);
  const stands = s.rev !== layoutRevision(y) || s.yard !== y;
  if (!stands && s.second === second) return s;
  if (stands) lie(s, y);
  // A second of the yard's clock: what has not been seen for a minute is forgotten.
  if (s.second !== second)
    for (let i = 0; i < n; i++) {
      if (s.carried[i] === NONE) continue;
      const age = (s.age[i] ?? 0) + 1;
      if (age > FORGET) s.carried[i] = NONE;
      else s.age[i] = age;
    }
  // Down each line, from where things come: the plumbing lists each tile/segment after those it hands to.
  if (wire) propagateWire(s, y, wire);
  s.yard = y;
  s.rev = layoutRevision(y);
  s.second = second;
  s.turn++;
  return s;
}

/**
 * The thing the line through a tile was last seen carrying, or `NONE`: looked at as a plan looks
 * (`rev` is the yard's count of changes). A plan paints a line this colour.
 */
export const carriedAt = (y: Yard, i: number): number => look(y).carried[i] ?? NONE;

// ---------- a plan ----------

interface PlanTiles {
  /** Pixels to a tile. */
  readonly px: number;
  /** A yard on its site, the country round it: no plots' edges, and ground it has not bought left to the country (`CLEAR`). */
  readonly sited: boolean;
  /** What was drawn on each tile, as one number (`numberOf`); and the look it was last compared at. */
  drawn: Uint32Array;
  turn: number;
  land: Land | null;
  /** The window of the land's tiles the picture holds: the whole land, or a neighbour's owned plots far out (`map/yards.ts`). */
  window: Window | null;
  /** Counts each time any tile was painted, for whoever keeps a copy of the picture. */
  painted: number;
  /** The yard's look a painting was begun for (`look`'s turn; -1 for none), and the row of tiles it goes on from: one painted a share at a time (`paintPlan`, `until`). */
  goal: number;
  row: number;
}

export interface Plan extends PlanTiles {
  /** The picture: the land's tiles, `px` pixels each. */
  readonly c: HTMLCanvasElement;
  readonly g: Ctx;
  /** The marks for a cart stop and a Study, drawn over the picture. */
  readonly stop: HTMLCanvasElement;
  readonly study: HTMLCanvasElement;
}

const sameWindow = (a: Window | null, b: Window): boolean =>
  a !== null && a.x0 === b.x0 && a.y0 === b.y0 && a.w === b.w && a.h === b.h;

/** A mark large enough to find: a square for a cart stop, a diamond for a Study, each with a dark edge. */
function mark(px: number, diamond: boolean, lit: string, shade: string): HTMLCanvasElement {
  const half = Math.max(3, Math.floor(px / 2) + 2);
  const size = half * 2 + 3;
  const { c, g } = makeCanvas(size, size);
  const shape = (grow: number, col: string): void => {
    g.fillStyle = col;
    const r = half + grow;
    if (!diamond) g.fillRect(half + 1 - r, half + 1 - r, r * 2 + 1, r * 2 + 1);
    else
      for (let d = -r; d <= r; d++)
        g.fillRect(half + 1 - (r - Math.abs(d)), half + 1 + d, (r - Math.abs(d)) * 2 + 1, 1);
  };
  shape(1, INK);
  shape(0, shade);
  shape(-1, lit);
  shape(-half + 1, INK);
  return c;
}

/** What a plan has drawn on a tile it has not painted: no tile's number is all ones, so it differs from whatever there is. */
const UNPAINTED = 0xffffffff;
/** A sited plan's tile of ground not bought, with nothing on it, under it or in it, and dry: left clear for the country (no tile's number is this either). */
const CLEAR = 0xfffffffe;

function blankPlan(px: number, sited: boolean): PlanTiles {
  return {
    px,
    sited,
    drawn: new Uint32Array(0),
    turn: -1,
    land: null,
    window: null,
    painted: 0,
    goal: -1,
    row: 0,
  };
}

/** A plan sent straight to a sheet. Keep the pixels for edits and for restoring the sheet. */
export interface SheetPlan extends PlanTiles {
  readonly c: ImageData;
  readonly pen: TilePen;
  card: PlanSheet | null;
}

const images: { g?: Ctx } = {};

export function sheetPlan(px: number, land: Land, sited = true): SheetPlan {
  const c = (images.g ??= makeCanvas(1, 1).g).createImageData(land.w * px, land.h * px);
  return { ...blankPlan(px, sited), land, c, pen: pixelPen(c, 0), card: null };
}

export function planMarks(px: number): Pick<Plan, "stop" | "study"> {
  return { stop: mark(px, false, GOLD[2], GOLD[0]), study: mark(px, true, CREAM, SKY[4]) };
}

/** A plan at so many pixels to a tile, with nothing drawn on it yet. */
export function makePlan(px: number, sited = false): Plan {
  const p: Plan = {
    ...blankPlan(px, sited),
    ...makeCanvas(1, 1),
    ...planMarks(px),
  };
  // A browser may empty the picture and give it back (a phone, the page put away): nothing drawn is
  // on it then, and every tile is painted again as at first.
  scope().on(p.c, "contextrestored", () => {
    p.drawn.fill(UNPAINTED);
    p.turn = -1;
    p.goal = -1;
  });
  return p;
}

/** In the 5 bits a tile's number has for what stands on it: the mark that the kind is kept in the line's bits instead. */
const WIDE = 31;
/**
 * What stands on a tile, in its number. Its 5 bits hold the first 30 kinds; a later one is marked there (`WIDE`) and
 * kept in the line's 7 bits, which only what carries uses, so nothing that carries may be numbered so late
 * (`plan.test.ts` holds that).
 */
export const kindBits = (k: number): number => (k + 1 < WIDE ? (k + 1) << 10 : (WIDE << 10) | ((k & 127) << 23));
/** The kind a tile's number holds (`kindBits`); -1 for none. */
export function kindOf(n: number): number {
  const low = (n >> 10) & 31;
  return low === WIDE ? (n >> 23) & 127 : low - 1;
}

/**
 * A tile as one number: everything its picture is painted from. From the low bits: whose ground (2),
 * a plot's edges (2), water, a redwood, what lies in it (4, `liesOf`), what stands on it (5), a belt's
 * arms, an Arm's direction, a part of the depot or a piece's middle lit (8), a line's paint or what it carries (7,
 * `lineField`), a tunnel under it (2).
 */
function numberOf(s: Seen, y: Yard, L: Layout, i: number, depot: number, sited: boolean): number {
  const { land } = y;
  const k = y.kind[i] ?? NONE;
  const lies = land.deposit[i] ?? NONE;
  // On its site, ground not bought with nothing on it, under it, in it or wet is the country's.
  if (
    sited &&
    (s.ground[i] ?? 0) !== 0 &&
    k === NONE &&
    (s.under[i] ?? 0) === 0 &&
    liesOf(lies) === 0 &&
    land.water[i] === 0
  )
    return CLEAR;
  let n =
    (s.ground[i] ?? 0) |
    ((sited ? 0 : (s.edge[i] ?? 0)) << 2) |
    ((land.water[i] ?? 0) << 4) |
    ((redwoodAt(y, i) ? 1 : 0) << 5) |
    (liesOf(lies) << 6) |
    ((s.under[i] ?? 0) << 30);
  if (k === NONE) return n >>> 0;
  n |= kindBits(k);
  if (carries(k)) {
    const tint = y.tint[i] ?? 0;
    const load = s.carried[i] ?? NONE;
    // A kind the picture near does not draw yet has no arms in the layout: they are worked out here.
    n |= ((L.arms[i] || armsAt(y, i)) << 15) | (lineField(tint, load) << 23);
  } else if (FIXED[k] === 1) {
    const W = land.w;
    n |= ((i % W) - (depot % W) + 1 + (Math.floor(i / W) - Math.floor(depot / W) + 1) * 3) << 15;
  } else if (k === LEAPFROG) n |= (y.dir[i] ?? 0) << 15;
  else n |= midLit(y, i, k) << 15;
  return n >>> 0;
}

/** 1 where the piece on a tile has its middle lit on the map, on its own tile (`KindPage.mapMid`: a grower holding star crystals); else 0. */
const midLit = (y: Yard, i: number, k: number): number =>
  MIDS[k]?.lit(y, i) === true && (y.part[i] === 0 || y.part[i] === OWN) ? 1 : 0;

type TilePen = Pick<Ctx, "fillRect" | "fillStyle" | "clearRect">;

/** The same opaque, whole-pixel marks in a strip or a whole sheet. */
function pixelPen(image: ImageData, top: number) {
  const { width } = image;
  const pixels = new Uint32Array(image.data.buffer);
  function fill(x: number, y: number, w: number, h: number, col: number): void {
    for (let i = (y - top) * width + x; h > 0; h--, i += width) for (let j = i; j < i + w; j++) pixels[j] = col;
  }
  return {
    fillStyle: "",
    clearRect(x: number, y: number, w: number, h: number) {
      fill(x, y, w, h, 0);
    },
    fillRect(x: number, y: number, w: number, h: number) {
      fill(x, y, w, h, pack(this.fillStyle));
    },
    restart(row: number) {
      top = row;
      pixels.fill(0);
    },
  };
}

/** A first paint at a new scale touches every tile. Write them in strips instead
 * of submitting thousands of canvas operations in the frame that changes scale. */
function firstPaint(p: Plan, top: number) {
  const { width, height } = p.c;
  const image = p.g.createImageData(width, Math.min(16 * p.px, height - top));
  const pen = pixelPen(image, top);
  return {
    ...pen,
    // A tile left clear has not been painted on this fresh strip.
    clearRect() {},
    through(bottom: number, stop = false) {
      if (bottom <= top || (!stop && bottom < height && bottom < top + image.height)) return;
      p.g.putImageData(image, 0, top);
      top = bottom;
      if (top < height) pen.restart(top);
    },
  };
}

/** Paints one tile of a plan from its number, at its corner. */
function tile(g: TilePen, P: number, x: number, y: number, n: number): void {
  if (n === CLEAR) {
    g.clearRect(x, y, P, P);
    return;
  }
  const ground = n & 3;
  const edge = (n >> 2) & 3;
  const lies = (n >> 6) & 15;
  const kind = kindOf(n);
  const detail = (n >> 15) & 255;
  // A line's width and the ground left either side of it: 1 and 1 of 3 pixels, 2 and 1 of 4, 4 and 2 of 8;
  // at 2 (the map of a large land, `ui/mapprice.ts`), the whole tile, its bed no wider so as not to spill onto the next.
  // Nothing is drawn past a tile's own pixels: only the tiles that change are painted again.
  const m = Math.floor(P / 3);
  const t = P - m * 2;
  // A mark in a tile's middle (a tunnel under, a line's brass, a lamp, a lit machine): the line's width,
  // and one pixel at 2, so that what is round it still shows.
  const dot = t - 1 + Math.min(1, m);
  const c = light.now;
  g.fillStyle =
    (n >> 4) & 1
      ? (c.waters[ground] ?? DARK)
      : (n >> 5) & 1
        ? (c.trunks[ground] ?? DARK)
        : lies > 0
          ? (c.lies[ground]?.[lies - 1] ?? DARK)
          : (c.grounds[ground] ?? DARK);
  g.fillRect(x, y, P, P);
  g.fillStyle = c.edges[ground] ?? INK;
  if (edge & 1) g.fillRect(x, y, P, 1);
  if (edge & 2) g.fillRect(x, y, 1, P);
  if (kind < 0) {
    // A tunnel under open ground: a dark dot a tile, so the line reads on across.
    if (n >>> 30 === 0) return;
    g.fillStyle = BED;
    g.fillRect(x + m, y + m, dot, dot);
    return;
  }
  if (carries(kind)) {
    const line = lineColour((n >> 23) & 127);
    // The bed, a pixel wider than the line each side, and then the line: the middle, and an arm to each side it joins.
    for (let pass = 0; pass < 2; pass++) {
      const grow = pass === 0 ? Math.min(1, m) : 0;
      const a = m - grow;
      const wide = t + grow * 2;
      g.fillStyle = pass === 0 ? BED : line;
      g.fillRect(x + a, y + a, wide, wide);
      const east = armAt(detail, 0);
      const south = armAt(detail, 1);
      const west = armAt(detail, 2);
      const north = armAt(detail, 3);
      if (east === 1 || east === 2) g.fillRect(x + m + t, y + a, m, wide);
      if (south === 1 || south === 2) g.fillRect(x + a, y + m + t, wide, m);
      if (west === 1 || west === 2) g.fillRect(x, y + a, m, wide);
      if (north === 1 || north === 2) g.fillRect(x + a, y, wide, m);
    }
    // Brass where a line parts or meets, stone at a tunnel's mouth: as its kind marks it.
    const mid = pageOf(kind)?.mapMark;
    if (mid) {
      g.fillStyle = mid;
      g.fillRect(x + m, y + m, dot, dot);
    }
    return;
  }
  const lamp = pageOf(kind)?.mapLamp;
  if (lamp) {
    // A lamp: small, so that a row of them does not read as machines; its dark edge within its tile.
    g.fillStyle = INK;
    g.fillRect(x + m - Math.min(1, m), y + m - Math.min(1, m), t + Math.min(2, 2 * m), t + Math.min(2, 2 * m));
    g.fillStyle = lamp;
    g.fillRect(x + m, y + m, dot, dot);
    return;
  }
  if (FIXED[kind] === 1) {
    // Nine tiles as one building: its roof, darker along the foot, a dark edge all round, the brass wheel in the middle.
    const col = detail % 3;
    const row = Math.floor(detail / 3);
    g.fillStyle = row === 2 ? ROOF[1] : ROOF[0];
    g.fillRect(x, y, P, P);
    g.fillStyle = INK;
    if (col === 0) g.fillRect(x, y, 1, P);
    if (col === 2) g.fillRect(x + P - 1, y, 1, P);
    if (row === 0) g.fillRect(x, y, P, 1);
    if (row === 2) g.fillRect(x, y + P - 1, P, 1);
    if (detail === 4) {
      g.fillStyle = GOLD[1];
      g.fillRect(x, y, P, P);
    }
    return;
  }
  if (kind === LEAPFROG && isDir(detail)) {
    armMark(g, x, y, P, detail);
    return;
  }
  block(g, P, x, y, kind, detail === 1, dot);
}

/**
 * A piece's block on a tile of a plan: at 8 pixels with a dark edge, darker along its foot, and its
 * middle lit where its kind lights it (`MIDS`), `dot` pixels square (a tile's middle mark).
 */
function block(g: TilePen, P: number, x: number, y: number, kind: number, lit: boolean, dot: number): void {
  const colours = LOOKS[kind];
  if (!colours) return;
  // A block: at 8 pixels with a dark edge, and always darker along its foot, so that a row of them is told apart.
  const inset = P >= 8 ? 1 : 0;
  if (inset > 0) {
    g.fillStyle = INK;
    g.fillRect(x, y, P, P);
  }
  g.fillStyle = colours[0];
  g.fillRect(x + inset, y + inset, P - inset * 2, P - inset * 2);
  g.fillStyle = colours[1];
  const foot = P >= 8 ? 2 : 1;
  g.fillRect(x + inset, y + P - inset - foot, P - inset * 2, foot);
  const mid = MIDS[kind];
  if (!lit || !mid) return;
  const m = Math.floor(P / 3);
  g.fillStyle = mid.colour;
  g.fillRect(x + m, y + m, dot, dot);
}

/** Whether a plan is painted whole as the yard looks now. */
export const planShown = (p: Plan, y: Yard): boolean => p.turn === look(y).turn;

/**
 * Brings a plan up to date with the yard and gives its picture. `L` is the yard's layout (its
 * belts' arms) and `rev` its count of changes, as the layout is kept. Whatever the yard's size it
 * compares a number for each tile at most once a second, and paints only the tiles that differ. With a
 * window (`at`), the picture is that box of the land's tiles alone. Until `until` (the page's clock) at
 * most, a row of tiles at a time, going on next time from the row it reached; from the top again where
 * the yard changed meanwhile (`planShown` says once it is whole).
 */
export function paintPlan<P extends Plan | SheetPlan>(p: P, y: Yard, L: Layout, at?: Window, until = Infinity): P["c"] {
  const s = look(y);
  const { land } = y;
  const win = at ?? { x0: 0, y0: 0, w: land.w, h: land.h };
  if (p.turn === s.turn && p.land === land && sameWindow(p.window, win)) return p.c;
  const depot = land.depot[1] * land.w + land.depot[0];
  paintRows(p, land, win, s.turn, until, (i) => numberOf(s, y, L, i, depot, p.sited));
  return p.c;
}

/** The picture already on screen says exactly what is on each tile. Prepare
 * those same tiles at another scale without looking at the yard a second time.
 * A change since this pass is still checked by paintPlan before the draw. */
export function prepareScale(p: Plan | SheetPlan, shown: Plan | SheetPlan, until: number): void {
  if (!shown.land || !shown.window || shown.turn < 0 || p.sited !== shown.sited) return;
  if (p.land === shown.land && p.turn >= 0 && sameWindow(p.window, shown.window)) return;
  paintRows(p, shown.land, shown.window, shown.turn, until, (i) => shown.drawn[i] ?? CLEAR, true);
}

function paintRows(
  p: Plan | SheetPlan,
  land: Land,
  win: Window,
  turn: number,
  until: number,
  code: (i: number) => number,
  strips = until === Infinity,
) {
  // A new picture's tiles all differ from what there is (`UNPAINTED`).
  const fresh = p.land !== land || !sameWindow(p.window, win);
  if (fresh) {
    p.land = land;
    p.window = win;
    if ("g" in p) {
      p.c.width = win.w * p.px;
      p.c.height = win.h * p.px;
    }
    p.drawn = new Uint32Array(land.w * land.h).fill(UNPAINTED);
    p.turn = -1;
    p.goal = -1;
  }
  if (p.goal !== turn) [p.goal, p.row] = [turn, win.y0];
  const P = p.px;
  // A first pass remains a first pass across turns. If the yard changed
  // mid-paint, revisit the earlier rows with the usual per-tile comparisons.
  const blank = p.drawn[p.row * land.w + win.x0] === UNPAINTED;
  const strip = strips && blank && "g" in p ? firstPaint(p, (p.row - win.y0) * P) : null;
  const pen = strip ?? ("g" in p ? p.g : p.pen);
  const cleared = !("g" in p);
  const card = fresh || "g" in p ? null : p.card;
  let painted = false;
  for (let ty = p.row; ty < win.y0 + win.h; ty++) {
    if (ty > p.row && performance.now() >= until) {
      strip?.through((ty - win.y0) * P, true);
      p.row = ty;
      if (painted) p.painted++;
      return;
    }
    for (let tx = win.x0; tx < win.x0 + win.w; tx++) {
      const i = ty * land.w + tx;
      const now = code(i);
      const was = p.drawn[i];
      if (now === was) continue;
      p.drawn[i] = now;
      // New image data starts transparent. A later change to clear must erase the tile.
      if (cleared && was === UNPAINTED && now === CLEAR) continue;
      tile(pen, P, (tx - win.x0) * P, (ty - win.y0) * P, now);
      card?.changed(tx - win.x0, ty - win.y0);
      painted = true;
    }
    strip?.through((ty - win.y0 + 1) * P);
  }
  if (painted) p.painted++;
  p.turn = turn;
}

/**
 * What lies over a plan's picture laid with its corner at (`dx`, `dy`): the plot borders (`borders`,
 * and with them off the plot for sale numbered `lit`: `planOutlines`), a pale line round the depot, and the marks
 * large enough to find, a square on each cart stop and a diamond on each Study. The plan must have been painted.
 */
export function overPlan(
  g: Pen,
  p: Pick<Plan, "px" | "stop" | "study">,
  y: Yard,
  dx: number,
  dy: number,
  borders = false,
  view?: readonly [number, number],
  lit = -1,
): void {
  planOutlines(g, y, dx, dy, p.px, view, borders, lit);
  const W = y.land.w;
  // The depot: a pale line round its nine tiles.
  const [cx, cy] = y.land.depot;
  const size = p.px * 3 + 2;
  g.rect(dx + (cx - 1) * p.px - 1, dy + (cy - 1) * p.px - 1, size, 1, CREAM);
  g.rect(dx + (cx - 1) * p.px - 1, dy + (cy + 2) * p.px, size, 1, CREAM);
  g.rect(dx + (cx - 1) * p.px - 1, dy + (cy - 1) * p.px - 1, 1, size, CREAM);
  g.rect(dx + (cx + 2) * p.px, dy + (cy - 1) * p.px - 1, 1, size, CREAM);
  const s = SEEN.get(y.land);
  if (!s || s.spots.length === 0) return;
  for (const i of s.spots) {
    const pic = pageOf(y.kind[i] ?? NONE)?.spot === "study" ? p.study : p.stop;
    const half = (pic.width - p.px) / 2;
    g.pic(pic, dx + (i % W) * p.px - Math.floor(half), dy + Math.floor(i / W) * p.px - Math.floor(half));
  }
}

/** Cached alarm ring sprite per tile pixel size (`px`): 1 quad per alarmed tile instead of 8 rects. */
const alarms = new Map<number, HTMLCanvasElement>();
function alarmPic(px: number): HTMLCanvasElement {
  let c = alarms.get(px);
  if (c) return c;
  const wide = px >= 8 ? 2 : 1;
  const full = px + wide * 2 + 2;
  const made = makeCanvas(full, full);
  made.g.fillStyle = INK;
  made.g.fillRect(0, 0, full, full);
  made.g.fillStyle = ALARM;
  made.g.fillRect(1, 1, full - 2, full - 2);
  made.g.fillStyle = INK;
  made.g.fillRect(1 + wide, 1 + wide, px, px);
  made.g.clearRect(2 + wide, 2 + wide, Math.max(0, px - 2), Math.max(0, px - 2));
  alarms.set(px, (c = made.c));
  return c;
}

/**
 * The mark on a piece in trouble, over a plan laid at (`dx`, `dy`): a ring round its tile with a
 * dark edge, the piece still to be seen inside it, fading and coming back slowly with the screen's
 * clock (`t`, in seconds).
 */
export function alarm(g: Pen, px: number, tx: number, ty: number, dx: number, dy: number, t: number): void {
  if (typeof document === "undefined") return;
  const wide = px >= 8 ? 2 : 1;
  g.pic(alarmPic(px), dx + tx * px - wide - 1, dy + ty * px - wide - 1, 0.65 + 0.35 * Math.sin(t * 3));
}

/** The colour a kind's block is on a plan, for showing one that is about to be built; a line's wood for what carries. */
export const blockColour = (kind: number): string => LOOKS[kind]?.[0] ?? pageOf(kind)?.mapLamp ?? WOOD;
