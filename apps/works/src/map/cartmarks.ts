/**
 * The trap far out (`map/markers.ts` draws it): how it shows itself the way it goes, as the near trap
 * does, on the old country's far rungs.
 */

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
