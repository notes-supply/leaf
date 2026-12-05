/**
 * Clear this line, on the card of every belt, splitter, joiner, sorter and tunnel (`cards.ts`): every
 * item riding on the line it is part of goes, as the rules work the line out (`clearline.ts` in the
 * rules), and nothing a machine holds. What is on the line is counted by the page's own copy of the
 * rules (`belt-line.ts`). The first press asks again with how many items, while the line is lit on
 * the yard as Select's marked area is; the second clears it, and the feed says how many items went
 * from how many belts. What is cleared is gone for good: Undo does
 * not bring it back, as it brings back nothing a removed belt carried. With nothing on the line the
 * button is drawn off, and says so when pressed.
 */
import type { Load } from "@sequoia-leaf/factory";
import type { Action } from "@sequoia-leaf/kit/card.ts";
import type { Spend } from "@sequoia-leaf/kit/dom.ts";
import { actionSpend } from "@sequoia-leaf/kit/face.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";

import type { Hands } from "./cards.ts";

/** The button's words. */
const CLEAR_LINE = "Clear this line";
/**
 * What its press asks for again at: nothing paid. The count changes as items come and go, so it is
 * not the price: the question says it as it is, and the press stays the same one.
 */
const PRICE = 0;

/** The press the button on the card of `ref` waits on for a second, as the kit's card knows it (`actionSpend`): the yard lights the line meanwhile. */
export const clearSpend = (ref: string): Spend =>
  actionSpend(ref, { label: CLEAR_LINE, ask: { again: "", price: PRICE }, on: () => undefined });

const items = (n: number): string => (n === 1 ? "1 item" : `${whole(n)} items`);
const belts = (n: number): string => (n === 1 ? "1 belt" : `${whole(n)} belts`);

/** What the feed says once a line is cleared. */
export const clearedSays = (l: Load): string => `Cleared ${items(l.items)} from ${belts(l.carriers)}.`;

const ABOUT =
  "Removes every item on this belt and on the belts connected to it. Machines and crates keep what they hold. The items are gone for good.";

/** Clear this line for the piece on a tile, from what its line carries now; none for a piece that carries nothing across its tile. */
export function clearLineAction(
  load: Load | null,
  x: number,
  y: number,
  hands: Pick<Hands, "clearLine" | "refuse">,
): Action[] {
  if (load === null) return [];
  const action = { label: CLEAR_LINE, hint: CLEAR_LINE, about: ABOUT };
  if (load.items === 0)
    return [{ ...action, look: "wood sm off", on: () => hands.refuse("There is nothing on this line") }];
  return [
    {
      ...action,
      look: "wood sm",
      // The question names only the items: with the belts too it outgrows a phone's card. The line is lit meanwhile.
      ask: { again: `Clear ${items(load.items)}?`, price: PRICE },
      on: () => hands.clearLine(x, y),
    },
  ];
}
