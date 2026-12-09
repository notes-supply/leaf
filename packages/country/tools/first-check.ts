// bun packages/country/tools/first-check.ts [--yards <folder>] [--part k/n]
// A new yard's first land (`first.ts`) on every home site of today's world (its sites.png outlines where it has them,
// else each site's box, as the output says), against the guild homestead. For each goal of tiers 0 to 3 (lessons,
// projects, commissions, and the research a goal needs), the guild's cheapest way to meet it, by the steps open when it
// is asked: plots joined to the yard plot holding, on the yard's side of the stream (no tunnels: the culvert that opens
// them is a project a player may skip), what the goal is made from, a redwood to clear smog from tier 1, and from tier
// 2, where waterwheels come, as many banks on the yard's side as the guild's plots opening by step 2 have. A site fails
// a goal unless one way of its own opens no more plots, costs no more Coins, and reaches as many tiles of each thing as
// near the depot. Goals the guild cannot meet are listed. Also: the yard plot holds the guild yard's things; the first
// ring its redwoods, and each first bed on plots opening by its guild plot's step, no further out than the guild's;
// every ring's natural Coins a tile within 15% of the guild's, on new yards' lands and on the land each real yard's
// reached plots (`--yards`, read, never copied: counts only) would be given; sites refused counted, 5% or more fails.
// Exits 1 on any failure.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as F from "@sequoia-leaf/factory";
import { forgetting, landsBeside, yardsIn, yardText } from "@sequoia-leaf/factory/review/exact.ts";
import { readWorld } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { FIRST_BEDS, FIRST_REDWOODS, ROLE_IDS, YARD_BEDS } from "../src/first.ts";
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
    if ((land.plots[p]?.ring ?? 9) > 1) continue;
    tiles[p]?.push(i);
    if ((land.tree[i] ?? -1) >= 0) redwood[p] = true;
  }
  const yard = land.plots.findIndex((p) => p.id === F.YARD_PLOT);
  return { land, tiles, redwood, yard, reach: new Map<string, Reached>() };
}
type Read = ReturnType<typeof readLand>;

/** What a belt reaches from the yard plot within some plots: each thing's tiles by their squared tiles from the depot, and the banks (dry tiles with no redwood beside the stream, where a waterwheel stands). */
interface Reached {
  readonly lying: ReadonlyMap<Thing, readonly number[]>;
  readonly banks: number;
}

/**
 * What lies on the yard's side of the stream within these plots: reached from the yard plot over dry tiles of them, as
 * a belt is laid. No tunnel is counted: tiers 0 to 3 can be played without the one project that opens them.
 */
function reachedFrom(l: Read, held: readonly number[]): Reached {
  const key = held.join(",");
  const kept = l.reach.get(key);
  if (kept !== undefined) return kept;
  const { land } = l;
  const on = new Uint8Array(land.plot.length);
  for (const p of held) for (const i of l.tiles[p] ?? []) if (land.water[i] === 0) on[i] = 1;
  const todo = (l.tiles[l.yard] ?? []).filter((i) => on[i] === 1);
  for (const i of todo) on[i] = 2;
  const lying = new Map<Thing, number[]>();
  let banks = 0;
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    const d = THING_OF.get(land.deposit[i] ?? F.NONE);
    const far = ((i % land.w) - land.depot[0]) ** 2 + (Math.floor(i / land.w) - land.depot[1]) ** 2;
    if (d !== undefined) lying.set(d, [...(lying.get(d) ?? []), far]);
    if ((land.tree[i] ?? -1) < 0 && F.besideWater(land, i)) banks++;
    for (const j of [i - 1, i + 1, i - land.w, i + land.w])
      if (on[j] === 1 && Math.abs((j % land.w) - (i % land.w)) <= 1) {
        on[j] = 2;
        todo.push(j);
      }
  }
  const got = { lying, banks };
  l.reach.set(key, got);
  return got;
}

/** A way to meet a goal: the plots opened past the yard plot, their Coins (the first ring never rises), and what it reaches. */
interface Way {
  readonly plots: number;
  readonly coins: number;
  readonly reached: Reached;
}

/**
 * Every way to meet a goal with plots past the yard plot of steps 1 to `open`, joined to it: a redwood on them, at
 * least `banks` banks on the yard's side, and of each thing it is made from on the yard's side, at least the tiles
 * `need` says within its distance of the depot (else one).
 */
function waysOf(
  l: Read,
  things: readonly Thing[],
  open: number,
  banks: number,
  need: ReadonlyMap<Thing, { readonly tiles: number; readonly far: number }> | null,
): Way[] {
  const can = l.land.plots.flatMap((p, k) => (p.step >= 1 && p.step <= open && (p.ring ?? 9) <= 1 ? [k] : []));
  const dug = things.filter((t) => t !== "redwood" && t !== "water");
  const ways: Way[] = [];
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
    const reached = reachedFrom(l, held);
    if (things.includes("water") && reached.banks < banks) continue;
    const enough = (t: Thing): boolean => {
      const n = need?.get(t);
      const fars = reached.lying.get(t) ?? [];
      return n === undefined ? fars.length > 0 : fars.filter((f) => f <= n.far).length >= n.tiles;
    };
    if (!dug.every(enough)) continue;
    ways.push({ plots: chosen.length, coins: chosen.reduce((a, p) => a + (l.land.plots[p]?.price ?? 0), 0), reached });
  }
  return ways;
}

/** The guild's way a goal is judged by: its cheapest (of those alike, the fewest plots, then the most tiles), and what a new yard must reach as it does. */
function judgedBy(ways: readonly Way[], things: readonly Thing[]) {
  const total = (w: Way): number => [...w.reached.lying.values()].reduce((a, f) => a + f.length, 0);
  const best = ways.toSorted((a, b) => a.coins - b.coins || a.plots - b.plots || total(b) - total(a))[0];
  if (best === undefined) return null;
  const need = new Map(
    things.flatMap((t) => {
      const fars = best.reached.lying.get(t);
      return fars === undefined ? [] : [[t, { tiles: fars.length, far: Math.max(...fars) }] as const];
    }),
  );
  return { way: best, need };
}

/** The guild's Coins a tile of each ring's plots (past its last, its last's). */
const GUILD_RATE = (ring: number): number => {
  const ours = F.LAND.plots.filter((p) => p.ring === Math.min(ring, Math.max(...F.LAND.plots.map((q) => q.ring))));
  return ours.reduce((a, p) => a + p.price, 0) / ours.reduce((a, p) => a + p.tiles, 0);
};

/** The prices of a new yard's role plots: the guild plots' whose roles they take (`ROLE_IDS`), priced as those. */
const ROLE_PRICES = new Set(ROLE_IDS.map((id) => F.LAND.plots.find((p) => p.id === id)?.price ?? -1));

/**
 * Each ring's Coins a tile on a land, of its natural plots, against the guild's: the furthest off of them, as a share.
 * The guild plots a land stamps are the guild's own, and a new yard's role plots are priced as the guild plots whose
 * roles they take (first ring, those prices exactly), so neither is counted.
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
  let worst = { apart: 0, ring: 0 };
  for (const [ring, s] of sums) {
    const apart = Math.abs(s.coins / s.tiles / GUILD_RATE(ring) - 1);
    if (apart > worst.apart) worst = { apart, ring };
  }
  return worst;
}

/** Natural Coins a tile may be off the guild's, in any ring of any land. */
const RATE_APART = 0.15;

const guild = readLand(F.LAND);
/** The guild's banks on the yard's side of the stream, on its plots that open by step 2: a new yard's waterwheels have as many. */
const GUILD_BANKS = reachedFrom(guild, [
  guild.yard,
  ...F.LAND.plots.flatMap((p) => (p.ring === 1 && p.step <= 2 ? [p.plot] : [])),
]).banks;
// The guild's way each goal is judged by, and what a new yard must reach as it does.
const judged = GOALS.map((g) => judgedBy(waysOf(guild, g.things, g.open, GUILD_BANKS, null), g.things));
const fails = GOALS.map(() => ({ worse: 0, none: 0, most: 0, mostCoins: 0 }));
const short = { yard: 0, redwoods: 0, reach: new Map<string, number>() };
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
for (const { s, place } of homes) {
  if (++n % parts !== part) continue;
  sites++;
  const g0 = worldSiteGround(ground, s, place);
  // The stamped path: the land each real yard's reached plots would be given here.
  for (const reached of REACHED) {
    const rule = homeRule(reached, false);
    if (!holds(g0, rule)) {
      rates.notHeld++;
      continue;
    }
    const made = landOr(g0, rule);
    if ("refused" in made) rates.refused++;
    else rated(made, false);
  }
  const lp = landOr(g0, homeRule());
  if ("refused" in lp) {
    refusals.set(lp.refused, (refusals.get(lp.refused) ?? 0) + 1);
    continue;
  }
  rated(lp, true);
  const l = readLand(F.landOf(lp));
  GOALS.forEach((g, k) => {
    const [theirs, f] = [judged[k], fails[k]];
    if (f === undefined || theirs === null || theirs === undefined) return;
    // One way, no more plots and no more Coins than the guild's, reaching what it reaches as near the depot.
    const ways = waysOf(l, g.things, g.open, GUILD_BANKS, theirs.need);
    const fit = ways
      .filter((w) => w.plots <= theirs.way.plots && w.coins <= theirs.way.coins)
      .toSorted((a, b) => a.coins - b.coins || a.plots - b.plots)[0];
    if (ways.length === 0) f.none++;
    else if (fit === undefined) f.worse++;
    else [f.most, f.mostCoins] = [Math.max(f.most, fit.plots), Math.max(f.mostCoins, fit.coins)];
  });
  const ring1 = lp.plots.flatMap((p, k) => (p.ring === 1 && p.step <= 2 ? [k] : []));
  const banks = reachedFrom(l, [l.yard, ...ring1]).banks;
  banksLeast = Math.min(banksLeast, banks);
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
  // Each first bed on plots opening by its guild plot's step, every tile counted as near the depot as the guild's furthest.
  const stepOf = { opener: 1, stream: 2, resin: 3 } as const;
  const far = (i: number): number => ((i % lp.w) - lp.depot[0]) ** 2 + (Math.floor(i / lp.w) - lp.depot[1]) ** 2;
  for (const b of FIRST_BEDS) {
    const early = (i: number): boolean => {
      const p = lp.plots[lp.plot[i] ?? -1];
      return p?.ring === 1 && p.step <= stepOf[b.role];
    };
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
      guild: judged[k]?.way.plots ?? null,
      guildCoins: judged[k]?.way.coins ?? null,
      guildTiles: Object.fromEntries([...(judged[k]?.need ?? [])].map(([t, v]) => [t, v.tiles])),
      ...fails[k],
    }),
  ),
);
const refused = [...refusals.values()].reduce((a, b) => a + b, 0);
const failed =
  fails.reduce((a, f) => a + f.worse + f.none, 0) +
  short.yard +
  short.redwoods +
  short.reach.size +
  (banksLeast < GUILD_BANKS ? 1 : 0) +
  rates.off +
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
    guildCannot: GOALS.filter((_, k) => judged[k] === null).map((g) => g.id),
    yardShort: short.yard,
    redwoodsShort: short.redwoods,
    reachShort: Object.fromEntries(short.reach),
    // Banks a waterwheel may stand on, on the yard's side, on plots opening by step 2: at least the guild's.
    guildBanks: GUILD_BANKS,
    banksLeast,
    waterGoals: wet.length,
    waterGoalsWorse: wet.reduce((a, f) => a + (f?.worse ?? 0) + (f?.none ?? 0), 0),
    ringWaterLeast: waterLeast,
    // Each ring's Coins a tile against the guild's, on new yards' lands and the 45 real yards' stamped ones.
    rates: { ...rates, worst: Math.round(rates.worst * 1000) / 10, reachedSets: REACHED.length },
  }),
);
process.exit(failed > 0 ? 1 : 0);
