// bun packages/country/tools/first-check.ts [--yards <folder>] [--part k/n]
// A new yard's first land (`first.ts`) on every home site of today's world (its sites.png outlines where it has them,
// else each site's box, as the output says), against the guild homestead. For each goal of tiers 0 to 3 (lessons,
// projects, commissions, and the research a goal needs), the guild's cheapest way to meet it, by the steps open when it
// is asked: plots joined to the yard plot holding, on the yard's side of the stream (no tunnels: the culvert that opens
// them is a project a player may skip), what the goal is made from, a redwood to clear smog from tier 1, and from tier
// 2, where waterwheels come, as many banks on the yard's side as the guild's plots opening by step 2 have. A site fails
// a goal unless one way of its own opens no more plots, costs no more Coins, and reaches as many tiles of each thing as
// near the depot by belt, as much room, and as many banks: on a new yard's land (a built yard keeps the whole guild
// homestead, so its goals are the guild's). Goals the guild cannot meet are listed. Also: the yard plot holds the guild
// yard's things and the first ring its redwoods; every ring from the second, on every path a yard comes to its land by
// (a new yard's, a built yard holding its yard plot alone, and each real yard's reached plots: `--yards`, read, never
// copied, counts only), its natural plots cost the guild ring's price curve for as many tiles, each rounded up; sites
// refused counted, 5% or more fails.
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
import { fits, landOr, ruleNeeds } from "../src/site.ts";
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
  readonly chosen: readonly number[];
  readonly reached: Reached;
}

/**
 * What a way must reach to stand with the guild's: of each thing as many tiles, their belt distances from the depot
 * summed no more than the guild's (the nearest of them); as many banks; as much room.
 */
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
      if (n === undefined) return steps.length > 0;
      const nearest = steps.toSorted((a, b) => a - b).slice(0, n.tiles);
      return nearest.length >= n.tiles && nearest.reduce((a, d) => a + d, 0) <= n.steps;
    };
    if (!dug.every(enough)) continue;
    const coins = chosen.reduce((a, p) => a + (l.land.plots[p]?.price ?? 0), 0);
    ways.push({ plots: chosen.length, coins, chosen, reached });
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
      return steps === undefined
        ? []
        : [[t, { tiles: steps.length, steps: steps.reduce((a, d) => a + d, 0) }] as const];
    }),
  );
  return {
    way: best,
    need: { lying, banks: things.includes("water") ? best.reached.banks : 0, room: best.reached.room },
  };
}

const LAST = Math.max(...F.LAND.plots.map((q) => q.ring));

/** How far, as a share, buying a ring's natural plots with the rise may come from buying the guild's for as many tiles. */
const RISE_APART = 0.1;

/**
 * Each ring from the second, its natural plots bought nearest first with the rise (`plotPrice`'s, by area), against the
 * guild ring's plots it stands for, cheapest first (the dearest past them), bought one by one for as many tiles, the
 * rise from the same land owned. Gives the rings further apart than `RISE_APART`, and the furthest as a share.
 */
function riseApart(lp: F.LandParts, taken: ReadonlySet<string>): { readonly off: number; readonly apart: number } {
  const guildIds = new Set(F.LAND.plots.map((p) => p.id));
  const tiles = new Map<number, number>();
  for (const p of lp.plot) if (p !== F.NONE) tiles.set(p, (tiles.get(p) ?? 0) + 1);
  const laid = lp.plots.reduce(
    (a, p, k) => a + (guildIds.has(p.id) && p.ring >= F.RISE.from ? (tiles.get(k) ?? 0) : 0),
    0,
  );
  let [n, ng, off, apart] = [laid / F.RISE.tiles, laid / F.RISE.tiles, 0, 0];
  for (const ring of [...new Set(lp.plots.map((p) => p.ring))]
    .filter((r) => r >= F.RISE.from)
    .toSorted((a, b) => a - b)) {
    let [nat, theirs, left] = [0, 0, 0];
    lp.plots.forEach((p, k) => {
      if (p.ring !== ring || guildIds.has(p.id)) return;
      const span = (tiles.get(k) ?? 0) / F.RISE.tiles;
      nat += F.risenOver(p.price, n, span);
      n += span;
      left += tiles.get(k) ?? 0;
    });
    const all = F.LAND.plots.filter((q) => q.ring === Math.min(ring, LAST));
    const line = (ring > LAST ? [] : all.filter((q) => !taken.has(q.id))).toSorted((a, b) => a.price - b.price);
    const dearest = Math.max(...(line.length > 0 ? line : all).map((q) => q.price));
    for (let k = 0; left > 0; k++) {
      const piece = Math.min(F.RISE.tiles, left);
      theirs += F.risen(((line[k]?.price ?? dearest) * piece) / F.RISE.tiles, ng);
      [ng, left] = [ng + piece / F.RISE.tiles, left - piece];
    }
    const share = theirs > 0 ? Math.abs(nat / theirs - 1) : 0;
    if (share > RISE_APART) off++;
    apart = Math.max(apart, share);
  }
  return { off, apart };
}

/** The step a price is rounded up to: its second figure. */
const priceStep = (v: number): number => 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, v))) - 1);

/**
 * Each ring's natural plots against the guild ring's price curve by area: what as many tiles of the guild plots the land
 * does not lay (stamped, or taken by a role plot), cheapest first, cost, the dearest past them, and past the last ring
 * the last's dearest. The ring's natural plots must cost that, each rounded up to its price's second figure, and no more.
 * Gives the rings off it, and the furthest off as a share.
 */
function offCurve(lp: F.LandParts, grown: boolean): { readonly off: number; readonly apart: number } {
  const ids = new Set(lp.plots.map((p) => p.id));
  const guildIds = new Set(F.LAND.plots.map((p) => p.id));
  const tiles = new Map<number, number>();
  for (const p of lp.plot) if (p !== F.NONE) tiles.set(p, (tiles.get(p) ?? 0) + 1);
  // A new yard's role plots come right after its yard plot, in `ROLE_IDS`' order, each priced as that guild plot.
  const isRole = (k: number): boolean => grown && k >= 1 && k <= ROLE_IDS.length;
  const taken = new Set([...ids].filter((id) => guildIds.has(id)));
  if (grown) for (const id of ROLE_IDS) taken.add(id);
  const rings = new Map<number, { paid: number; tiles: number; slack: number }>();
  lp.plots.forEach((p, k) => {
    // From the second ring on every path; the first too on a new yard's land, whose first ring is natural.
    if (p.ring < (grown ? 1 : 2) || guildIds.has(p.id) || isRole(k)) return;
    const r = rings.get(p.ring) ?? { paid: 0, tiles: 0, slack: 0 };
    [r.paid, r.tiles, r.slack] = [r.paid + p.price, r.tiles + (tiles.get(k) ?? 0), r.slack + priceStep(p.price)];
    rings.set(p.ring, r);
  });
  let [off, apart] = [0, 0];
  // Each role plot costs its guild plot's price.
  if (grown)
    ROLE_IDS.forEach((id, k) => {
      if (lp.plots[k + 1]?.price !== F.LAND.plots.find((p) => p.id === id)?.price) off++;
    });
  for (const [ring, r] of rings) {
    const all = F.LAND.plots.filter((q) => q.ring === Math.min(ring, LAST)).map((q) => ({ id: q.id, price: q.price }));
    const left = ring > LAST ? [] : all.filter((q) => !taken.has(q.id)).toSorted((a, b) => a.price - b.price);
    // Past the line, its own dearest (the ring's dearest where the land lays every guild plot of it).
    const dearest = Math.max(...(left.length > 0 ? left : all).map((q) => q.price));
    let exact = 0;
    for (let t = 0; t < r.tiles; t++) exact += (left[Math.floor(t / 192)]?.price ?? dearest) / 192;
    const share = r.paid / exact - 1;
    if (r.paid < exact - 0.5 || r.paid > exact + r.slack) off++;
    apart = Math.max(apart, Math.abs(share));
  }
  return { off, apart };
}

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
/**
 * The goals in order, as a player meets them, each opening what it needs past what the goals before it opened, which is
 * held for the next: on a land, from the plots `held`, the way `pick` takes. Gives each goal's way (null where none is),
 * and the plots and Coins opened by then.
 */
function inOrder(
  held: readonly number[],
  pick: (
    g: (typeof GOALS)[number],
    k: number,
    owned: readonly number[],
    spent: { plots: number; coins: number },
  ) => Way | null,
): ({ way: Way; plots: number; coins: number } | null)[] {
  const owned = [...held];
  const spent = { plots: 0, coins: 0 };
  return GOALS.map((g, k) => {
    const way = pick(g, k, owned, spent);
    if (way === null) return null;
    owned.push(...way.chosen);
    [spent.plots, spent.coins] = [spent.plots + way.plots, spent.coins + way.coins];
    return { way, plots: spent.plots, coins: spent.coins };
  });
}
// What each goal needs, as the guild's cheapest way from its yard plot alone reaches it; and the guild's goals in order,
// each its cheapest way past what the goals before it opened: the plots and Coins opened by then.
const needs: (Need | null)[] = GOALS.map(
  (g) => judgedBy(waysOf(guild, g.things, g.open, GUILD_BANKS, null, [guild.yard]), g.things)?.need ?? null,
);
const guildRun = inOrder(
  heldOn(F.LAND, [F.YARD_PLOT]),
  (g, _k, owned) => judgedBy(waysOf(guild, g.things, g.open, GUILD_BANKS, null, owned), g.things)?.way ?? null,
);
const fails = PATHS.map(() => GOALS.map(() => ({ worse: 0, none: 0, most: 0, mostCoins: 0 })));
const short = { yard: 0, redwoods: 0 };
const refusals = new Map<string, number>();
/** The home sites the land maker accepts for a new yard: the homes there are after refusals. */
const accepted: number[] = [];
const rates = { lands: 0, notHeld: 0, refused: 0, ringsOff: 0, worst: 0, risenOff: 0, risenWorst: 0 };
let [n, sites, waterLeast, banksLeast] = [-1, 0, Infinity, Infinity];
const homes = world.sites.flatMap((s, place) => (s.kind === "home" ? [{ s, place }] : []));
/** Notes a land's rings against the guild's price curve. */
const rated = (lp: F.LandParts, grown: boolean): void => {
  const { off, apart } = offCurve(lp, grown);
  rates.lands++;
  rates.ringsOff += off;
  rates.worst = Math.max(rates.worst, apart);
  const guildIds = new Set(F.LAND.plots.map((p) => p.id));
  const taken = new Set([...lp.plots.map((p) => p.id).filter((id) => guildIds.has(id)), ...(grown ? ROLE_IDS : [])]);
  const risen = riseApart(lp, taken);
  rates.risenOff += risen.off;
  rates.risenWorst = Math.max(rates.risenWorst, risen.apart);
};
/** Whether these plots (the yard plot's and those opened, by step `open` and before) meet a goal as `need` says, joined to the yard plot. */
function meets(l: Read, opened: readonly number[], g: (typeof GOALS)[number], need: Need): boolean {
  const open = opened.filter((p) => (l.land.plots[p]?.step ?? 9) <= g.open);
  const joined = new Set([l.yard]);
  for (let grew = true; grew;) {
    grew = false;
    for (const p of open)
      if (!joined.has(p) && (l.land.touch[p] ?? []).some((q) => joined.has(q))) {
        joined.add(p);
        grew = true;
      }
  }
  const all = [...joined];
  if (g.things.includes("redwood") && !all.some((p) => l.redwood[p])) return false;
  const reached = reachedFrom(l, all);
  if (g.things.includes("water") && reached.banks < Math.max(GUILD_BANKS, need.banks)) return false;
  if (reached.room < need.room) return false;
  return [...need.lying].every(([t, owed]) => {
    const nearest = (reached.lying.get(t) ?? []).toSorted((a, b) => a - b).slice(0, owed.tiles);
    return nearest.length >= owed.tiles && nearest.reduce((a, d) => a + d, 0) <= owed.steps;
  });
}

/**
 * Judges a new yard's goals together, in order: by each goal, the cheapest plots that meet it and every goal before it
 * (each by the steps open when it is asked), as a player who plans buys them, no more plots and no more Coins than the
 * guild has opened by then.
 */
const goalsOn = (lp: F.LandParts, k: number): void => {
  const land = F.landOf(lp);
  const l = readLand(land);
  const can = land.plots.flatMap((p, j) => (p.step >= 1 && p.step <= 4 && p.ring <= 1 ? [j] : []));
  GOALS.forEach((_g, j) => {
    const [theirs, f] = [guildRun[j], fails[k]?.[j]];
    if (f === undefined || theirs === null || theirs === undefined) return;
    let best: { plots: number; coins: number } | null = null;
    for (const chosen of within(can, theirs.plots)) {
      const coins = chosen.reduce((a, p) => a + (land.plots[p]?.price ?? 0), 0);
      if (coins > theirs.coins || (best !== null && coins >= best.coins)) continue;
      const ok = GOALS.slice(0, j + 1).every((h, m) => {
        const need = needs[m];
        return need === null || need === undefined || meets(l, chosen, h, need);
      });
      if (ok) best = { plots: chosen.length, coins };
    }
    if (best === null) f.worse++;
    else [f.most, f.mostCoins] = [Math.max(f.most, best.plots), Math.max(f.mostCoins, best.coins)];
  });
};
for (const { s, place } of homes) {
  if (++n % parts !== part) continue;
  sites++;
  const g0 = worldSiteGround(ground, s, place);
  PATHS.forEach((path, k) => {
    const rule = homeRule(path.reached, path.grown);
    if (!fits(s, ruleNeeds(rule))) {
      // A new yard not offered a site that cannot hold the homestead: a refusal, counted in the guard.
      if (path.grown) refusals.set("no room for the homestead", (refusals.get("no room for the homestead") ?? 0) + 1);
      else rates.notHeld++;
      return;
    }
    const lp = landOr(g0, rule);
    if ("refused" in lp) {
      if (path.grown) refusals.set(lp.refused, (refusals.get(lp.refused) ?? 0) + 1);
      else rates.refused++;
      return;
    }
    if (path.grown) accepted.push(s.id);
    rated(lp, path.grown);
    // A built yard keeps the whole guild homestead: nothing of its first hour changes, so its goals are the guild's.
    if (!path.grown) return;
    goalsOn(lp, k);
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
    // The guild first ring's redwoods, on the first ring or, where it is the role plots alone, the second.
    if (l.land.trees.filter((t) => (lp.plots[lp.plot[t[0] ?? -1] ?? -1]?.ring ?? 9) <= 2).length < FIRST_REDWOODS)
      short.redwoods++;
    const water = lp.water.reduce((a, v, i) => a + (v === 1 && lp.plots[lp.plot[i] ?? -1]?.ring === 1 ? 1 : 0), 0);
    waterLeast = Math.min(waterLeast, water);
  });
}
// The new yard's goals, in order: the guild's plots and Coins opened by each, and the most a new yard opened.
GOALS.forEach((g, j) =>
  console.log(
    JSON.stringify({
      goal: g.id,
      step: g.open,
      things: g.things.join(" "),
      guild: guildRun[j]?.plots ?? null,
      guildCoins: guildRun[j]?.coins ?? null,
      guildRoom: needs[j]?.room ?? null,
      ...fails[0]?.[j],
    }),
  ),
);
const refused = [...refusals.values()].reduce((a, b) => a + b, 0);
const goalFails = fails.flat().reduce((a, f) => a + f.worse + f.none, 0);
const failed =
  goalFails +
  short.yard +
  short.redwoods +
  (banksLeast < GUILD_BANKS ? 1 : 0) +
  rates.ringsOff +
  rates.risenOff +
  (refused * 20 >= sites ? refused : 0);
console.log(
  JSON.stringify({
    sites,
    failed,
    goalFails,
    outlines: ground.sites === null ? "boxes: sites.png not written yet" : "sites.png",
    paths: PATHS.length,
    // Sites not offered to a new yard: under 5% of home sites, or the check fails. The rest are the homes there are.
    refused,
    accepted: accepted.length,
    acceptedSites: accepted,
    refusals: Object.fromEntries(refusals),
    guildCannot: GOALS.filter((_, j) => guildRun[j] === null).map((g) => g.id),
    yardShort: short.yard,
    redwoodsShort: short.redwoods,
    guildBanks: GUILD_BANKS,
    banksLeast,
    ringWaterLeast: waterLeast,
    // Each ring's natural plots against the guild ring's price curve by area (within each price's rounding), every path's land.
    rates: {
      ...rates,
      worst: Math.round(rates.worst * 1000) / 10,
      risenWorst: Math.round(rates.risenWorst * 1000) / 10,
    },
  }),
);
process.exit(failed > 0 ? 1 : 0);
