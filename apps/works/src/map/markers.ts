import type { Yard } from "@sequoia-leaf/factory";
/**
 * You, your trap and the people about at the country's far rungs (`far.ts`): small pictures in the
 * Works' hand at a fixed size in the page's own scale (twice the words' pixels, `plates.ts`), about two
 * lines of the interface's text tall on a phone as on a large screen, that do not shrink with the
 * ground. You on foot are a figure in coral and the people the country's room says you hear
 * (`crowd.ts`) figures in gold, on foot or driving, each with a nose of ink the way they face. A cart is
 * the near cart's own side brought down (`art/cart.ts`): the pony ahead, its head up, the flat cart
 * behind it on its wheel, facing the way it goes (east or west, the side it shows near): your trap
 * with you up on it while you drive, a goods cart on its route (`carts/`) with a pale crate on it
 * going out and none coming back. A yard alone keeps its own dots (`far.ts`).
 */
import { BARK, CORAL, CREAM, GOLD, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";

import { out } from "../figure/out.ts";
import { you } from "../figure/you.ts";
import { eachLamp } from "../lamps.ts";
import type { Layout } from "../layout.ts";
import { GLOW, glowRuns, LAMPLIGHT } from "./pixels.ts";

/** A figure's way (down, left, right, up) as a step across and down. */
const WAYS: readonly (readonly [number, number])[] = [
  [0, 1],
  [-1, 0],
  [1, 0],
  [0, -1],
];

/** A heading in radians from east as the nearest of eight ways. */
function eighth(head: number): readonly [number, number] {
  const a = Math.round(head / (Math.PI / 4)) * (Math.PI / 4);
  return [Math.round(Math.cos(a)), Math.round(Math.sin(a))];
}

/** The markers' small pictures, a letter a pixel: `k` ink, `w` cream (a face), `c` its coat (a crate's on a cart), `h` the pony, `b` wood, `B` dark wood, `.` nothing. */
const FIGURE = [
  "..kkk..",
  ".kwwwk.",
  ".kwwwk.",
  "..kkk..",
  ".kccck.",
  "kccccck",
  ".kccck.",
  ".kk.kk.",
  ".kk.kk.",
] as const;

/** The way a cart shows itself far out, as the near cart does (`art/cart.ts`): its side going east or west, its front coming south, its back going north. */
export type Way = "east" | "west" | "south" | "north";

/** The way a cart going a way (radians from east, down the screen south) shows: its front or back within an eighth of straight south or north, else its side. */
export function wayOf(head: number): Way {
  const [dx, dy] = eighth(head);
  if (dx === 0) return dy > 0 ? "south" : "north";
  return dx < 0 ? "west" : "east";
}

/** A cart's pictures, each way it shows, with what rides on it (`load`: on its side, its front and its back). */
interface Cart {
  readonly pictures: Readonly<Record<Way, readonly string[]>>;
}

const mirrored = (rows: readonly string[]): readonly string[] => rows.map((r) => r.split("").toReversed().join(""));

/**
 * The pony and the cart behind it, as the near cart's (`art/cart.ts`), what rides on it in `load`:
 * from its side facing east (its bed rows 2 to 4, its wheel below, the pony ahead with its head up);
 * coming south (the cart above, a wheel each side, the pony's head before it); going north (the pony's
 * back and ears beyond, the cart's back board and wheels nearest).
 */
function pony(load: {
  readonly side: readonly [string, string];
  readonly front: readonly [string, string];
  readonly back: string;
}): Cart {
  const east = [
    `${load.side[0]}.........`,
    `${load.side[1]}......kk.`,
    "kkkkkkk.kkkkhhk",
    "kbbbbbkkkhhhhk.",
    "kkkkkkk.khhhk..",
    "..kBk....k.k...",
    "...k.....k.k...",
  ];
  const south = [
    load.front[0],
    load.front[1],
    ".kkkkkkkkk.",
    "kBkbbbbbkBk",
    "kBkkhkhkkBk",
    ".k.khhhk.k.",
    "...khhhk...",
    "....khk....",
    "....kkk....",
  ];
  const north = [
    "....k.k....",
    "....khk....",
    "...khhhk...",
    "..khhhhhk..",
    "..khhmhhk..",
    ".kkkkkkkkk.",
    load.back,
    "kBkbbbbbkBk",
    ".k.kkkkk.k.",
  ];
  return { pictures: { east, west: mirrored(east), south, north } };
}
/** Your trap with you up on it, and standing empty. */
const TRAP = pony({ side: [".kkk..", "kwwwk."], front: ["....kkk....", "...kwwwk..."], back: "kBkkwwwkkBk" });
const TRAP_EMPTY = pony({ side: ["......", "......"], front: ["...........", "..........."], back: "kBkbbbbbkBk" });
/** A goods cart going out with a crate on it, and coming back empty. */
const GOODS = pony({ side: [".kkkk.", ".kcck."], front: ["..kkkkkkk..", "..kccccck.."], back: "kBkccccckBk" });
const GOODS_EMPTY = TRAP_EMPTY;

/** The end of another cart's bed, behind a cart where carts crowd (`cartGroups`). */
const BED_END = ["kkkkkkk", "kBBBBBk", "kkkkkkk"] as const;
/**
 * Each way a cart shows: its picture's size, where its bed's middle lies from the picture's middle,
 * and the step back to each bed-end behind it (in the marker's pixels): back and up going east or
 * west, up and aside coming south, down and aside going north.
 */
const LIES: Readonly<
  Record<
    Way,
    {
      readonly w: number;
      readonly h: number;
      readonly bed: readonly [number, number];
      readonly step: readonly [number, number];
    }
  >
> = {
  east: { w: 15, h: 7, bed: [-4, 0], step: [-2, -1] },
  west: { w: 15, h: 7, bed: [4, 0], step: [2, -1] },
  south: { w: 11, h: 9, bed: [0, -2], step: [1, -2] },
  north: { w: 11, h: 9, bed: [0, 2], step: [1, 2] },
};

/** A goods cart's picture, loaded or not, going a way (radians from east). */
export const goodsCart = (loaded: boolean, head: number): readonly string[] =>
  (loaded ? GOODS : GOODS_EMPTY).pictures[wayOf(head)];

/** Pixels of the page's words (`plates.ts`) to a pixel of a marker: so it stands about two lines of the interface's text tall, as large on a phone as on a large screen. */
const MARKER_PX = 2;

/**
 * A marker, its middle at `at`, `u` screen pixels to a pixel of the page's words: its picture's rows
 * in `coat` for its `c`, a nose of ink the way it goes, and faded by `alpha`.
 */
function marker(
  g: Pen,
  at: { x: number; y: number },
  u: number,
  rows: readonly string[],
  coat: string,
  way: readonly [number, number] | null,
  alpha = 1,
): void {
  const p = u * MARKER_PX;
  const [w, h] = [Math.max(...rows.map((r) => r.length)), rows.length];
  const [x0, y0] = [Math.round(at.x - (w * p) / 2), Math.round(at.y - (h * p) / 2)];
  const paints: Readonly<Record<string, string>> = { k: INK, w: CREAM, c: coat, h: PAPER[1], b: BARK[3], B: BARK[1] };
  rows.forEach((letters, j) => {
    for (let i = 0; i < letters.length; i++) {
      const col = paints[letters[i] ?? "."];
      if (col !== undefined) g.rect(x0 + i * p, y0 + j * p, p, p, col, alpha);
    }
  });
  if (way === null) return;
  // The nose: two of the marker's pixels square of ink, just past its edge the way it goes.
  const [nx, ny] = [at.x + way[0] * (w / 2 + 1.5) * p, at.y + way[1] * (h / 2 + 1.5) * p];
  g.rect(Math.round(nx - p), Math.round(ny - p), 2 * p, 2 * p, INK, alpha);
}

/** The markers over the map, the yard's corner at (`dx`, `dy`) on the picture, `k` of its pixels to one of the page's, `u` screen pixels to a pixel of the page's words: the carts and the people, then the map's names (`names`), then your trap and you. */
export function countryMarkers(g: Pen, dx: number, dy: number, k: number, u: number, names: () => void): void {
  const on = (x: number, y: number): { x: number; y: number } => ({
    x: Math.round(dx + x * k),
    y: Math.round(dy + y * k),
  });
  markCrowd(g, on, u, out()?.crowd.seen() ?? []);
  // Names win: the map's plates over the carts and the people, your trap and you over the plates.
  names();
  const abroad = out()?.abroad;
  const trap = abroad?.trap ?? null;
  const driving = abroad?.phase === "riding" && trap !== null;
  // Where each is drawn this frame (between its last two steps), through the one rounding the view's corner is on.
  if (trap !== null)
    marker(g, on(trap.drawX, trap.drawY), u, (driving ? TRAP : TRAP_EMPTY).pictures[wayOf(trap.head)], GOLD[2], null);
  const c = you();
  if (c === null || driving) return;
  marker(g, on(c.drawX, c.drawY), u, FIGURE, CORAL, WAYS[c.way] ?? null);
}

/** Someone heard in the country, as the far rungs mark them: where (the page's pixels), the way they face (radians from east) and how much of them shows. */
export interface Heard {
  readonly x: number;
  readonly y: number;
  readonly head: number;
  readonly alpha: number;
}

/** The goods carts, then over them the people heard in the country (`heard`, `crowd.ts`), each a figure in gold nosed the way they face (`on` puts a place of the page on the screen). */
export function markCrowd(
  g: Pen,
  on: (x: number, y: number) => { x: number; y: number },
  u: number,
  heard: readonly Heard[],
): void {
  const at = heard.map((f) => on(f.x, f.y));
  cartMarkers(g, on, u, at);
  heard.forEach((f, k) => marker(g, at[k] ?? on(f.x, f.y), u, FIGURE, GOLD[2], eighth(f.head), f.alpha));
}

/**
 * The goods carts on their routes at the far rungs (`carts/`), under the people: loaded going out,
 * empty coming back. Never one over another or over a person: where carts crowd (a town's mouth, a
 * road at the busiest hour) they are drawn as one, stacked (`cartGroups`).
 */
function cartMarkers(
  g: Pen,
  on: (x: number, y: number) => { x: number; y: number },
  u: number,
  people: readonly { x: number; y: number }[],
): void {
  const carts = out()?.carts.marked() ?? [];
  const at = carts.map((c) => on(c.x, c.y));
  const p = u * MARKER_PX;
  const way = (k: number): Way => wayOf(carts[k]?.head ?? 0);
  const room = (k: number): Rect[] => stackBoxes(at[k] ?? { x: 0, y: 0 }, way(k), p);
  for (const { lead, count } of cartGroups(at, people, room, { w: 7 * p, h: 9 * p })) {
    const c = carts[lead];
    const here = at[lead];
    if (c === undefined || here === undefined) continue;
    // A crowd of carts: the ends of one or two more carts' beds behind this one's, a step back and up each.
    const [, ...ends] = stackBoxes(here, way(lead), p, Math.min(2, count - 1));
    for (const end of ends.toReversed()) marker(g, end, u, BED_END, INK, null);
    marker(g, here, u, goodsCart(c.loaded, c.head), PAPER[0], null);
  }
}

/** A box on the screen: its middle and its size. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Whether two boxes overlap. */
const overlap = (a: Rect, b: Rect): boolean =>
  Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;
const overlapAny = (a: readonly Rect[], b: readonly Rect[]): boolean => a.some((r) => b.some((q) => overlap(r, q)));

/**
 * What a cart drawn at `at` (its middle on the screen), showing itself a way (`wayOf`), stands in at
 * `p` screen pixels a marker pixel: its own picture, then the ends of the beds of the one or two carts
 * a crowd draws behind it (`extra` of them), each a step further back (`LIES`).
 */
export function stackBoxes(at: { x: number; y: number }, way: Way, p: number, extra = 2): Rect[] {
  const lie = LIES[way];
  const boxes: Rect[] = [{ x: at.x, y: at.y, w: lie.w * p, h: lie.h * p }];
  for (let k = 1; k <= extra; k++)
    boxes.push({
      x: at.x + (lie.bed[0] + lie.step[0] * k) * p,
      y: at.y + (lie.bed[1] + lie.step[1] * k) * p,
      w: BED_END[0].length * p,
      h: BED_END.length * p,
    });
  return boxes;
}

/** A cart group drawn as one: its nearest cart (by its place in the list) and how many it stands for. */
export interface CartGroup {
  readonly lead: number;
  readonly count: number;
}

/**
 * Where carts are drawn at the far rungs (the nearest you first), by what each would stand in drawn
 * as a crowd's lead (`room`: its picture and the bed-ends of two more behind it, `stackBoxes`) and by
 * the people's middles (`person`, their size): a cart is drawn alone where that room meets no person's
 * and no room of a cart drawn already; one whose room meets a drawn cart's joins it, so a crowd is
 * one marker, stacked, and no bed-end behind a lead is ever drawn over another cart. One that meets
 * only a person (people are drawn over carts, and none is hidden) joins the nearest stack instead, or,
 * with none, is drawn under the person.
 */
export function cartGroups(
  carts: readonly { x: number; y: number }[],
  people: readonly { x: number; y: number }[],
  room: (k: number) => readonly Rect[],
  person: { w: number; h: number },
): CartGroup[] {
  const groups: { lead: number; count: number; room: readonly Rect[] }[] = [];
  const under: number[] = [];
  const them = people.map((f) => [{ ...f, ...person }]);
  carts.forEach((_c, k) => {
    const mine = room(k);
    const near = groups.find((gr) => overlapAny(mine, gr.room));
    if (near !== undefined) near.count++;
    else if (them.some((f) => overlapAny(mine, f))) under.push(k);
    else groups.push({ lead: k, count: 1, room: mine });
  });
  for (const k of under) {
    const c = carts[k] ?? { x: 0, y: 0 };
    // The nearest stack, by its lead: the first of any as near.
    let nearest: { count: number } | undefined;
    let best = Infinity;
    for (const gr of groups) {
      const d = Math.hypot((carts[gr.lead]?.x ?? 0) - c.x, (carts[gr.lead]?.y ?? 0) - c.y);
      if (d < best) [nearest, best] = [gr, d];
    }
    if (nearest === undefined) groups.push({ lead: k, count: 1, room: room(k) });
    else nearest.count++;
  }
  return groups.map(({ lead, count }) => ({ lead, count }));
}

/** The yard's own lamps' light over its plan, its corner at (`dx`, `dy`), `k` of the picture's pixels to one of the yard's: power's reach is not light. */
export function yardLamplight(g: Pen, y: Yard, L: Layout, dx: number, dy: number, k: number): void {
  const all = { x: 0, y: 0, w: y.land.w * 16, h: y.land.h * 16 };
  eachLamp(
    y,
    L,
    all,
    1,
    () => true,
    () => false,
    (l) => {
      if (l.reach) return;
      const [x, top] = [Math.round(dx + l.x * k), Math.round(dy + l.y * k)];
      glowRuns(l.r * k, (rx, ry, w, band) => g.rect(x + rx, top + ry, w, 1, LAMPLIGHT, (GLOW[band] ?? 0) * l.power));
    },
  );
}
