/**
 * A new yard's first land (LAND-2, 12-09): no guild plot is laid. Where the guild land's homestead would lie (`stampOn`
 * for its first ring), the grown yard plot is stamped round the depot: one oval, the same on every site and in every
 * land a yard moves to, with the guild yard's things at their distances, so a yard's pieces stand where they stood
 * (`placeOn`). The rest is natural plots (`site.ts`); of them, the first ring is given what the guild land's first ring
 * holds: three role plots grown about a guild plot's size beside the yard plot (`rolePlotsOn`), priced as the guild
 * plots whose roles they take. A yard whose yard plot is the oval keeps it (`grownYard`); a yard on the guild's 16 by 12 keeps
 * that.
 */
import { vnoise } from "@sequoia-leaf/core/plane.ts";
import { besideWater, item, LAND, type Land, NONE, PLOT_TILES, REACH, squared, YARD_PLOT } from "@sequoia-leaf/factory";

import { SEED, type SiteGround } from "./ground.ts";
import { besideOf } from "./grow.ts";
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
 * Each guild tile's belt distance from the depot over tiles a piece may stand on (no stream, no redwood) of the yard plot
 * and these plots, -1 where a belt does not reach: no tunnel, nothing across the stream.
 */
function guildSteps(plots: readonly number[]): Int32Array {
  const ours = (i: number): boolean => {
    const p = LAND.plots[LAND.plot[i] ?? -1];
    const yours = p !== undefined && (p.id === YARD_PLOT || plots.includes(p.plot));
    return yours && LAND.water[i] === 0 && (LAND.tree[i] ?? -1) < 0;
  };
  const steps = new Int32Array(LAND.w * LAND.h).fill(-1);
  const start = LAND.depot[1] * LAND.w + LAND.depot[0];
  const todo = [start];
  steps[start] = 0;
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    for (const j of [i - 1, i + 1, i - LAND.w, i + LAND.w])
      if (steps[j] === -1 && Math.abs((j % LAND.w) - (i % LAND.w)) <= 1 && ours(j)) {
        steps[j] = (steps[i] ?? 0) + 1;
        todo.push(j);
      }
  }
  return steps;
}

/** A thing's tiles on these guild plots a belt reaches from the depot (`guildSteps`), by their belt distances. */
function guildBesideYard(d: DepositName, plots: readonly number[]): number[] {
  const steps = guildSteps(plots);
  return Array.from(LAND.plot.keys()).flatMap((i) =>
    (steps[i] ?? -1) >= 0 && plots.includes(LAND.plot[i] ?? -1) && LAND.deposit[i] === item(d) ? [steps[i] ?? 0] : [],
  );
}

/** A thing's tiles a belt reaches from the guild's depot on these plots, and their belt distances summed: a new yard has as many, no further all told. */
const sidedOf = (d: DepositName, plots: readonly number[]): { sided: number; sidedSteps: number } => {
  const steps = guildBesideYard(d, plots);
  return { sided: steps.length, sidedSteps: steps.reduce((a, s) => a + s, 0) };
};

/** The guild's cheapest plot holding a thing, its first place (`FIRSTS`). The land's tiles read once: read for each plot, this was most of a page's loading. */
function cheapestWith(d: DepositName): number[] {
  const k = item(d);
  const holding = new Set(LAND.plot.filter((_, i) => LAND.deposit[i] === k));
  return LAND.plots
    .filter((p) => holding.has(p.plot))
    .toSorted((a, b) => a.price - b.price)
    .slice(0, 1)
    .map((p) => p.plot);
}

/** The guild's first-ring plot that opens at step 1, its cheapest: Long Meadow. */
const GUILD_OPENER = LAND.plots.filter((p) => p.ring === 1).toSorted((a, b) => a.price - b.price)[0]?.plot ?? -1;

/** A thing's tiles on guild plots, as squared tiles from the depot. */
const farsOf = (d: DepositName, plots: readonly number[]): number[] =>
  Array.from(LAND.plot.keys())
    .filter((i) => plots.includes(LAND.plot[i] ?? -1) && LAND.deposit[i] === item(d))
    .map(fromDepot);

/**
 * The guild first ring's things a new yard's first ring is given by construction, and on which of its plots (`role`,
 * `rolePlotsOn`): all the ring's sand on the stream's plot, its resin on resin's, its clay on the opener, and on each
 * role plot what else its guild plot holds (Long Meadow's deadfall on the opener, Resin Grove's on resin's); each no further from the depot than the guild has it, and of it on the
 * yard's side of the stream at least as many as a belt reaches without crossing it on the guild's cheapest plot with
 * it (sand on Stream Bend, clay on the Clay Bank, resin in Resin Grove, deadfall on Long Meadow).
 */
export const FIRST_BEDS: readonly {
  readonly d: DepositName;
  readonly role: "stream" | "resin" | "opener";
  readonly tiles: number;
  readonly far: number;
  readonly sided: number;
  readonly sidedSteps: number;
}[] = [
  ...(["sand", "clay", "resin"] as const).map((d) => {
    const ds = farsOf(
      d,
      LAND.plots.filter((p) => p.ring === 1).map((p) => p.plot),
    );
    const { sided, sidedSteps } = sidedOf(d, cheapestWith(d));
    // Clay on the step-1 plot: a goal that needs clay (and not sand) then costs no more than the guild's Clay Bank.
    const role = d === "resin" ? ("resin" as const) : d === "clay" ? ("opener" as const) : ("stream" as const);
    return { d, role, tiles: ds.length, far: Math.max(...ds), sided, sidedSteps };
  }),
  // Each role plot holds what its guild plot holds beside the ring's things above: Long Meadow's deadfall on the opener,
  // Resin Grove's deadfall on resin's (the guild's way to the lanterns takes its 19 deadfall from the yard and the Grove).
  ...(
    [
      ["opener", GUILD_OPENER],
      ["stream", cheapestWith("sand")[0] ?? -1],
      ["resin", cheapestWith("resin")[0] ?? -1],
    ] as const
  ).flatMap(([role, plot]) =>
    DEPOSITS.filter((d) => !(d === "sand" || d === "resin" || d === "clay")).flatMap((d) => {
      const ds = farsOf(d, [plot]);
      if (ds.length === 0) return [];
      const { sided, sidedSteps } = sidedOf(d, [plot]);
      return [{ d, role, tiles: ds.length, far: Math.max(...ds), sided, sidedSteps }];
    }),
  ),
];

/** The guild first ring's redwoods. */
export const FIRST_REDWOODS = LAND.trees.filter((t) => LAND.plots[LAND.plot[t[0] ?? -1] ?? -1]?.ring === 1).length;

/** The first step at which the guild land opens a plot with the stream on it: a new yard's stream runs through a plot that opens no later. */
export const STREAM_STEP = Math.min(
  ...LAND.plots
    .filter((p) => p.ring === 1 && ringTiles(1).some((i) => LAND.plot[i] === p.plot && LAND.water[i] === 1))
    .map((p) => p.step),
);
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

/** The guild plots whose roles a new yard's first plots take: the step-1 plot, the stream's, resin's. */
export const ROLES = {
  opener: GUILD_OPENER,
  stream: cheapestWith("sand")[0] ?? -1,
  resin: cheapestWith("resin")[0] ?? -1,
} as const;
/**
 * The guild's banks on its stream's plot (Stream Bend) a belt reaches from the yard plot without crossing the stream:
 * dry tiles with no redwood beside it, where a waterwheel stands. A new yard's stream's plot has as many on the yard's
 * side.
 */
export const STREAM_BANKS = ((): number => {
  const seen = guildSteps([ROLES.stream]);
  return Array.from(LAND.plot.keys()).filter(
    (i) => (seen[i] ?? -1) >= 0 && LAND.plot[i] === ROLES.stream && (LAND.tree[i] ?? -1) < 0 && besideWater(LAND, i),
  ).length;
})();
/**
 * The guild's Stream Bend's room on the yard's side of its stream: its dry tiles with no redwood a belt reaches from the
 * yard plot. A new yard's stream's plot has as much on the yard's side.
 */
export const STREAM_ROOM = ((): number => {
  const seen = guildSteps([ROLES.stream]);
  return Array.from(LAND.plot.keys()).filter((i) => (seen[i] ?? -1) >= 0 && LAND.plot[i] === ROLES.stream).length;
})();
/** The redwoods on a guild plot. */
const redwoodsOn = (plot: number): number => LAND.trees.filter((t) => LAND.plot[t[0] ?? -1] === plot).length;

/** The redwoods each role plot carries: its guild plot's (Long Meadow 1, Stream Bend 1, Resin Grove 2). */
export const ROLE_REDWOODS = {
  opener: redwoodsOn(ROLES.opener),
  stream: redwoodsOn(ROLES.stream),
  resin: redwoodsOn(ROLES.resin),
};

/** The roles, in order, and the guild ids of their plots, in the same order. */
export const ROLE_ORDER = ["opener", "stream", "resin"] as const;
export const ROLE_IDS = ROLE_ORDER.map((r) => LAND.plots[ROLES[r]]?.id ?? "");
/**
 * A role plot's tiles: a guild plot's, and room for the redwoods it carries (its guild plot's, and its woods' own), so
 * the ground a piece may stand on is never less than the guild plot's; and the least share of a guild plot's it may have. It grows on the outline only, so no seed water is
 * in it.
 */
const ROLE_TILES = PLOT_TILES + 24;
const ROLE_LEAST = 0.8;
/** Starts a role plot tries, at most, before a site is said to have no room for it. */
const TRIES = 24;

/**
 * A new yard's three role plots (`ROLES`), in `ROLE_ORDER`, each `ROLE_TILES` tiles of the outline beside the oval yard
 * plot (`yard`), grown from a tile beside it the least cost first: its distance from where it starts, shaken by the
 * site's own noise, dearer across a change of ground (wood, open). The opener starts nearest the gate, each other
 * furthest from those grown before it; where the yard plot has no room left beside it, beside a role plot grown. Each is
 * one piece; `free` is 1 on the tiles still free, and loses theirs. */
export function rolePlotsOn(
  g: Pick<SiteGround, "w" | "h" | "ground" | "gate">,
  yard: Uint8Array,
  free: Uint8Array,
  salt: number,
): number[][] {
  const near = new Int32Array(4);
  const beside = (i: number): boolean => besideOf(i, g.w, g.h, near).some((j) => j >= 0 && yard[j] === 1);
  const at = (i: number): [number, number] => [i % g.w, Math.floor(i / g.w)];
  const far2 = (i: number, [x, y]: readonly [number, number]): number => (at(i)[0] - x) ** 2 + (at(i)[1] - y) ** 2;
  const middle = (tiles: readonly number[]): [number, number] => [
    tiles.reduce((a, i) => a + at(i)[0], 0) / Math.max(1, tiles.length),
    tiles.reduce((a, i) => a + at(i)[1], 0) / Math.max(1, tiles.length),
  ];
  /** The tiles a role plot grown from `seed` would take, `free` left as it is. */
  const grow = (seed: number): number[] => {
    const wood = g.ground[seed] === SEED.trees;
    const cost = (i: number): number =>
      far2(i, at(seed)) * (0.8 + 0.4 * vnoise(at(i)[0] / 5, at(i)[1] / 5, salt)) +
      ((g.ground[i] === SEED.trees) !== wood ? 40 : 0);
    const taken = new Set([seed]);
    const edge = new Set<number>();
    const reach = (i: number): void => {
      for (const j of besideOf(i, g.w, g.h, near)) if (j >= 0 && free[j] === 1 && !taken.has(j)) edge.add(j);
    };
    reach(seed);
    while (taken.size < ROLE_TILES && edge.size > 0) {
      const next = [...edge].reduce((b, i) => (cost(i) < cost(b) || (cost(i) === cost(b) && i < b) ? i : b));
      edge.delete(next);
      taken.add(next);
      reach(next);
    }
    return [...taken];
  };
  // Starts beside the plots laid, else beside a role plot grown already (resin's may lie by the stream's).
  const grownBy = new Uint8Array(free.length);
  const besideGrown = (i: number): boolean => besideOf(i, g.w, g.h, near).some((j) => j >= 0 && grownBy[j] === 1);
  const middles: [number, number][] = [];
  return ROLE_ORDER.map((role) => {
    // The opener by the gate; each other the furthest from those grown already (from the gate where none is). Of the
    // starts in that order, the first that grows a plot no smaller than most of the guild plot it stands for.
    const from = middles.length > 0 ? middles : [g.gate];
    // Beside the yard plot first; then beside a role plot grown (resin's may lie by the stream's).
    const score = (i: number): number =>
      (beside(i) ? 0 : 1e9) + (role === "opener" ? far2(i, g.gate) : -Math.min(...from.map((m) => far2(i, m))));
    const starts = Array.from(free.keys())
      .filter((i) => free[i] === 1 && (beside(i) || besideGrown(i)))
      .toSorted((a, b) => score(a) - score(b) || a - b);
    const tiles = starts
      .slice(0, TRIES)
      .map(grow)
      .find((t) => t.length >= PLOT_TILES * ROLE_LEAST);
    if (tiles === undefined) throw new Refusal("This site has no room for your yard's first plots.");
    for (const i of tiles) [free[i], grownBy[i]] = [0, 1];
    middles.push(middle(tiles));
    return tiles;
  });
}
