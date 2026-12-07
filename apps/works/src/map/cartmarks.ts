/**
 * The carts far out (`map/markers.ts` draws them): how each shows itself the way it goes, as the near
 * cart does (`art/cart.ts`), at the size its rung wants (`cartSizeAt`): the big marker at the Site rung,
 * where you drive among them; a small one at the Town rung, half as long, so traffic shows the roads
 * alive without covering the town, and none within a town's square there (`cartsShown`); none at the
 * Country rung. Where carts crowd they are drawn as one, stacked, never one over another or over a
 * person (`cartGroups`).
 */
import { rungOf } from "../zoom.ts";

/** A heading in radians from east as the nearest of eight ways. */
export function eighth(head: number): readonly [number, number] {
  const a = Math.round(head / (Math.PI / 4)) * (Math.PI / 4);
  return [Math.round(Math.cos(a)), Math.round(Math.sin(a))];
}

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
export const TRAP = pony({ side: [".kkk..", "kwwwk."], front: ["....kkk....", "...kwwwk..."], back: "kBkkwwwkkBk" });
export const TRAP_EMPTY = pony({
  side: ["......", "......"],
  front: ["...........", "..........."],
  back: "kBkbbbbbkBk",
});
/** A goods cart going out with a crate on it, and coming back empty. */
const GOODS = pony({ side: [".kkkk.", ".kcck."], front: ["..kkkkkkk..", "..kccccck.."], back: "kBkccccckBk" });
const GOODS_EMPTY = TRAP_EMPTY;

/** The end of another cart's bed, behind a cart where carts crowd (`cartGroups`): as large as the cart's, or the small one's. */
export const BED_END = ["kkkkkkk", "kBBBBBk", "kkkkkkk"] as const;
export const SMALL_BED_END = ["BBBB", "BBBB"] as const;
/**
 * Each way a cart shows: its picture's size, where its bed's middle lies from the picture's middle,
 * and the step back to each bed-end behind it (in the marker's pixels): back and up going east or
 * west, up and aside coming south, down and aside going north.
 */
interface Lie {
  readonly w: number;
  readonly h: number;
  readonly bed: readonly [number, number];
  readonly step: readonly [number, number];
}
const LIES: Readonly<Record<CartSize, Readonly<Record<Way, Lie>>>> = {
  big: {
    east: { w: 15, h: 7, bed: [-4, 0], step: [-2, -1] },
    west: { w: 15, h: 7, bed: [4, 0], step: [2, -1] },
    south: { w: 11, h: 9, bed: [0, -2], step: [1, -2] },
    north: { w: 11, h: 9, bed: [0, 2], step: [1, 2] },
  },
  small: {
    east: { w: 8, h: 4, bed: [-2, 0], step: [-2, -1] },
    west: { w: 8, h: 4, bed: [2, 0], step: [2, -1] },
    south: { w: 4, h: 5, bed: [0, -1], step: [1, -1] },
    north: { w: 4, h: 5, bed: [0, 1], step: [1, 1] },
  },
};

/**
 * A goods cart at the Town rung, where the big one is half a site long: a marker drawn for that size,
 * half as long, with no ink round it (at four of its pixels tall an outline would be most of it): the
 * cart's bed on its wheel and the pony ahead, a crate on the bed going out, none coming back; its side,
 * its front coming south (the pony's head before the bed), its back going north (the pony beyond).
 */
function smallPony(crate: boolean): Cart {
  const east = [`.${crate ? "cc" : ".."}....h`, "bbbbkhhh", "bbbb.hh.", ".k...k.k"];
  const south = [crate ? ".cc." : "....", "bbbb", "bhhb", ".hh.", ".kk."];
  const north = [".hh.", ".hh.", "bbbb", crate ? "bccb" : "bbbb", "k..k"];
  return { pictures: { east, west: mirrored(east), south, north } };
}
const SMALL_GOODS = smallPony(true);
const SMALL_EMPTY = smallPony(false);

/** How large a goods cart is drawn at a rung: the big marker you drive among, the small one a town is read past, or none. */
export type CartSize = "big" | "small";

/**
 * How large a goods cart is drawn with the land at `tilePx` screen pixels a tile (`zoom.ts`, `rungOf`):
 * the big marker at the Site rung, where you drive among them; the small one at the Town rung, where
 * the town is read and the roads should only show they are alive; none at the Country rung, where a
 * cart is a few tenths of a pixel and by the two-pixel rule has no picture (the roads show the routes).
 */
export function cartSizeAt(tilePx: number): CartSize | null {
  const rung = rungOf(tilePx);
  return rung === "country" ? null : rung === "town" ? "small" : "big";
}

/** A goods cart's picture, loaded or not, going a way (radians from east), at a size. */
export const goodsCart = (loaded: boolean, head: number, size: CartSize = "big"): readonly string[] =>
  (size === "small" ? (loaded ? SMALL_GOODS : SMALL_EMPTY) : loaded ? GOODS : GOODS_EMPTY).pictures[wayOf(head)];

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
 * a crowd draws behind it (`extra` of them), each a step further back (`LIES`), at a size.
 */
export function stackBoxes(
  at: { x: number; y: number },
  way: Way,
  p: number,
  extra = 2,
  size: CartSize = "big",
): Rect[] {
  const lie = LIES[size][way];
  const end = size === "small" ? SMALL_BED_END : BED_END;
  const boxes: Rect[] = [{ x: at.x, y: at.y, w: lie.w * p, h: lie.h * p }];
  for (let k = 1; k <= extra; k++)
    boxes.push({
      x: at.x + (lie.bed[0] + lie.step[0] * k) * p,
      y: at.y + (lie.bed[1] + lie.step[1] * k) * p,
      w: end[0].length * p,
      h: end.length * p,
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

/**
 * The carts drawn at a size (`cartSizeAt`), by their places on the screen: none where none is; at the
 * Town rung none within a town's square (`onSquare`, by a place of the page), so where carts crowd at a
 * town's mouth its square stays clear to read; at the Site rung all.
 */
export function cartsShown<C extends { readonly x: number; readonly y: number }>(
  carts: readonly C[],
  size: CartSize | null,
  onSquare: (x: number, y: number) => boolean,
): C[] {
  if (size === null) return [];
  return size === "small" ? carts.filter((c) => !onSquare(c.x, c.y)) : [...carts];
}
