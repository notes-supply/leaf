/**
 * The reactor on the page (`kinds/reactor.ts` in the rules): a firebrick hearth under a steel head, three tiles by
 * three (`art/reactor.ts`). Its eye is lit while a rod burns and its dial shows the heat it holds; running hot, its
 * relief valves stand open and blow steam; blocked by its spent rods, its face is barred. Its spent rods leave by
 * the brass pointer on its front, which shows one waiting. At dusk it lights the ground round it, more the hotter
 * it is. Far out, on the plan, it is nine tiles of firebrick with a lilac middle while a rod burns.
 */
import { direction, holderOf, REACTOR_INFO, ROD, SPENT, type Yard } from "@sequoia-leaf/factory";
import type { Row } from "@sequoia-leaf/kit/card.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { hash } from "@sequoia-leaf/kit/util.ts";

import { HULL, LILAC } from "../art/pal.ts";
import { DIAL, GLOWS, reactorOf, reactorSmall, type ReactorState, VALVES } from "../art/reactor.ts";
import { smoke } from "../fx.ts";
import type { StandingPrint } from "../ui/cards.ts";
import { itemRef } from "../ui/refs.ts";
import type { KindPage } from "./kind.ts";

function rodRows(p: StandingPrint): Row[] {
  const rods = p.rods;
  if (!rods) return [];
  const have = p.holding.find(([n]) => n === ROD)?.[1] ?? 0;
  const rows: Row[] = [
    {
      label: "Holds",
      things: [
        { ref: itemRef(ROD), count: `${have} / ${REACTOR_INFO.rods}` },
        { ref: itemRef(SPENT), count: `${rods.spent} / ${REACTOR_INFO.spentMost}` },
      ],
    },
  ];
  if (rods.generators.length > 1) rows.push({ label: "Heat goes to", things: rods.generators });
  return rows;
}

/** Its firebrick, on the map and in a blueprint's picture. */
const BRICK = ["#7a3a2e", "#4a2420"] as const;
/** Its picture's size over its foot, for what rises from it. */
const [WIDE, TALL] = [48, 62] as const;

/** How the reactor on a holder's row stands, as its rules say it (`condition`): by the rod it burns, the heat it holds and the spent rods at its front. */
function stands(y: Yard, r: number): ReactorState {
  const h = y.holders;
  if ((h.work[r] ?? 0) <= 0)
    return (h.out[r] === SPENT ? 1 + (h.more[r] ?? 0) : 0) >= REACTOR_INFO.spentMost ? "blocked" : "cold";
  const full = (h.fuel[r] ?? 0) + REACTOR_INFO.heat * (1 + REACTOR_INFO.neighbours) > REACTOR_INFO.holds;
  return full ? "hot" : "burning";
}

/** How many of the dial's ports the heat on a row lights: one for any heat at all, all of them only when full. */
const dialOf = (y: Yard, r: number): number =>
  Math.min(DIAL, Math.ceil(((y.holders.fuel[r] ?? 0) / REACTOR_INFO.holds) * DIAL));

/**
 * How hot the reactor on its own tile `i` burns, in the steps its eye shows: by how many reactors touching it burned
 * on the last tick, each of which adds its heat (the rules' `heatOn`, from its own lists).
 */
function glowOf(y: Yard, i: number): number {
  const heat = y.wire?.heat;
  const k = heat ? heat.reactors.indexOf(i) : -1;
  if (!heat || k < 0) return 0;
  let alongside = 0;
  for (let n = heat.nearAt[k] ?? 0; n < (heat.nearAt[k + 1] ?? 0); n++) alongside += heat.burns[heat.near[n] ?? 0] ?? 0;
  return Math.min(GLOWS - 1, Math.ceil(alongside / 2));
}

export const reactor: KindPage = {
  picture: () => reactorSmall(),
  slot: reactorSmall,
  draw(_art, y, at) {
    const r = at.real ? at.r : -1;
    // Where power does not reach it burns nothing: cold, with what heat it had.
    const state = r < 0 || !at.powered ? "cold" : stands(y, r);
    const still = lessMotion() || at.still;
    // Each beats in its own time, so a block of four does not blink as one.
    const step = still ? 0 : Math.floor(at.t * (state === "hot" ? 5 : 1.5) + hash(at.i, 3, 5) * 2);
    const glow = state === "burning" ? glowOf(y, at.i) : 0;
    at.stand(reactorOf(state, r < 0 ? 0 : dialOf(y, r), step, glow), at.cx, at.foot, at.z, at.a);
    if (state === "hot" && !still && at.t > (at.mem.puffAt[at.i] ?? 0)) {
      // Steam from each relief valve in turn.
      at.mem.puffAt[at.i] = at.t + 0.09 + hash(at.i, Math.floor(at.t * 5), 9) * 0.06;
      for (const [u, v] of VALVES)
        smoke(at.cx - WIDE / 2 + u + 1 + at.seenX, at.foot - TALL + v + at.seenY, HULL[4], 1);
    }
    // Its trouble is marked over its head.
    return at.foot - TALL + 6;
  },
  lamps: (y, i, x, foot, _at, out) => {
    const r = holderOf(y, i);
    if (r < 0 || (y.holders.work[r] ?? 0) <= 0) return;
    // Brighter the hotter it burns, and the more heat it holds.
    const share = Math.max((y.holders.fuel[r] ?? 0) / REACTOR_INFO.holds, glowOf(y, i) / (GLOWS - 1));
    out.push({ x, y: foot - 21, r: 22 + share * 12, power: 0.5 + share * 0.4, reach: false });
  },
  holdsOwn: true,
  standing: {
    rows: rodRows,
    // Keep the row when a turn leaves the outlet pointing at an empty tile.
    stats: ({ rods, cause, straight }) => [
      rods?.to && !cause
        ? { label: "Outlet", value: rods.to.name, ref: rods.to.ref }
        : { label: "Outlet", value: direction(straight) },
    ],
  },
  pointer: "holding",
  faces: true,
  map: BRICK,
  // On the plan its middle is lit while a rod burns, in the rod's own lilac.
  mapMid: { colour: LILAC[4], lit: (y, i) => (y.holders.work[holderOf(y, i)] ?? 0) > 0 },
  dot: BRICK[0],
  dock: 29,
};
