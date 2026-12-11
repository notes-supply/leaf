/**
 * A town's mark on the map while a loading dock picks where to send (`country/pick.ts`): the map's own sign (`gateSign`,
 * a paper board edged in bark, the small roof and the name in the yard's letters) with what the dock needs at a glance
 * under the name: a cart and its time there and back, and the goods the town's order wants, each as its picture. Lit
 * (pointed at, or picked), its edge is gold and its paper paler. One picture a town and look, made once.
 */
import type { Item } from "@sequoia-leaf/factory";
import { BARK, GOLD, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, R } from "@sequoia-leaf/kit/pix.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { makeItems } from "./items.ts";
import { CLAY, PAL } from "./pal.ts";

/** A cart from the side, as small as a good's picture: its bark box with a dark rim, the shaft ahead, two wheels. */
const CART = [".kkkkkk..", ".knnnnk..", ".kBBBBkkk", "kkkkkkkk.", ".ksk.ksk.", "..k...k.."];

const kept: { cart: HTMLCanvasElement | null; items: ((k: Item) => HTMLCanvasElement) | null } = {
  cart: null,
  items: null,
};
const made = new Map<string, HTMLCanvasElement>();
/** Pixels from one good's picture to the next: its own nine and two between. */
const GOOD = 11;

/** What a mark shows: the town's name, a cart's time there and back as words, and the goods its order wants. */
export interface MarkSays {
  readonly name: string;
  readonly time: string;
  readonly wants: readonly Item[];
}

/** The mark's board (no post: the Map's labels stand it on theirs, `names`), lit or not; `name` alone, its name. */
export function townMark(m: MarkSays, lit: boolean, name = false): HTMLCanvasElement {
  const key = `${m.name}\u0000${m.time}\u0000${m.wants.join(",")}\u0000${lit ? 1 : 0}${name ? 1 : 0}`;
  const had = made.get(key);
  if (had) return had;
  const cart = (kept.cart ??= bitmap(CART, PAL));
  const items = (kept.items ??= makeItems());
  const probe = makeCanvas(4, 4).g;
  const goods = m.wants.length * GOOD - 2;
  const named = widthOf(probe, m.name, 1) + 14;
  const w = name ? named : Math.max(named, widthOf(probe, m.time, 1) + 18, goods + 6);
  const h = name ? 13 : m.wants.length > 0 ? 35 : 24;
  const { c, g } = makeCanvas(w, h);
  R(g, 0, 0, w, h, lit ? GOLD[2] : BARK[1]);
  R(g, 1, 1, w - 2, h - 2, lit ? GOLD[0] : PAPER[1]);
  R(g, 2, 2, w - 4, h - 4, lit ? PAPER[2] : PAPER[1]);
  R(g, 1, h - 2, w - 2, 1, lit ? GOLD[0] : PAPER[0]);
  // The sign's small roof over a door, by the name.
  R(g, 4, 3, 1, 1, CLAY[1]);
  R(g, 3, 4, 3, 1, CLAY[1]);
  R(g, 2, 5, 5, 1, CLAY[2]);
  R(g, 3, 6, 3, 3, BARK[2]);
  R(g, 4, 7, 1, 2, BARK[0]);
  write(g, m.name, 10, 2, { px: 1, colour: INK, shadow: false });
  if (name) {
    made.set(key, c);
    return c;
  }
  g.drawImage(cart, 2, 15);
  write(g, m.time, 14, 13, { px: 1, colour: INK, shadow: false });
  m.wants.forEach((k, n) => g.drawImage(items(k), 3 + n * GOOD, 24));
  made.set(key, c);
  return c;
}
