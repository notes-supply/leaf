/**
 * The powerhouse on the page (tier 6): a brick block with a tall stack and one arched window, two tiles
 * by two (`art/powerhouse.ts`). Burning, its window is warm and grey smoke drifts from its stack,
 * thicker on pitch than on creosote, and thinnest on spirit; cold, its window is dark and it makes no
 * smoke. Its card says what it burns a minute of each fuel, heaviest first.
 */
import { burningAt, BURNS, fuelAt, kind, MINUTE } from "@sequoia-leaf/factory";
import type { Row } from "@sequoia-leaf/kit/card.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { STONE } from "@sequoia-leaf/kit/palette.ts";
import { perMinute } from "@sequoia-leaf/kit/say.ts";
import { hash } from "@sequoia-leaf/kit/util.ts";

import { CLAY, IRON } from "../art/pal.ts";
import { PAD, powerhouseIcon, powerhouseOf, STACK_TOP, TALL } from "../art/powerhouse.ts";
import { smoke } from "../fx.ts";
import type { MachinePrint } from "../ui/cards.ts";
import { itemRef } from "../ui/refs.ts";
import type { KindPage } from "./kind.ts";

const POWERHOUSE = kind("powerhouse");
const FUELS = BURNS[POWERHOUSE]?.fuels ?? [];
/** Its smoke by its fuel, heaviest first: how long between puffs, how many, and how dark. */
const SMOKE: readonly (readonly [number, number, string])[] = [
  [0.16, 2, IRON[3]],
  [0.3, 1, IRON[4]],
  [0.55, 1, STONE[2]],
];
/** Its brick, on the map and in a blueprint's picture. */
const BRICK = ["#9a4a3c", CLAY[0]] as const;

/** Its fuels a minute, heaviest first: what it burns of each. */
function fuelRows(p: MachinePrint): Row[] {
  const things = FUELS.map((f) => ({ ref: itemRef(f.fuel), note: perMinute((MINUTE / f.ticks) * p.clock) }));
  return [{ label: "Burns, heaviest first", things }];
}

export const powerhouse: KindPage = {
  picture: () => powerhouseIcon(),
  draw(_art, y, at) {
    // Burning, as its card says it (with the next piece taken the moment the last burns out): its
    // window warm, flickering and smoking, or with less motion asked for, warm and steady.
    const lit = at.real && burningAt(y, at.i);
    const steady = lessMotion();
    at.put(
      powerhouseOf(lit ? 1 + (steady ? 0 : Math.floor(at.t * 5) % 2) : 0),
      at.x - PAD,
      at.top - PAD - TALL,
      at.z,
      at.a,
    );
    if (lit && !steady && at.t > (at.mem.puffAt[at.i] ?? 0)) {
      // What it burns now, as its card says it: the piece alight, or the next it takes.
      const now = fuelAt(y, at.i)?.fuel;
      const f = Math.max(
        0,
        FUELS.findIndex((fuel) => fuel.fuel === now),
      );
      const [every, count, col] = SMOKE[f] ?? SMOKE[0] ?? [0.3, 1, IRON[3]];
      at.mem.puffAt[at.i] = at.t + every * (0.8 + hash(at.i, Math.floor(at.t * 3), 7) * 0.4);
      const [u, v] = STACK_TOP;
      smoke(at.x + u + at.seenX, at.top + v - 2 + at.seenY, col, count);
    }
    return at.top - TALL;
  },
  lamps: (y, i, x, foot, _at, out) => {
    if (burningAt(y, i)) out.push({ x, y: foot - 10, r: 24, power: 0.8, reach: false });
  },
  rows: fuelRows,
  holdsUp: () => BURNS[POWERHOUSE]?.holds ?? 8,
  map: BRICK,
  dot: BRICK[0],
  dock: 19,
};
