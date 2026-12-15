/**
 * How a plot at an outpost is cleared, as the rules have it (`clearing.ts`, `kinds/house.ts`): its goods go by cart
 * from home into the outpost's house, which takes what the clearing still asks for and nothing else. The steps are one
 * set of words for the plot's card, the house's card (`ui/land.ts`, `kinds/house.ts`) and Fika's answer
 * (`guide/asks.ts`, a Show me on each); and what the house still asks for and what the carts bring it, for all three.
 * It reads only the yards it is handed: a kind's card imports it, so it imports nothing of the page's state.
 */
import { ALL_ITEMS, CART_HOLDS, isItem, type Item, ITEM_INFO, ringSize, type Yard } from "@sequoia-leaf/factory";
import type { Section } from "@sequoia-leaf/kit/face.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";

/** The way from home to the house, in order. */
export const WAY = [
  "Clear it on a plot at the outpost",
  "A cart dock there, facing the house or belted to it",
  "A loading dock at home, the goods belted in",
  "Its Send to…: the outpost, then Send here",
  "All delivered: Hand over in Orders, then Buy",
] as const;

/** The way as a card's section: a numbered line a step. */
export const WAY_SECTION = {
  s: "says",
  label: "From home to the house",
  lines: WAY.map((text, n) => ({ text: `${whole(n + 1)}. ${text}` })),
} satisfies Section;

/** Goods by thing, how many of each. */
export type Goods = readonly (readonly [Item, number])[];

/** What the clearing of yard `y` still asks for, by thing; none while no plot there is being cleared. */
export function stillAsked(y: Yard): Goods | null {
  const c = y.clearing;
  if (c === null) return null;
  return ALL_ITEMS.flatMap((k) => {
    const more = (c.want[k] ?? 0) - (c.filled[k] ?? 0);
    return more > 0 ? [[k, more] as const] : [];
  });
}

/** What rides the carts of the routes of `home` to its yard at `site` now, by thing, the most first. */
export function onRoadTo(home: Yard, site: number | null): Goods {
  const n = new Map<Item, number>();
  for (const r of home.routes) {
    if (r.town !== null || r.to !== site) continue;
    for (let q = 1; q <= r.carts; q++)
      for (let k = 0; k < ringSize(r, q); k++) {
        const thing = r.rings[q * CART_HOLDS + (((r.heads[q] ?? 0) + k) % CART_HOLDS)] ?? 0;
        if (isItem(thing)) n.set(thing, (n.get(thing) ?? 0) + 1);
      }
  }
  return [...n].toSorted((a, b) => b[1] - a[1]);
}

/** Goods as a sentence says them: "120 planks and 1 brick". */
export function goodsWords(goods: Goods): string {
  const all = goods.map(
    ([k, n]) => `${whole(n)} ${n === 1 ? (ITEM_INFO[k]?.name ?? "").toLowerCase() : (ITEM_INFO[k]?.many ?? "")}`,
  );
  return all.length <= 1 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all.at(-1) ?? ""}`;
}
