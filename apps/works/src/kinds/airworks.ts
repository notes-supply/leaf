/**
 * The air works on the page (tier 9): a squat fan house of steel plate, two tiles by two
 * (`art/airworks.ts`), its fan turning while it makes oxygen and still with no power or while its oxygen
 * cannot leave, when its pipe is capped. It makes no smog, so it lets go no puff. Its card says what it
 * makes a minute, and plainly that it needs no ground and no input, only power; it has nothing to be
 * told, as it makes one thing.
 */
import { isItem } from "@sequoia-leaf/factory";
import type { Row } from "@sequoia-leaf/kit/card.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { WATER } from "@sequoia-leaf/kit/palette.ts";

import { airworksIcon, airworksOf, PAD, SPINS, TALL } from "../art/airworks.ts";
import { STEEL } from "../art/pal.ts";
import type { MachinePrint } from "../ui/cards.ts";
import { itemRef } from "../ui/refs.ts";
import type { KindPage } from "./kind.ts";
import { makesA } from "./machine.ts";

/** Its steel plate, on the map and in a blueprint's picture. */
const PLATE = [STEEL[2], STEEL[0]] as const;

/** What it makes: oxygen. What it needs, no ground and no input, only power, its kind's own words say on its card. */
const rows = (p: MachinePrint): Row[] => [{ label: "Makes", things: p.recipes.map((r) => ({ ref: itemRef(r) })) }];

export const airworks: KindPage = {
  picture: (_p, n) => airworksIcon(n),
  draw(_art, _y, at) {
    const spin = at.working && !lessMotion() ? Math.floor(at.t * 9) % SPINS : 0;
    const capped = at.real && !at.working && isItem(at.out);
    at.put(airworksOf(at.grade, at.d, spin, capped), at.x - PAD, at.top - PAD - TALL, at.z, at.a);
    return at.top - TALL;
  },
  lamps: (_y, i, x, foot, at, out) => {
    if (at.working(i)) out.push({ x, y: foot - 20, r: 14, power: 0.45, reach: false });
  },
  pointer: "holding",
  pace: makesA,
  rows,
  map: PLATE,
  dot: WATER[3],
  dock: 23,
  faces: true,
};
