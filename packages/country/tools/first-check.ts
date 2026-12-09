// bun packages/country/tools/first-check.ts [--yards <folder>] [--part k/n]
// A new yard's first land (`first.ts`) on every home site of today's world (its sites.png outlines where it has them,
// else each site's box, as the output says), against the guild homestead. For each goal of tiers 0 to 3 (lessons,
// projects, commissions, and the research a goal needs), the guild's cheapest way to meet it, by the steps open when it
// is asked: plots joined to the yard plot holding, on the yard's side of the stream (no tunnels: the culvert that opens
// them is a project a player may skip), what the goal is made from, a redwood to clear smog from tier 1, and from tier
// 2, where waterwheels come, as many banks on the yard's side as the guild's plots opening by step 2 have. A site fails
// a goal unless one way of its own opens no more plots, costs no more Coins, and reaches as many tiles of each thing as
// near the depot by belt, as much room, and as many banks. Every path a yard comes to its land by: a new yard's, and the
// stamped land of a yard holding its yard plot alone and of each real yard's reached plots (`--yards`, read, never
// copied: counts only), those plots held on the guild land too. Goals the guild cannot meet are listed. Also: the yard
// plot holds the guild yard's things and the first ring its redwoods; every whole ring's natural Coins a tile within 15%
// of the guild's; sites refused counted, 5% or more fails.
// Exits 1 on any failure.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as F from "@sequoia-leaf/factory";
import { forgetting, landsBeside, yardsIn, yardText } from "@sequoia-leaf/factory/review/exact.ts";
import { readWorld } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { FIRST_REDWOODS, ROLE_IDS, YARD_BEDS } from "../src/first.ts";
import { groundIn } from "../src/rings.ts";
import { DEPOSITS, homeRule } from "../src/rule.ts";
import { holds, landOr } from "../src/site.ts";
import { worldSiteGround } from "../src/world.ts";

const flag = (name: string): string | undefined => process.argv[process.argv.indexOf(name) + 1];
/** The plots each real yard of a folder has reached (`--yards`, read, never copied: only counts said), each set once. */
const REACHED: readonly (readonly string[])[] = [
  ...new Set(
    process.argv.includes("--yards")
      ? yardsIn(flag("--yards") ?? "").flatMap(({ file }) => {
          const y = F.decode(forgetting(yardText(file)), landsBeside(file));
          return y === null ? [] : [F.reachedPlots(y).toSorted().join(",")];
        })
      : [],
  ),
].map((k) => k.split(","));
const [part = 0, parts = 1] = (process.argv.includes("--part") ? (flag("--part") ?? "0/1") : "0/1")
  .split("/")
  .map(Number);
const folder = dirname(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")));
const data = (f: string) => join(folder, f);
const world = readWorld(readFileSync(data("world.json"), "utf8"));
const ground = {
  size: world.size,
  ground: readGrey(readFileSync(data("ground.png"))).bytes,
  height: readGrey(readFileSync(data("height.png"))).bytes,
  // The generator's outlines where the world has them; a site is its box until then.
  sites: existsSync(data("sites.png")) ? readGrey(readFileSync(data("sites.png"))).bytes : null,
};

type Thing = (typeof DEPOSITS)[number] | "water" | "redwood";
const THING_OF = new Map(DEPOSITS.map((d) => [F.item(d) as number, d]));

/** What a goal is made from, and the step of land open when it is asked. */
const GOALS = F.NODES.filter((n) => n.tier <= 3).map((n, k, all) => {
  const research = new Set<string>();
  const add = (id: string): void => {
    const r = F.RESEARCH.find((q) => q.id === id);
    if (r === undefined || research.has(id)) return;
    research.add(id);
    for (const need of r.needs ?? []) add(need);
  };
  for (const id of n.needs ?? []) add(id);
  const goods = [
    ...Object.keys(n.want),
    ...[...research].flatMap((id) => Object.keys(F.RESEARCH.find((r) => r.id === id)?.cost ?? {})),
  ];
  const things = new Set<Thing>();
  for (const good of goods) {
    const thing = F.itemNamed(good);
    if (thing === null) throw new Error(`No thing ${good}.`);
    for (const g of groundIn(thing)) {
      const d = THING_OF.get(g);
      if (d !== undefined) things.add(d);
    }
  }
  if (n.tier >= 1) things.add("redwood");
  if (n.tier >= 2) things.add("water");
  const before = all.filter((m, j) => m.tier < n.tier || (m.tier === n.tier && m.kind === "lesson" && j < k));
  const open = Math.max(F.START.land ?? 0, ...before.map((m) => m.unlocks.land ?? 0));
  return { id: n.id, tier: n.tier, things: [...things], open };
});

/** A land as the check reads it, its yard plot and first ring: each plot's tiles, whether a redwood stands on it, and the yard plot. */
function readLand(land: F.Land) {
  const tiles = land.plots.map((): number[] => []);
  const redwood = land.plots.map(() => false);
  for (let i = 0; i < land.plot.length; i++) {
    const p = land.plot[i] ?? F.NONE;
    if ((land.plots[p]?.ring ?? 9) > 1 && land.plots[p]?.id !== F.YARD_PLOT) continue;
    tiles[p]?.push(i);
    if ((land.tree[i] ?? -1) >= 0) redwood[p] = true;
  }
  const yard = land.plots.findIndex((p) => p.id === F.YARD_PLOT);
  return { land, tiles, redwood, yard, reach: new Map<string, Reached>() };
}
type Read = ReturnType<typeof readLand>;

/**
 * What a yard reaches within some plots: each thing's tiles by their belt distance from the depot, its banks (tiles
 * beside the stream, where a waterwheel stands), and its room (tiles a piece may stand on).
 */
interface Reached {
  readonly lying: ReadonlyMap<Thing, readonly number[]>;
  readonly banks: number;
  readonly room: number;
}

/**
 * What lies on the yard's side of the stream within these plots, walked from the depot over tiles a piece may stand on
 * (no stream, no redwood), as a belt is laid, each tile's steps its belt distance. A pylon may stand on every tile of the
 * walk, so the depot's power reaches whatever a belt does. No tunnel is counted: tiers 0 to 3 can be played without the
 * one project that opens them.
 */
function reachedFrom(l: Read, held: readonly number[]): Reached {
  const key = held.toSorted((a, b) => a - b).join(",");
  const kept = l.reach.get(key);
  if (kept !== undefined) return kept;
  const { land } = l;
  const steps = new Int32Array(land.plot.length).fill(-2);
  for (const p of held)
    for (const i of l.tiles[p] ?? []) if (land.water[i] === 0 && (land.tree[i] ?? -1) < 0) steps[i] = -1;
  const start = land.depot[1] * land.w + land.depot[0];
  const todo = [start];
  steps[start] = 0;
  const lying = new Map<Thing, number[]>();
  let [banks, room] = [0, 0];
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    room++;
    const d = THING_OF.get(land.deposit[i] ?? F.NONE);
    if (d !== undefined) lying.set(d, [...(lying.get(d) ?? []), steps[i] ?? 0]);
    if (F.besideWater(land, i)) banks++;
    for (const j of [i - 1, i + 1, i - land.w, i + land.w])
      if (steps[j] === -1 && Math.abs((j % land.w) - (i % land.w)) <= 1) {
        steps[j] = (steps[i] ?? 0) + 1;
        todo.push(j);
      }
  }
  const got = { lying, banks, room };
  l.reach.set(key, got);
  return got;
}

/** A way to meet a goal: the plots it opens past those held, their Coins (the first ring never rises), and what it reaches. */
interface Way {
  readonly plots: number;
  readonly coins: number;
  readonly reached: Reached;
}

/** What a way must reach to stand with the guild's: of each thing as many tiles within as far a belt; as many banks; as much room. */
interface Need {
  readonly lying: ReadonlyMap<Thing, { readonly tiles: number; readonly steps: number }>;
  readonly banks: number;
  readonly room: number;
}

/** Up to `most` of these, every way. */
function* within<T>(from: readonly T[], most: number, at = 0, chosen: T[] = []): Generator<T[]> {
  yield chosen;
  if (chosen.length >= most) return;
  for (const [k, next] of from.entries()) if (k >= at) yield* within(from, most, k + 1, [...chosen, next]);
}

/**
 * The ways to meet a goal, opening at most `most` plots of steps 1 to `open` past the yard plot and those `held`, joined
 * to them: a redwood on them, and on the yard's side at least `banks` banks and what it is made from (`need`'s tiles
 * within its belt distance and room, else a tile of each).
 */
function waysOf(
  l: Read,
  things: readonly Thing[],
  open: number,
  banks: number,
  need: Need | null,
  held: readonly number[],
  most = Infinity,
): Way[] {
  const owned = [l.yard, ...held.filter((p) => p !== l.yard)];
  const can = l.land.plots.flatMap((p, k) =>
    p.step >= 1 && p.step <= open && (p.ring ?? 9) <= 1 && !owned.includes(k) ? [k] : [],
  );
  const dug = things.filter((t) => t !== "redwood" && t !== "water");
  const ways: Way[] = [];
  for (const chosen of within(can, most)) {
    const all = [...owned, ...chosen];
    // Joined: each chosen plot reached from the plots held through chosen plots.
    const joined = new Set(owned);
    for (let grew = true; grew;) {
      grew = false;
      for (const p of chosen)
        if (!joined.has(p) && (l.land.touch[p] ?? []).some((q) => joined.has(q))) {
          joined.add(p);
          grew = true;
        }
    }
    if (joined.size !== all.length) continue;
    if (things.includes("redwood") && !all.some((p) => l.redwood[p])) continue;
    const reached = reachedFrom(l, all);
    if (things.includes("water") && reached.banks < Math.max(banks, need?.banks ?? 0)) continue;
    if (need !== null && reached.room < need.room) continue;
    const enough = (t: Thing): boolean => {
      const n = need?.lying.get(t);
      const steps = reached.lying.get(t) ?? [];
      return n === undefined ? steps.length > 0 : steps.filter((d) => d <= n.steps).length >= n.tiles;
    };
    if (!dug.every(enough)) continue;
    ways.push({ plots: chosen.length, coins: chosen.reduce((a, p) => a + (l.land.plots[p]?.price ?? 0), 0), reached });
  }
  return ways;
}

/** The guild's way a goal is judged by: its cheapest (of those alike, the fewest plots, then the most tiles), and what a new yard must reach as it does. */
function judgedBy(ways: readonly Way[], things: readonly Thing[]): { way: Way; need: Need } | null {
  const total = (w: Way): number => [...w.reached.lying.values()].reduce((a, f) => a + f.length, 0);
  const best = ways.toSorted((a, b) => a.coins - b.coins || a.plots - b.plots || total(b) - total(a))[0];
  if (best === undefined) return null;
  const lying = new Map(
    things.flatMap((t) => {
      const steps = best.reached.lying.get(t);
      return steps === undefined ? [] : [[t, { tiles: steps.length, steps: Math.max(...steps) }] as const];
    }),
  );
  return {
    way: best,
    need: { lying, banks: things.includes("water") ? best.reached.banks : 0, room: best.reached.room },
  };
}

/** The guild's Coins a tile of each ring's plots (past its last, its last's). */
const GUILD_RATE = (ring: number): number => {
  const ours = F.LAND.plots.filter((p) => p.ring === Math.min(ring, Math.max(...F.LAND.plots.map((q) => q.ring))));
  return ours.reduce((a, p) => a + p.price, 0) / ours.reduce((a, p) => a + p.tiles, 0);
};

/** The prices of a new yard's role plots: the guild plots' whose roles they take (`ROLE_IDS`), priced as those. */
const ROLE_PRICES = new Set(ROLE_IDS.map((id) => F.LAND.plots.find((p) => p.id === id)?.price ?? -1));

/**
 * Each ring's Coins a tile on a land, of its natural plots, against the guild's: the furthest off of them, as a share,
 * for the rings it has whole (its outer ring is cut by the outline, and has only its cheapest plots). The guild plots a
 * land stamps are the guild's own, and a new yard's role plots are priced as the guild plots whose roles they take, so
 * neither is counted.
 */
function ringsApart(lp: F.LandParts, grown: boolean): { readonly apart: number; readonly ring: number } {
  const sums = new Map<number, { coins: number; tiles: number }>();
  const tiles = new Map<number, number>();
  for (const p of lp.plot) if (p !== F.NONE) tiles.set(p, (tiles.get(p) ?? 0) + 1);
  const stamped = new Set(F.LAND.plots.map((p) => p.id));
  lp.plots.forEach((p, k) => {
    if (p.ring < 1 || stamped.has(p.id) || (grown && p.ring === 1 && ROLE_PRICES.has(p.price))) return;
    const s = sums.get(p.ring) ?? { coins: 0, tiles: 0 };
    [s.coins, s.tiles] = [s.coins + p.price, s.tiles + (tiles.get(k) ?? 0)];
    sums.set(p.ring, s);
  });
  const whole = Math.max(...sums.keys()) - 1;
  let worst = { apart: 0, ring: 0 };
  for (const [ring, s] of sums) {
    if (ring > whole || ring > LAST) continue;
    const apart = Math.abs(s.coins / s.tiles / GUILD_RATE(ring) - 1);
    if (apart > worst.apart) worst = { apart, ring };
  }
  return worst;
}
const LAST = Math.max(...F.LAND.plots.map((q) => q.ring));

/** Natural Coins a tile may be off the guild's, in any ring of any land. */
const RATE_APART = 0.15;

const guild = readLand(F.LAND);
/** The guild's banks on the yard's side of the stream, on its plots that open by step 2: a new yard's waterwheels have as many. */
const GUILD_BANKS = reachedFrom(guild, [
  guild.yard,
  ...F.LAND.plots.flatMap((p) => (p.ring === 1 && p.step <= 2 ? [p.plot] : [])),
]).banks;
/** The plots of a land a yard holds that has reached these ids. */
const heldOn = (land: F.Land, reached: readonly string[]): number[] =>
  land.plots.flatMap((p, k) => (reached.includes(p.id) ? [k] : []));
/** The paths a yard comes to its land by: a new yard's (none held, the grown oval), and the stamped land of each set of plots held: the yard plot alone, and each real yard's. */
const PATHS: readonly { readonly name: string; readonly reached: readonly string[]; readonly grown: boolean }[] = [
  { name: "new", reached: [], grown: true },
  ...[[F.YARD_PLOT], ...REACHED.filter((r) => r.join(",") !== F.YARD_PLOT)].map((reached, k) => ({
    name: k === 0 ? "yard plot" : `real ${k}`,
    reached,
    grown: false,
  })),
];
// The guild's way each goal is judged by on each path, the plots held held on the guild land too; and what a land must reach as it does.
const judged = PATHS.map((path) =>
  GOALS.map((g) =>
    judgedBy(waysOf(guild, g.things, g.open, GUILD_BANKS, null, heldOn(F.LAND, path.reached)), g.things),
  ),
);
const fails = PATHS.map(() => GOALS.map(() => ({ worse: 0, none: 0, most: 0, mostCoins: 0 })));
const short = { yard: 0, redwoods: 0 };
const refusals = new Map<string, number>();
const rates = { lands: 0, notHeld: 0, refused: 0, off: 0, worst: 0, worstRing: 0 };
let [n, sites, waterLeast, banksLeast] = [-1, 0, Infinity, Infinity];
const homes = world.sites.flatMap((s, place) => (s.kind === "home" ? [{ s, place }] : []));
/** Notes a land's rings' Coins a tile against the guild's. */
const rated = (lp: F.LandParts, grown: boolean): void => {
  const { apart, ring } = ringsApart(lp, grown);
  rates.lands++;
  if (apart >= RATE_APART) rates.off++;
  if (apart > rates.worst) [rates.worst, rates.worstRing] = [apart, ring];
};
/** Judges every goal on a land against the guild's way on its path: one way of its own, no more plots or Coins, reaching as much. */
const goalsOn = (lp: F.LandParts, k: number, reached: readonly string[]): void => {
  const land = F.landOf(lp);
  const l = readLand(land);
  GOALS.forEach((g, j) => {
    const [theirs, f] = [judged[k]?.[j], fails[k]?.[j]];
    if (f === undefined || theirs === null || theirs === undefined) return;
    const ways = waysOf(l, g.things, g.open, GUILD_BANKS, theirs.need, heldOn(land, reached), theirs.way.plots);
    const fit = ways
      .filter((w) => w.coins <= theirs.way.coins)
      .toSorted((a, b) => a.coins - b.coins || a.plots - b.plots)[0];
    if (ways.length === 0) f.none++;
    else if (fit === undefined) f.worse++;
    else [f.most, f.mostCoins] = [Math.max(f.most, fit.plots), Math.max(f.mostCoins, fit.coins)];
  });
};
for (const { s, place } of homes) {
  if (++n % parts !== part) continue;
  sites++;
  const g0 = worldSiteGround(ground, s, place);
  PATHS.forEach((path, k) => {
    const rule = homeRule(path.reached, path.grown);
    if (!holds(g0, rule)) {
      rates.notHeld++;
      return;
    }
    const lp = landOr(g0, rule);
    if ("refused" in lp) {
      if (path.grown) refusals.set(lp.refused, (refusals.get(lp.refused) ?? 0) + 1);
      else rates.refused++;
      return;
    }
    rated(lp, path.grown);
    goalsOn(lp, k, path.reached);
    if (!path.grown) return;
    const l = readLand(F.landOf(lp));
    const ring1 = lp.plots.flatMap((p, j) => (p.ring === 1 && p.step <= 2 ? [j] : []));
    banksLeast = Math.min(banksLeast, reachedFrom(l, [l.yard, ...ring1]).banks);
    const count = (p: (i: number) => boolean): Record<string, number> => {
      const c: Record<string, number> = {};
      lp.deposit.forEach((v, i) => {
        const d = THING_OF.get(v);
        if (d !== undefined && p(i)) c[d] = (c[d] ?? 0) + 1;
      });
      return c;
    };
    const yard = count((i) => lp.plot[i] === 0);
    if (YARD_BEDS.some((b) => (yard[b.d] ?? 0) < b.tiles)) short.yard++;
    if (l.land.trees.filter((t) => lp.plots[lp.plot[t[0] ?? -1] ?? -1]?.ring === 1).length < FIRST_REDWOODS)
      short.redwoods++;
    const water = lp.water.reduce((a, v, i) => a + (v === 1 && lp.plots[lp.plot[i] ?? -1]?.ring === 1 ? 1 : 0), 0);
    waterLeast = Math.min(waterLeast, water);
  });
}
PATHS.forEach((path, k) =>
  GOALS.forEach((g, j) => {
    const f = fails[k]?.[j];
    const t = judged[k]?.[j];
    if (f === undefined || (f.worse === 0 && f.none === 0 && k > 0)) return;
    console.log(
      JSON.stringify({
        path: path.name,
        goal: g.id,
        step: g.open,
        things: g.things.join(" "),
        guild: t?.way.plots ?? null,
        guildCoins: t?.way.coins ?? null,
        guildRoom: t?.need.room ?? null,
        ...f,
      }),
    );
  }),
);
const refused = [...refusals.values()].reduce((a, b) => a + b, 0);
const goalFails = fails.flat().reduce((a, f) => a + f.worse + f.none, 0);
const failed =
  goalFails +
  short.yard +
  short.redwoods +
  (banksLeast < GUILD_BANKS ? 1 : 0) +
  rates.off +
  (refused * 20 >= sites ? refused : 0);
console.log(
  JSON.stringify({
    sites,
    failed,
    goalFails,
    outlines: ground.sites === null ? "boxes: sites.png not written yet" : "sites.png",
    paths: PATHS.length,
    // Sites not offered to a new yard: under 5% of home sites, or the check fails.
    refused,
    refusals: Object.fromEntries(refusals),
    guildCannot: PATHS.flatMap((path, k) =>
      GOALS.filter((_, j) => judged[k]?.[j] === null).map((g) => `${path.name}:${g.id}`),
    ),
    yardShort: short.yard,
    redwoodsShort: short.redwoods,
    guildBanks: GUILD_BANKS,
    banksLeast,
    ringWaterLeast: waterLeast,
    // Each whole ring's Coins a tile against the guild's, on every path's land.
    rates: { ...rates, worst: Math.round(rates.worst * 1000) / 10 },
  }),
);
process.exit(failed > 0 ? 1 : 0);
