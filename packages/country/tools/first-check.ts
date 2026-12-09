// bun packages/country/tools/first-check.ts [--part k/n]
// A new yard's first land (`first.ts`) on every home site of today's world (its sites.png outlines where it has them,
// else each site's box, as the output says), against the guild homestead. For each goal of tiers 0 to 3 (lessons,
// projects, commissions, and the research a goal needs): the fewest plots a yard opens, by the steps open when it is
// asked, joined to the yard plot, and the fewest Coins they cost (the first ring never rises), that hold what the goal is
// made from on the yard's side of the stream, as many tiles of each as the guild's cheapest way has (no tunnels: the
// culvert that opens them is a project a player may skip), a redwood to clear smog from tier 1, and from tier 2, where
// waterwheels come, as many banks a waterwheel may stand on as the guild's plots opening by step 2 have. A site
// fails a goal where it needs more plots or more Coins than the guild land, or cannot meet one the guild can; goals the guild cannot
// meet are listed. Also: the yard plot holds the guild yard's things, the first ring its redwoods, and its sand, clay
// and resin lie on plots opening by step 2, no further from the depot than the guild's furthest of each. Sites the land
// maker refuses are counted; 5% of home sites or more fails. Exits 1 on any failure.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as F from "@sequoia-leaf/factory";
import { readWorld } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { FIRST_BEDS, FIRST_REDWOODS, YARD_BEDS } from "../src/first.ts";
import { groundIn } from "../src/rings.ts";
import { DEPOSITS, homeRule } from "../src/rule.ts";
import { landOr } from "../src/site.ts";
import { worldSiteGround } from "../src/world.ts";

const [part = 0, parts = 1] = (process.argv.includes("--part") ? (process.argv.at(-1) ?? "0/1") : "0/1")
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

/**
 * A land as the check reads it, its yard plot and first ring: each plot's tiles, steps, the things lying in it, whether
 * a redwood stands on it, and its banks (dry tiles with no redwood, beside the stream: where a waterwheel may stand).
 */
function readLand(land: F.Land) {
  const tiles = land.plots.map((): number[] => []);
  const redwood = land.plots.map(() => false);
  const banks = land.plots.map(() => 0);
  for (let i = 0; i < land.plot.length; i++) {
    const p = land.plot[i] ?? F.NONE;
    if ((land.plots[p]?.ring ?? 9) > 1) continue;
    tiles[p]?.push(i);
    const tree = (land.tree[i] ?? -1) >= 0;
    if (tree) redwood[p] = true;
    if (land.water[i] === 0 && !tree && F.besideWater(land, i)) banks[p] = (banks[p] ?? 0) + 1;
  }
  const yard = land.plots.findIndex((p) => p.id === F.YARD_PLOT);
  return { land, tiles, redwood, banks, yard, reach: new Map<string, Map<Thing, number>>() };
}
type Read = ReturnType<typeof readLand>;

/**
 * How many tiles of each thing lie on the yard's side of the stream within these plots: reached from the yard plot over
 * dry tiles of them, as a belt is laid. No tunnel is counted: tiers 0 to 3 can be played without the one project that
 * opens them.
 */
function reachedFrom(l: Read, held: readonly number[]): Map<Thing, number> {
  const key = held.join(",");
  const kept = l.reach.get(key);
  if (kept !== undefined) return kept;
  const { land } = l;
  const on = new Uint8Array(land.plot.length);
  for (const p of held) for (const i of l.tiles[p] ?? []) if (land.water[i] === 0) on[i] = 1;
  const todo = (l.tiles[l.yard] ?? []).filter((i) => on[i] === 1);
  for (const i of todo) on[i] = 2;
  const found = new Map<Thing, number>();
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    const d = THING_OF.get(land.deposit[i] ?? F.NONE);
    if (d !== undefined) found.set(d, (found.get(d) ?? 0) + 1);
    for (const j of [i - 1, i + 1, i - land.w, i + land.w])
      if (on[j] === 1 && Math.abs((j % land.w) - (i % land.w)) <= 1) {
        on[j] = 2;
        todo.push(j);
      }
  }
  l.reach.set(key, found);
  return found;
}

/** A way to meet a goal: the plots opened past the yard plot, their Coins (the first ring never rises), and the tiles of each thing on the yard's side. */
interface Way {
  readonly plots: number;
  readonly coins: number;
  readonly lying: ReadonlyMap<Thing, number>;
}

/**
 * The ways to meet a goal with plots past the yard plot of steps 1 to `open`, joined to it: its things on the yard's
 * side of the stream (at least `amounts` tiles of each, else one), a redwood, and at least `banks` banks. Gives the
 * cheapest in Coins (of those alike, the fewest plots, then the most tiles), and the fewest plots; null where none.
 */
function meet(
  l: Read,
  things: readonly Thing[],
  open: number,
  banks: number,
  amounts: ReadonlyMap<Thing, number> | null,
): { readonly cheapest: Way; readonly fewest: Way } | null {
  const can = l.land.plots.flatMap((p, k) => (p.step >= 1 && p.step <= open && (p.ring ?? 9) <= 1 ? [k] : []));
  let [cheapest, fewest]: [Way | null, Way | null] = [null, null];
  const total = (w: Way): number => [...w.lying.values()].reduce((a, b) => a + b, 0);
  for (let mask = 0; mask < 1 << can.length; mask++) {
    const chosen = can.filter((_, b) => (mask >> b) & 1);
    const held = [l.yard, ...chosen];
    // Joined: each chosen plot reached from the yard plot through chosen plots.
    const joined = new Set([l.yard]);
    for (let grew = true; grew;) {
      grew = false;
      for (const p of chosen)
        if (!joined.has(p) && (l.land.touch[p] ?? []).some((q) => joined.has(q))) {
          joined.add(p);
          grew = true;
        }
    }
    if (joined.size !== held.length) continue;
    if (things.includes("redwood") && !held.some((p) => l.redwood[p])) continue;
    if (things.includes("water") && held.reduce((a, p) => a + (l.banks[p] ?? 0), 0) < banks) continue;
    const lying = reachedFrom(l, held);
    const dug = things.filter((t) => t !== "redwood" && t !== "water");
    if (!dug.every((t) => (lying.get(t) ?? 0) >= Math.max(1, amounts?.get(t) ?? 0))) continue;
    const way: Way = {
      plots: chosen.length,
      coins: chosen.reduce((a, p) => a + (l.land.plots[p]?.price ?? 0), 0),
      lying: new Map(dug.map((t) => [t, lying.get(t) ?? 0])),
    };
    if (
      cheapest === null ||
      way.coins < cheapest.coins ||
      (way.coins === cheapest.coins &&
        (way.plots < cheapest.plots || (way.plots === cheapest.plots && total(way) > total(cheapest))))
    )
      cheapest = way;
    if (fewest === null || way.plots < fewest.plots) fewest = way;
  }
  return cheapest === null || fewest === null ? null : { cheapest, fewest };
}

const guild = readLand(F.LAND);
/** The guild's banks on its plots that open by step 2: what a new yard's waterwheels must have as many of. */
const GUILD_BANKS = guild.banks.reduce((a, b, p) => a + ((F.LAND.plots[p]?.step ?? 9) <= 2 ? b : 0), 0);
// The guild's ways, and what a new yard must match: as few plots, as few Coins, and the tiles of each thing the guild's
// cheapest way has on the yard's side.
const guildWays = GOALS.map((g) => meet(guild, g.things, g.open, GUILD_BANKS, null));
const fails = GOALS.map(() => ({ worse: 0, dearer: 0, none: 0, most: 0, mostCoins: 0 }));
const short = { yard: 0, redwoods: 0, banks: 0, reach: new Map<string, number>() };
const refusals = new Map<string, number>();
let [n, sites, waterLeast, banksLeast] = [-1, 0, Infinity, Infinity];
const homes = world.sites.flatMap((s, place) => (s.kind === "home" ? [{ s, place }] : []));
for (const { s, place } of homes) {
  if (++n % parts !== part) continue;
  sites++;
  const lp = landOr(worldSiteGround(ground, s, place), homeRule());
  if ("refused" in lp) {
    refusals.set(lp.refused, (refusals.get(lp.refused) ?? 0) + 1);
    continue;
  }
  const l = readLand(F.landOf(lp));
  GOALS.forEach((g, k) => {
    const [theirs, f] = [guildWays[k], fails[k]];
    if (f === undefined || theirs === null || theirs === undefined) return;
    const ours = meet(l, g.things, g.open, GUILD_BANKS, theirs.cheapest.lying);
    if (ours === null) f.none++;
    else {
      [f.most, f.mostCoins] = [Math.max(f.most, ours.fewest.plots), Math.max(f.mostCoins, ours.cheapest.coins)];
      if (ours.fewest.plots > theirs.fewest.plots) f.worse++;
      if (ours.cheapest.coins > theirs.cheapest.coins) f.dearer++;
    }
  });
  const banks = l.banks.reduce((a, b, p) => a + ((lp.plots[p]?.step ?? 9) <= 2 ? b : 0), 0);
  banksLeast = Math.min(banksLeast, banks);
  if (banks < GUILD_BANKS) short.banks++;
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
  // Sand, clay and resin: on plots opening by step 2, every tile counted as near the depot as the guild's furthest.
  const early = (i: number): boolean => {
    const p = lp.plots[lp.plot[i] ?? -1];
    return p?.ring === 1 && p.step <= 2;
  };
  const far = (i: number): number => ((i % lp.w) - lp.depot[0]) ** 2 + (Math.floor(i / lp.w) - lp.depot[1]) ** 2;
  for (const b of FIRST_BEDS) {
    const near = count((i) => early(i) && far(i) <= b.far);
    if ((near[b.d] ?? 0) < b.tiles) short.reach.set(b.d, (short.reach.get(b.d) ?? 0) + 1);
  }
  if (l.land.trees.filter((t) => lp.plots[lp.plot[t[0] ?? -1] ?? -1]?.ring === 1).length < FIRST_REDWOODS)
    short.redwoods++;
  const water = lp.water.reduce((a, v, i) => a + (v === 1 && lp.plots[lp.plot[i] ?? -1]?.ring === 1 ? 1 : 0), 0);
  waterLeast = Math.min(waterLeast, water);
}
GOALS.forEach((g, k) =>
  console.log(
    JSON.stringify({
      goal: g.id,
      tier: g.tier,
      step: g.open,
      things: g.things.join(" "),
      guild: guildWays[k]?.fewest.plots ?? null,
      guildCoins: guildWays[k]?.cheapest.coins ?? null,
      guildTiles: Object.fromEntries(guildWays[k]?.cheapest.lying ?? []),
      ...fails[k],
    }),
  ),
);
const refused = [...refusals.values()].reduce((a, b) => a + b, 0);
const failed =
  fails.reduce((a, f) => a + f.worse + f.dearer + f.none, 0) +
  short.yard +
  short.redwoods +
  short.banks +
  short.reach.size +
  (refused * 20 >= sites ? refused : 0);
const wet = GOALS.flatMap((g, k) => (g.things.includes("water") ? [fails[k]] : []));
console.log(
  JSON.stringify({
    sites,
    failed,
    outlines: ground.sites === null ? "boxes: sites.png not written yet" : "sites.png",
    // Sites not offered to a new yard: under 5% of home sites, or the check fails.
    refused,
    refusals: Object.fromEntries(refusals),
    guildCannot: GOALS.filter((_, k) => guildWays[k] === null).map((g) => g.id),
    yardShort: short.yard,
    redwoodsShort: short.redwoods,
    reachShort: Object.fromEntries(short.reach),
    // Water by banks a waterwheel may stand on, on plots opening by step 2: at least the guild's.
    guildBanks: GUILD_BANKS,
    banksLeast,
    banksShort: short.banks,
    waterGoals: wet.length,
    waterGoalsWorse: wet.reduce((a, f) => a + (f?.worse ?? 0) + (f?.dearer ?? 0) + (f?.none ?? 0), 0),
    ringWaterLeast: waterLeast,
  }),
);
process.exit(failed > 0 ? 1 : 0);
