/**
 * The blast furnace on the page (tier 9): a tall banded stack of firebrick on a brick hearth, three
 * tiles by three (`art/furnace.ts`). While it works its fire and throat are lit, its runner glows, and
 * its stack lets go a grey puff for each thing it makes. Stopped with a thing that cannot leave, that way is plugged and the fire dims.
 * Its card is a machine's: it can be told one of its two recipes and says what it makes a minute; and
 * it says what comes out of its slag outlet beside a thing, steel's slag.
 */
import { isItem, ITEM_INFO, kind, makes, outsAs, RECIPE, type Yard } from "@sequoia-leaf/factory";
import type { Row } from "@sequoia-leaf/kit/card.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";

import { furnaceIcon, furnaceOf, PAD, TALL, throatTop } from "../art/furnace.ts";
import { IRON } from "../art/pal.ts";
import { clockShare } from "../clock/view.ts";
import { puff } from "../fx.ts";
import type { MachinePrint } from "../ui/cards.ts";
import { itemRef } from "../ui/refs.ts";
import type { Drawn, KindPage } from "./kind.ts";
import { MACHINE } from "./machine.ts";

const FURNACE = kind("furnace");
/** Its firebrick, on the map and in a blueprint's picture. */
const FIREBRICK = ["#7a3a2e", "#4a2420"] as const;

/** What comes out beside what it makes, for each recipe its card lists that makes something beside it: slag, 1 with each steel. */
function beside(p: MachinePrint): Row[] {
  const things = p.recipes.flatMap((out) => {
    const also = RECIPE[out]?.also ?? -1;
    if (!isItem(also)) return [];
    return [{ ref: itemRef(also), note: `1 with each ${(ITEM_INFO[out]?.name ?? "").toLowerCase()}` }];
  });
  const outlet = p.facing === null ? null : outsAs(FURNACE, p.facing).find((o) => o.also);
  return things.length > 0 ? [{ label: outlet ? `Out at the ${outlet.name}` : "Slag outlet", things }] : [];
}

/** Which of its ways out is stopped, as drawn: stopped with a thing finished, the slag's notch (1) if only slag waits, else the metal's runner (0); -1 for none. */
function plugOf(at: Drawn): number {
  if (!at.real || at.working || (!isItem(at.out) && !isItem(at.also))) return -1;
  return isItem(at.also) && !isItem(at.out) ? 1 : 0;
}

/** Each thing it makes lets go a puff of smoke from its throat, as fast as it makes them. */
function puffs(y: Yard, at: Drawn): void {
  if (!at.real || at.still || !at.working || !isItem(at.making) || lessMotion() || at.t <= (at.mem.puffAt[at.i] ?? 0))
    return;
  const rate = makes(FURNACE, at.grade, RECIPE[at.making] ?? null) * clockShare(y, at.i);
  at.mem.puffAt[at.i] = at.t + 60 / Math.max(1, rate) / Math.max(0.1, at.pace);
  const [u, v] = throatTop;
  puff(at.x + u + at.seenX, at.top + v + at.seenY, 2, IRON[3], 8);
}

export const furnace: KindPage = {
  ...MACHINE,
  picture: (_p, n) => furnaceIcon(n),
  draw(_art, y, at) {
    const plug = plugOf(at);
    const fire = at.working ? 2 + (lessMotion() ? 0 : Math.floor(at.t * 6) % 2) : plug >= 0 ? 1 : 0;
    at.put(furnaceOf(at.grade, at.d, plug, fire), at.x - PAD, at.top - PAD - TALL, at.z, at.a);
    puffs(y, at);
    // Its trouble is marked over its hearth, inside its own box: its stack reaches into the tiles behind it.
    return at.top + 14;
  },
  lamps: (_y, i, x, foot, at, out) => {
    if (!at.working(i)) return;
    out.push({ x, y: foot - 6, r: 22, power: 0.7, reach: false });
    out.push({ x, y: foot - 48 - TALL + 6, r: 10, power: 0.4, reach: false });
  },
  rows: (p) => [...(MACHINE.rows?.(p) ?? []), ...beside(p)],
  map: FIREBRICK,
  dot: FIREBRICK[0],
  dock: 24,
};
