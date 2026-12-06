/**
 * A site's land (`docs/COUNTRY.md`, section 6): `siteLand(region, site, rule)` gives the parts the
 * factory makes a land from (`LandParts`, which `landOf` takes) for a site of the plan. It is pure:
 * the same site and rule give the same parts, byte for byte, and a rule of another version another
 * land. It runs once, when a site is taken, and what it gives is kept and never made again.
 *
 * The box is the site's box. Water in it outside the outline stays water, shallows forded, so a
 * waterwheel may stand on a bank; every other tile outside the outline is on no plot and holds
 * nothing. The stamp (`stamp.ts`) is laid tile for tile, and its stream carried on into the site
 * (`stream.ts`); the rest of the outline is divided into
 * natural plots (`grow.ts`), whose rings, prices and clearings follow the guild land's (`rings.ts`),
 * in which the seed's ground and the rule's beds are laid (`deposits.ts`), and which are named for
 * what they are (`names.ts`). The plots are numbered the stamp's first, in the guild land's order,
 * then the natural plots ring by ring, the nearest the depot first.
 */
import { hashU } from "@sequoia-leaf/core/plane.ts";
import { type LandParts, NONE, type PlotParts } from "@sequoia-leaf/factory";
import type { Parcel, Region } from "@sequoia-leaf/land";

import { type Laid, layDeposits } from "./deposits.ts";
import { outlineOf, SEED, type SiteGround, siteGround, treesAround } from "./ground.ts";
import { besideOf, growPlots } from "./grow.ts";
import { type Facts, Namer } from "./names.ts";
import { pricesOf } from "./rings.ts";
import { type DepositName, DEPOSITS, type SiteRule } from "./rule.ts";
import { type Laying, layStamp, stampOn } from "./stamp.ts";
import { streamOn } from "./stream.ts";

/** Kinds of ground a natural plot's border runs between (`grow.ts`): open ground, wood and water. */
const KIND = { open: 0, wood: 1, water: 2 } as const;
/** Tiles of wood among the 5 by 5 round a tile for it to count as wood where plots meet: so a lone tree is no edge. */
const WOODED = 13;

/** The parts of a site's land under a rule. The site's town's part must be in the region's plan. */
export const siteLand = (region: Region, site: Parcel, rule: SiteRule): LandParts =>
  landParts(siteGround(region, site), rule);

/** Whether a site holds a yard that has reached these plots (`stamp.ts`): where it does not, it is not offered. */
export const holds = (region: Region, site: Parcel, reached: readonly string[]): boolean =>
  stampOn(outlineOf(region, site), reached) !== null;

/** The parts of a land made from a site's ground under a rule. */
export function landParts(g: SiteGround, rule: SiteRule): LandParts {
  const stamp = stampOn(g, rule.stamp.reached);
  if (stamp === null) throw new Error("The site does not hold the yard: ask `holds` first.");
  const n = g.w * g.h;
  const on: Laying = {
    w: g.w,
    deposit: new Uint8Array(n).fill(NONE),
    water: Uint8Array.from(g.ground, (v) => (v === SEED.water || v === SEED.shallows ? 1 : 0)),
    ford: Uint8Array.from(g.ground, (v) => (v === SEED.shallows ? 1 : 0)),
    trunk: new Uint8Array(n),
    plot: new Uint8Array(n).fill(NONE),
  };
  const guild = layStamp(on, stamp);
  const salt = hashU(g.salt, rule.version, 0x5174e);
  streamOn(on, g, salt);
  const free = Uint8Array.from(g.inside, (v, i) => (v === 1 && on.plot[i] === NONE ? 1 : 0));
  const bands = Uint8Array.from(g.high, (v) => v >> 5);
  const field = { free, kinds: kindsOf(g, on.water), bands, w: g.w, h: g.h };
  const grown = growPlots(field, rule.plots.about, rule.plots.least, salt);
  if (guild.plots.length + grown.count > rule.plots.most)
    throw new Error(`A land of ${guild.plots.length + grown.count} plots.`);
  const rings = ringsOf(grown.of, grown.count, on.plot, g, stamp.ring);
  const laid = layDeposits(g, { of: grown.of, rings }, on, rule.deposits, salt, guild.depot);
  const facts = factsOf(g, grown.of, laid, on.water, guild.depot, rule.plots.about);
  const priced = pricesOf(
    facts.map((f, p) => ({ ring: rings[p] ?? 0, tiles: f.tiles, far: f.dx ** 2 + f.dy ** 2, holds: holding(f.laid) })),
  );
  const order = facts
    .map((_, p) => p)
    .toSorted((a, b) => (rings[a] ?? 0) - (rings[b] ?? 0) || far(facts[a]) - far(facts[b]) || a - b);
  const namer = new Namer();
  const natural = order.map((p): PlotParts => {
    const [f, cost] = [facts[p], priced[p]];
    if (f === undefined || cost === undefined) throw new Error(`No plot ${p}.`);
    const named = namer.name(f, hashU(salt, p));
    return { ...named, price: cost.price, ring: rings[p] ?? 0, step: cost.step, clearing: cost.clearing };
  });
  const place = new Int32Array(grown.count);
  order.forEach((p, k) => (place[p] = guild.plots.length + k));
  grown.of.forEach((p, i) => p >= 0 && (on.plot[i] = place[p] ?? NONE));
  const { deposit, water, ford, trunk, plot } = on;
  return { w: g.w, h: g.h, deposit, water, ford, trunk, plot, plots: [...guild.plots, ...natural], depot: guild.depot };
}

/** Squared tiles from the depot. */
const far = (f: Facts | undefined): number => (f === undefined ? 0 : f.dx ** 2 + f.dy ** 2);

/** The things that lie in a plot, as its clearing is chosen by. */
const holding = (laid: Laid): Set<DepositName> => new Set(DEPOSITS.filter((d) => laid.tiles[d] > 0));

/** Each tile's kind of ground where plots meet: water, wood where wood is thick round it, else open. */
function kindsOf(g: SiteGround, water: Uint8Array): Uint8Array {
  const trees = treesAround(g, 2);
  return Uint8Array.from(trees, (n, i) => (water[i] === 1 ? KIND.water : n >= WOODED ? KIND.wood : KIND.open));
}

/** Each natural plot's ring: one past the stamp's last for a plot that touches the stamp, and one more for each plot between it and one that does. */
function ringsOf(of: Int32Array, count: number, stamped: Uint8Array, g: SiteGround, last: number): number[] {
  const steps: number[] = Array.from({ length: count }, () => -1);
  const touch = Array.from({ length: count }, () => new Set<number>());
  const near = new Int32Array(4);
  const todo: number[] = [];
  of.forEach((p, i) => {
    if (p < 0) return;
    for (const j of besideOf(i, g.w, g.h, near)) {
      const q = j < 0 ? -1 : (of[j] ?? -1);
      if (q >= 0 && q !== p) touch[p]?.add(q);
      if (j >= 0 && stamped[j] !== NONE && steps[p] === -1) {
        steps[p] = 0;
        todo.push(p);
      }
    }
  });
  for (let k = 0; k < todo.length; k++) {
    const p = todo[k] ?? 0;
    for (const q of [...(touch[p] ?? [])].toSorted((a, b) => a - b))
      if (steps[q] === -1) {
        steps[q] = (steps[p] ?? 0) + 1;
        todo.push(q);
      }
  }
  const most = Math.max(0, ...steps);
  return steps.map((s) => last + 1 + (s < 0 ? most + 1 : s));
}

/** What each natural plot is, as it is priced and named. */
function factsOf(
  g: SiteGround,
  of: Int32Array,
  laid: readonly Laid[],
  water: Uint8Array,
  depot: readonly [number, number],
  about: number,
): Facts[] {
  const sums = laid.map(() => ({ n: 0, x: 0, y: 0, xx: 0, yy: 0, xy: 0, wood: 0, high: 0, bank: false }));
  const near = new Int32Array(4);
  of.forEach((p, i) => {
    const s = sums[p];
    if (s === undefined) return;
    const [x, y] = [i % g.w, Math.floor(i / g.w)];
    [s.n, s.x, s.y, s.xx, s.yy, s.xy] = [s.n + 1, s.x + x, s.y + y, s.xx + x * x, s.yy + y * y, s.xy + x * y];
    s.wood += g.ground[i] === SEED.trees ? 1 : 0;
    s.high += g.high[i] ?? 0;
    s.bank ||= besideOf(i, g.w, g.h, near).some((j) => j >= 0 && water[j] === 1);
  });
  return sums.map((s, p): Facts => {
    const [mx, my] = [s.x / s.n, s.y / s.n];
    const [a, c, b] = [s.xx / s.n - mx * mx, s.yy / s.n - my * my, s.xy / s.n - mx * my];
    const spread = Math.sqrt(((a - c) / 2) ** 2 + b * b);
    const [wide, narrow] = [(a + c) / 2 + spread, Math.max(0.25, (a + c) / 2 - spread)];
    const own = laid[p];
    if (own === undefined) throw new Error(`No plot ${p}.`);
    return {
      tiles: s.n,
      about,
      laid: own,
      woods: s.wood / s.n,
      bank: s.bank,
      high: s.high / s.n / 255,
      long: Math.sqrt(wide / narrow),
      dx: mx - depot[0],
      dy: my - depot[1],
    };
  });
}
