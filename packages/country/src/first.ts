/**
 * A new yard's first land (LAND-2, 12-09): no guild plot is laid. Where the guild land's homestead would lie (`stampOn`
 * for its first ring), the grown yard plot is stamped round the depot: one oval, the same on every site and in every
 * land a yard moves to, with the guild yard's things at their distances, so a yard's pieces stand where they stood
 * (`placeOn`). The rest is natural plots (`site.ts`); of them, the first ring is given what the guild land's first ring
 * holds (`firstRingOn`). A yard whose yard plot is the oval keeps it (`grownYard`); a yard on the guild's 16 by 12 keeps
 * that.
 */
import { besideWater, item, LAND, type Land, NONE, REACH, squared, YARD_PLOT } from "@sequoia-leaf/factory";

import type { FirstRing } from "./deposits.ts";
import { type DepositName, DEPOSITS, Refusal } from "./rule.ts";

/** The guild land's first ring, by id: a new yard's land lies where these and the yard plot would. */
export const HOMESTEAD = LAND.plots.filter((p) => p.ring === 1).map((p) => p.id);

/** The depot's middle from the yard plot's corner on the guild land, as the stamp lays it. */
export const DEPOT_FROM: readonly [number, number] = [LAND.depot[0] - LAND.origin[0], LAND.depot[1] - LAND.origin[1]];

/** Squared tiles from the guild depot to a tile of the guild land. */
const fromDepot = (i: number): number =>
  ((i % LAND.w) - LAND.depot[0]) ** 2 + (Math.floor(i / LAND.w) - LAND.depot[1]) ** 2;
/** The guild land's tiles of plots of a ring. */
const ringTiles = (ring: number): number[] =>
  Array.from(LAND.plot.keys()).filter((i) => LAND.plots[LAND.plot[i] ?? -1]?.ring === ring);

/** The depot's power reach, squared in whole tiles, as the factory reads it. */
const DEPOT_REACH = squared(REACH.depot);

/**
 * Each thing of the guild yard plot: how many tiles, no further from the depot than the furthest of them; and where all
 * of them lie past the depot's power (ore and stone, which the second lesson lights with a pylon), no nearer than the
 * nearest. The furthest out laid first.
 */
export const YARD_BEDS: readonly { d: DepositName; tiles: number; near: number; far: number }[] = DEPOSITS.flatMap(
  (d) => {
    const ds = ringTiles(0)
      .filter((i) => LAND.deposit[i] === item(d))
      .map(fromDepot);
    const near = Math.min(...ds);
    return ds.length === 0 ? [] : [{ d, tiles: ds.length, near: near > DEPOT_REACH ? near : 0, far: Math.max(...ds) }];
  },
).toSorted((a, b) => b.near - a.near);

/**
 * The tiles of a thing on these guild plots reached from its yard plot over dry tiles of it and them, as a belt is
 * laid: no tunnel, nothing across the stream.
 */
function guildBesideYard(d: DepositName, plots: readonly number[]): number {
  const ours = (i: number): boolean => {
    const p = LAND.plots[LAND.plot[i] ?? -1];
    return p !== undefined && (p.id === YARD_PLOT || plots.includes(p.plot)) && LAND.water[i] === 0;
  };
  const seen = new Uint8Array(LAND.w * LAND.h);
  const todo = Array.from(LAND.plot.keys()).filter((i) => LAND.plots[LAND.plot[i] ?? -1]?.id === YARD_PLOT);
  for (const i of todo) seen[i] = 1;
  let n = 0;
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    if (LAND.deposit[i] === item(d) && plots.includes(LAND.plot[i] ?? -1)) n++;
    for (const j of [i - 1, i + 1, i - LAND.w, i + LAND.w])
      if (seen[j] === 0 && Math.abs((j % LAND.w) - (i % LAND.w)) <= 1 && ours(j)) {
        seen[j] = 1;
        todo.push(j);
      }
  }
  return n;
}

/** The guild's cheapest plot holding a thing, its first place (`FIRSTS`). */
const cheapestWith = (d: DepositName): number[] =>
  LAND.plots
    .filter((p) => LAND.deposit.some((v, i) => v === item(d) && LAND.plot[i] === p.plot))
    .toSorted((a, b) => a.price - b.price)
    .slice(0, 1)
    .map((p) => p.plot);

/** The guild's first-ring plot that opens at step 1, its cheapest: Long Meadow. */
const GUILD_OPENER = LAND.plots.filter((p) => p.ring === 1).toSorted((a, b) => a.price - b.price)[0]?.plot ?? -1;

/** A thing's tiles on guild plots, as squared tiles from the depot. */
const farsOf = (d: DepositName, plots: readonly number[]): number[] =>
  Array.from(LAND.plot.keys())
    .filter((i) => plots.includes(LAND.plot[i] ?? -1) && LAND.deposit[i] === item(d))
    .map(fromDepot);

/**
 * The guild first ring's things a new yard's first ring is given by construction, and on which of its plots (`role`,
 * `firstRingOn`): all the ring's sand, clay and resin, on the stream's plot or resin's, and what the guild's step-1 plot
 * holds (Long Meadow's deadfall) on the opener; each no further from the depot than the guild has it, and of it on the
 * yard's side of the stream at least as many as a belt reaches without crossing it on the guild's cheapest plot with
 * it (sand on Stream Bend, clay on the Clay Bank, resin in Resin Grove, deadfall on Long Meadow).
 */
export const FIRST_BEDS: readonly {
  readonly d: DepositName;
  readonly role: "stream" | "resin" | "opener";
  readonly tiles: number;
  readonly far: number;
  readonly sided: number;
}[] = [
  ...(["sand", "clay", "resin"] as const).map((d) => {
    const ds = farsOf(
      d,
      LAND.plots.filter((p) => p.ring === 1).map((p) => p.plot),
    );
    return {
      d,
      role: d === "resin" ? ("resin" as const) : ("stream" as const),
      tiles: ds.length,
      far: Math.max(...ds),
      sided: guildBesideYard(d, cheapestWith(d)),
    };
  }),
  ...DEPOSITS.flatMap((d) => {
    const ds = farsOf(d, [GUILD_OPENER]);
    return ds.length === 0
      ? []
      : [
          {
            d,
            role: "opener" as const,
            tiles: ds.length,
            far: Math.max(...ds),
            sided: guildBesideYard(d, [GUILD_OPENER]),
          },
        ];
  }),
];

/** The guild first ring's redwoods. */
export const FIRST_REDWOODS = LAND.trees.filter((t) => LAND.plots[LAND.plot[t[0] ?? -1] ?? -1]?.ring === 1).length;

/** The first step at which the guild land opens a plot with the stream on it: a new yard's stream runs through a plot that opens no later. */
export const STREAM_STEP = Math.min(
  ...LAND.plots
    .filter((p) => p.ring === 1 && ringTiles(1).some((i) => LAND.plot[i] === p.plot && LAND.water[i] === 1))
    .map((p) => p.step),
);
/** The guild's banks (dry tiles with no redwood beside the stream, where a waterwheel stands) on its plots that open by step 2: a new yard's stream's plot has as many. */
export const STREAM_BANKS = ringTiles(1).filter(
  (i) =>
    (LAND.plots[LAND.plot[i] ?? -1]?.step ?? 9) <= 2 &&
    LAND.water[i] === 0 &&
    (LAND.tree[i] ?? -1) < 0 &&
    besideWater(LAND, i),
).length;
/** The nearest the guild stream runs to the depot, squared: a new yard's runs as near where it can, and never nearer. */
export const STREAM_NEAR = Math.min(
  ...ringTiles(1)
    .filter((i) => LAND.water[i] === 1)
    .map(fromDepot),
);

/**
 * The grown yard plot: an oval of the guild yard's area, `D` the depot's nine, with the guild yard's 8 ore, 8 stone and
 * 13 deadfall each between its nearest and furthest from the depot (`YARD_BEDS`; ore and stone past the depot's power,
 * as the second lesson says). The same on every site, never turned.
 */
const GROWN_ROWS = [
  "       .........      ",
  "    .dd..........o    ",
  "  ..dddd..........oo  ",
  " ...ddd...........ooo ",
  "....ddd...DDD.....oo..",
  "..ssd.....DDD.........",
  "..ss......DDD.........",
  " .sss................ ",
  "   s................. ",
  "    ................  ",
  "      ...........     ",
];
const LETTER: Readonly<Record<string, number>> = { o: item("ore"), s: item("stone"), d: item("deadfall") };
/** The grown yard plot's tiles from its box's corner, with what lies in each; and the depot's middle from that corner. */
export const GROWN_YARD = {
  w: Math.max(...GROWN_ROWS.map((r) => r.length)),
  h: GROWN_ROWS.length,
  depot: [11, 5] as const,
  tiles: GROWN_ROWS.flatMap((row, dy) =>
    row.split("").flatMap((c, dx) => (c === " " ? [] : [{ dx, dy, deposit: LETTER[c] ?? NONE }])),
  ),
};

/** Whether a land's yard plot is the grown one: a yard on it keeps it when it moves. */
export function grownYard(land: Pick<Land, "plots">): boolean {
  const yard = land.plots.find((p) => p.id === YARD_PLOT);
  return (
    yard !== undefined && yard.w === GROWN_YARD.w && yard.h === GROWN_YARD.h && yard.tiles === GROWN_YARD.tiles.length
  );
}

/** A natural plot as a new yard's first ring is chosen from: its ring, squared tiles of its middle from the depot, whether it touches the yard plot, and the plots it touches. */
export interface Near {
  readonly ring: number;
  readonly far: number;
  readonly byYard: boolean;
  readonly touch: ReadonlySet<number>;
}

/**
 * Where a new yard's first ring's things go, and the order its plots are priced in, so each goal of tiers 0 to 3 opens
 * no more plots and costs no more Coins than on the guild land:
 * - the opener: the nearest plot beside the yard plot, priced first (the guild first ring's cheapest, step 1), with a
 *   redwood;
 * - the stream's plot: the next beside the yard plot (the opener where there is none), priced second (step 2), with the
 *   stream, its banks, a redwood, the sand and the clay, as the guild's Stream Bend holds its sand by the Clay Bank;
 * - resin's: the nearest other plot beside the yard plot or the stream's, priced third (step 2);
 * - the rest by their distance from the depot, and the guild first ring's redwoods over the ring.
 * A plot `tried` already, which had no room for the stream and its banks, is not the stream's again.
 */
export function firstRingOn(
  plots: readonly Near[],
  tried: ReadonlySet<number> = new Set(),
): {
  readonly stream: number;
  readonly resin: number;
  /** The first ring's plots by the order they take the guild first ring's prices and steps. */
  readonly order: readonly number[];
  readonly redwoods: FirstRing["redwoods"];
} {
  const ring = plots
    .flatMap((p, k) => (p.ring === 1 ? [k] : []))
    .toSorted((a, b) => (plots[a]?.far ?? 0) - (plots[b]?.far ?? 0) || a - b);
  const beside = ring.filter((k) => plots[k]?.byYard === true);
  const opener = beside[0];
  const stream = [...beside.slice(1), ...beside.slice(0, 1)].find((k) => !tried.has(k));
  if (opener === undefined || stream === undefined) throw new Refusal("This site has no room for a new yard's stream.");
  const resin =
    ring.find((k) => k !== stream && k !== opener && (plots[k]?.byYard === true || plots[k]?.touch.has(stream))) ??
    opener;
  const first = [...new Set([opener, stream, resin])];
  return {
    stream,
    resin,
    order: [...first, ...ring.filter((k) => !first.includes(k))],
    redwoods: [
      { plots: [stream], least: 1 },
      { plots: [opener], least: 1 },
      { plots: ring, least: FIRST_REDWOODS },
    ],
  };
}
