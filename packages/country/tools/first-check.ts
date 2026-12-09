// bun packages/country/tools/first-check.ts [--part k/n]
// A new yard's first land (`first.ts`) on every home site of today's world, against the guild homestead: for each goal
// of tiers 0 to 3 (lessons, projects, commissions, and the research a goal needs), the fewest plots a yard opens, by the
// steps open when it is asked, to hold every thing the goal is made from (what lies in the ground under its goods; the
// stream from tier 2, where waterwheels come; redwoods, which clear smog, from tier 1). A site fails a goal where it needs
// more plots than the guild land, or cannot hold it. Also what the yard plot
// and the first ring hold (no less than the guild's), each thing's nearest tile no further out than the guild land has
// any of it. Exits 1 on any failure.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import * as F from "@sequoia-leaf/factory";
import { readWorld } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { FIRST_RING, YARD_BEDS } from "../src/first.ts";
import { groundIn } from "../src/rings.ts";
import { DEPOSITS, homeRule } from "../src/rule.ts";
import { landParts } from "../src/site.ts";
import { worldSiteGround } from "../src/world.ts";

const [part = 0, parts = 1] = (process.argv.includes("--part") ? (process.argv.at(-1) ?? "0/1") : "0/1")
  .split("/")
  .map(Number);
const data = (f: string) => fileURLToPath(import.meta.resolve(`@sequoia-leaf/world/data/${f}`));
const world = readWorld(readFileSync(data("world.json"), "utf8"));
const ground = {
  size: world.size,
  ground: readGrey(readFileSync(data("ground.png"))).bytes,
  height: readGrey(readFileSync(data("height.png"))).bytes,
  sites: null,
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

/** A land as the check reads it: each plot's step, what it holds, and the plots it touches; the yard plot; each thing's nearest tile to the depot. */
function readLand(land: F.Land) {
  const has = land.plots.map(() => new Set<Thing>());
  const [nearest, furthest] = [new Map<Thing, number>(), new Map<Thing, number>()];
  const note = (t: Thing, i: number): void => {
    const d = ((i % land.w) - land.depot[0]) ** 2 + (Math.floor(i / land.w) - land.depot[1]) ** 2;
    if (d < (nearest.get(t) ?? Infinity)) nearest.set(t, d);
    if (d > (furthest.get(t) ?? -1)) furthest.set(t, d);
  };
  for (let i = 0; i < land.plot.length; i++) {
    const p = land.plot[i] ?? F.NONE;
    const own = has[p];
    if (own === undefined || (land.plots[p]?.ring ?? 9) > 1) continue;
    const d = THING_OF.get(land.deposit[i] ?? F.NONE);
    for (const t of [...(d === undefined ? [] : [d]), ...((land.tree[i] ?? -1) >= 0 ? ["redwood" as const] : [])]) {
      own.add(t);
      note(t, i);
    }
    const beside = [i, i - 1, i + 1, i - land.w, i + land.w];
    if (beside.some((j) => land.water[j] === 1)) own.add("water");
    if (land.water[i] === 1) note("water", i);
  }
  const yard = land.plots.findIndex((p) => p.id === F.YARD_PLOT);
  return { land, has, nearest, furthest, yard };
}

/** The fewest plots past the yard plot, of steps 1 to `open`, joined to it, that together hold every thing; null where none do. */
function fewest(l: ReturnType<typeof readLand>, things: readonly Thing[], open: number): number | null {
  const can = l.land.plots.flatMap((p, k) => (p.step >= 1 && p.step <= open && (p.ring ?? 9) <= 1 ? [k] : []));
  let best: number | null = null;
  for (let mask = 0; mask < 1 << can.length; mask++) {
    const chosen = can.filter((_, b) => (mask >> b) & 1);
    if (best !== null && chosen.length >= best) continue;
    const held = new Set([l.yard, ...chosen]);
    if (!things.every((t) => [...held].some((p) => l.has[p]?.has(t)))) continue;
    // Joined: each chosen plot reached from the yard plot through chosen plots.
    const reached = new Set([l.yard]);
    for (let grew = true; grew;) {
      grew = false;
      for (const p of chosen)
        if (!reached.has(p) && (l.land.touch[p] ?? []).some((q) => reached.has(q))) {
          reached.add(p);
          grew = true;
        }
    }
    if (reached.size === held.size) best = chosen.length;
  }
  return best;
}

const guild = readLand(F.LAND);
const guildNeeds = GOALS.map((g) => fewest(guild, g.things, g.open));
const fails = GOALS.map(() => ({ worse: 0, none: 0, most: 0 }));
const short = { yard: 0, ring: 0, redwoods: 0, water: 0, further: new Map<Thing, number>() };
let [n, sites, waterLeast] = [-1, 0, Infinity];
const homes = world.sites.flatMap((s, place) => (s.kind === "home" ? [{ s, place }] : []));
for (const { s, place } of homes) {
  if (++n % parts !== part) continue;
  sites++;
  const lp = landParts(worldSiteGround(ground, s, place), homeRule());
  const l = readLand(F.landOf(lp));
  GOALS.forEach((g, k) => {
    const [ours, theirs, f] = [fewest(l, g.things, g.open), guildNeeds[k], fails[k]];
    if (theirs === null || theirs === undefined || f === undefined) return;
    if (ours === null) f.none++;
    else {
      f.most = Math.max(f.most, ours);
      if (ours > theirs) f.worse++;
    }
  });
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
  const ring = count((i) => lp.plots[lp.plot[i] ?? -1]?.ring === 1);
  if (Object.entries(FIRST_RING.tiles).some(([d, t]) => (ring[d] ?? 0) < (t ?? 0))) short.ring++;
  if (l.land.trees.filter((t) => lp.plots[lp.plot[t[0] ?? -1] ?? -1]?.ring === 1).length < FIRST_RING.redwoods)
    short.redwoods++;
  const water = lp.water.reduce((a, v, i) => a + (v === 1 && lp.plots[lp.plot[i] ?? -1]?.ring === 1 ? 1 : 0), 0);
  waterLeast = Math.min(waterLeast, water);
  // Within the guild's reach: the thing's nearest tile no further out than the guild land has any of it.
  for (const [t, d] of guild.furthest)
    if ((l.nearest.get(t) ?? Infinity) > d) short.further.set(t, (short.further.get(t) ?? 0) + 1);
}
GOALS.forEach((g, k) =>
  console.log(
    JSON.stringify({
      goal: g.id,
      tier: g.tier,
      step: g.open,
      things: g.things.join(" "),
      guild: guildNeeds[k],
      ...fails[k],
    }),
  ),
);
const failed =
  fails.reduce((a, f) => a + f.worse + f.none, 0) + short.yard + short.ring + short.redwoods + short.further.size;
console.log(
  JSON.stringify({
    sites,
    failed,
    yardShort: short.yard,
    ringShort: short.ring,
    redwoodsShort: short.redwoods,
    ringWaterLeast: waterLeast,
    furtherThanGuild: Object.fromEntries(short.further),
  }),
);
process.exit(failed > 0 ? 1 : 0);
