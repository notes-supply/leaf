/**
 * The generator on the page (`kinds/generator.ts` in the rules): a turbine set on a stone pad, three tiles by two
 * (`art/reactor.ts`), drawn lying across or away as its tiles fall. Its wheel turns while it takes heat, the faster
 * the more it takes, and a lamp on its barrel lights for each third of what it can take.
 */
import { holderOf, REACTOR_INFO, type Yard } from "@sequoia-leaf/factory";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { GOLD } from "@sequoia-leaf/kit/palette.ts";
import { hash } from "@sequoia-leaf/kit/util.ts";

import { STEEL } from "../art/pal.ts";
import { generatorOf, generatorSmall, LAMPS } from "../art/reactor.ts";
import { powerVia } from "./burner.ts";
import type { KindPage } from "./kind.ts";

const PLATE = [STEEL[2], STEEL[0]] as const;

/** How many of its lamps the heat a generator took last tick lights. */
const lampsOf = (y: Yard, r: number): number =>
  r < 0 ? 0 : Math.min(LAMPS, Math.ceil(((y.holders.fuel[r] ?? 0) / REACTOR_INFO.takes) * LAMPS));

export const generator: KindPage = {
  picture: () => generatorSmall(),
  slot: generatorSmall,
  draw(_art, y, at) {
    const lit = at.real && at.powered ? lampsOf(y, at.r) : 0;
    // Its wheel turns the faster the more it takes, each a little out of step with the next.
    const step = lessMotion() || at.still ? 0 : Math.floor(at.t * (3 + lit * 3) + hash(at.i, 5, 3) * 3);
    const lying = at.w >= at.h ? "across" : "away";
    at.stand(generatorOf(lying, lit, step), at.cx, at.foot, at.z, at.a);
    return at.top + 2;
  },
  lamps: (y, i, x, foot, _at, out) => {
    if (lampsOf(y, holderOf(y, i)) > 0) out.push({ x, y: foot - 14, r: 16, power: 0.5, reach: false });
  },
  standing: {
    stats: powerVia,
    rows: ({ heatFrom }) => (heatFrom && heatFrom.length > 1 ? [{ label: "Heat from", things: heatFrom }] : []),
  },
  map: PLATE,
  // On the plan its middle is brass while it takes heat: its wheel turning.
  mapMid: { colour: GOLD[1], lit: (y, i) => lampsOf(y, holderOf(y, i)) > 0 },
  dot: PLATE[0],
  dock: 30,
};
