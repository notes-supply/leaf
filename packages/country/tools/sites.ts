/**
 * `bun run sites -- --into <folder outside the repository>`: the sheet a site's rule is judged by
 * (`docs/COUNTRY.md`, section 6). For the seed's capital, twenty home sites chosen to differ (the
 * smallest and the largest, the one most on the river, the most wooded, the longest and thinnest, the
 * one that holds the most of the guild land, and the rest spread over the sizes), each drawn as a PNG
 * at 4 pixels a tile (`draw.ts`), and beside it a text of its plots (name, tiles, ring, step, price,
 * clearing, what lies in it, why) and of what lies in each ring against the guild land's ring. Three
 * of them are drawn again for a yard that has reached the second, the third and the fourth ring.
 * `index.txt` lists them all, with why each was chosen and how long its land took.
 *
 * The plan's base and the capital's part are kept in the repository's `.cache/plans` (worked out where
 * they are not yet: about a minute).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import {
  goodsText,
  item,
  LAND,
  type Land,
  landOf,
  NONE,
  type Plot,
  plotPrice,
  RISE,
  rises,
} from "@sequoia-leaf/factory";
import type { Parcel } from "@sequoia-leaf/land";
import { keptRegion, keptTown } from "@sequoia-leaf/land/cache";

import { SEED } from "../src/ground.ts";
import {
  COUNTRY_SEED,
  DEPOSITS,
  GUILD_RINGS,
  holds,
  homeRule,
  landParts,
  siteGround,
  siteLand,
  stampOn,
  STARTER,
} from "../src/index.ts";
import { cheapestHolding } from "../test/checks.ts";
import { neighboursPng, sitePng } from "./draw.ts";
import { drawOutposts } from "./outposts.ts";

/** The yards drawn again, by the plots they have reached: one of the second ring, of the third and of the fourth. */
const REACHED: readonly (readonly string[])[] = [
  ["workings"],
  ["workings", "skyfall"],
  ["workings", "skyfall", "rusthollow"],
];
/** The whole guild land. */
const EVERY_PLOT = LAND.plots.map((p) => p.id);
/** Which of the sheet's sites each yard of `REACHED` is drawn on: the smallest, the one most on the river, and the one that holds the most of the guild land, there with all of it reached where it holds it. */
const REACHED_ON = [0, 2, 5];

/** A site and why it is on the sheet. */
interface Chosen {
  readonly site: Parcel;
  readonly why: string;
}

/** Twenty of a town's home sites that differ. */
function chosen(region: ReturnType<typeof keptRegion>, homes: readonly Parcel[]): Chosen[] {
  const facts = homes.map((site) => {
    const g = siteGround(region, site);
    let [water, wood] = [0, 0];
    g.ground.forEach((v, i) => {
      if (v === SEED.water || v === SEED.shallows) water++;
      if (v === SEED.trees && g.inside[i] === 1) wood++;
    });
    const stamp = stampOn(g, REACHED[2] ?? []);
    return {
      site,
      water,
      wood: wood / site.area,
      thin: (Math.max(site.w / site.h, site.h / site.w) * (site.w * site.h)) / site.area,
      kept: stamp?.plots.length ?? 0,
    };
  });
  const out: Chosen[] = [];
  const take = (why: string, best: (typeof facts)[number] | undefined): void => {
    if (best !== undefined && !out.some((c) => c.site.n === best.site.n)) out.push({ site: best.site, why });
  };
  const most = (f: (x: (typeof facts)[number]) => number): (typeof facts)[number] | undefined =>
    facts.reduce((a, b) => (f(b) > f(a) ? b : a), facts[0] ?? { site: homes[0], water: 0, wood: 0, thin: 0, kept: 0 });
  take(
    "the smallest",
    most((x) => -x.site.area),
  );
  take(
    "the largest",
    most((x) => x.site.area),
  );
  take(
    "the most on the river",
    most((x) => x.water),
  );
  take(
    "the most wooded",
    most((x) => x.wood),
  );
  take(
    "the longest and thinnest",
    most((x) => x.thin),
  );
  take(
    "the one that holds the most of the guild land",
    most((x) => x.kept),
  );
  take("the nearest the square", facts[0]);
  const bySize = facts.toSorted((a, b) => a.site.area - b.site.area || a.site.n - b.site.n);
  for (let k = 0; out.length < 20 && k < 64; k++)
    take(`spread over the sizes (${k + 1})`, bySize[Math.floor(((k * 0.618034) % 1) * bySize.length)]);
  return out;
}

/** What every plot of a land out to a ring costs a yard that buys them all, those that rise the cheapest first, each at its price then (`plotPrice`). */
function toBuyAll(land: Land, ring = Infinity): number {
  const owned: Plot[] = [];
  let coins = 0;
  for (const p of land.plots
    .filter((q) => q.ring <= ring)
    .toSorted((a, b) => Number(rises(a)) - Number(rises(b)) || a.price - b.price || a.plot - b.plot)) {
    coins += plotPrice({ land, plots: owned }, p.plot);
    owned.push(p.plot);
  }
  return coins;
}

/** A cheapest plot as the sheet says it: "38,000 (The Lode)". */
const saidPlot = (c: { name: string; price: number } | null): string =>
  c === null ? "none" : `${n(c.price)} (${c.name})`;

/** A thing's cheapest plot here, and the guild land's: "salvage 38,000 (The Lode) against 35,000 (The Old Workings)". */
const cheapestLine = (land: Land, d: string): string =>
  `${d} ${saidPlot(cheapestHolding(land, d))} against ${saidPlot(cheapestHolding(LAND, d))}`;

/** A land's tiles on plots out to a ring. */
const tilesTo = (land: Land, ring = Infinity): number =>
  land.plots.reduce((sum, p) => sum + (p.ring <= ring ? p.tiles : 0), 0);

/** "1,234". */
const n = (v: number): string => v.toLocaleString("en-US");

/** What lies in a land's plots, by ring and thing. */
function byRing(land: Land): number[][] {
  const rings: number[][] = [];
  land.plot.forEach((p, i) => {
    const plot = land.plots[p];
    const d = DEPOSITS.findIndex((name) => item(name) === land.deposit[i]);
    if (plot === undefined || d < 0) return;
    const row = (rings[plot.ring] ??= DEPOSITS.map(() => 0));
    row[d] = (row[d] ?? 0) + 1;
  });
  return rings;
}

/** A land's text: its plots, then what lies in each ring against the guild land's ring of that number. */
export function text(site: Parcel, land: Land, why: string, ms: number, reached: readonly string[]): string {
  const lines = [
    `Site ${site.n}: ${site.w} by ${site.h} tiles, ${n(site.area)} in its outline. On the sheet as ${why}.`,
    `A yard that has reached ${reached.length === 0 ? "the homestead alone" : reached.length === LAND.plots.length ? "every plot of the guild land" : reached.join(", ")}. Made in ${ms.toFixed(0)} ms.`,
    `${land.plots.length} plots. Name, tiles, ring, step, price (and what 192 tiles of it cost), clearing, what lies in it; then why.`,
    `To buy every plot, the cheapest first: ${n(toBuyAll(land))} Coins for ${n(tilesTo(land))} tiles; the guild land ${n(toBuyAll(LAND))} for ${n(tilesTo(LAND))}.`,
    `To buy every plot out to the fourth ring: ${n(toBuyAll(land, 4))} Coins for ${n(tilesTo(land, 4))} tiles; the guild land ends at its fourth ring.`,
    `The cheapest plot that holds each thing, here and on the guild land: ${DEPOSITS.map((d) => cheapestLine(land, d)).join("; ")}.`,
    "",
  ];
  const lies = land.plots.map(() => new Map<string, number>());
  land.plot.forEach((p, i) => {
    const d = DEPOSITS.find((name) => item(name) === land.deposit[i]);
    if (p !== NONE && d !== undefined) lies[p]?.set(d, (lies[p]?.get(d) ?? 0) + 1);
  });
  for (const p of land.plots) {
    const what = [...(lies[p.plot] ?? [])].map(([d, c]) => `${d} ${c}`).join(", ") || "nothing";
    const trees = land.trees.filter((t) => land.plot[t[0] ?? 0] === p.plot).length;
    const clearing = p.clearing ? goodsText(p.clearing) : "none";
    const per = Math.round((p.price * RISE.tiles) / p.tiles);
    lines.push(
      `${p.name.padEnd(24)} ${String(p.tiles).padStart(4)}  ring ${p.ring}  step ${p.step}  ${n(p.price).padStart(9)} (${n(per)} for 192)  ${clearing}  | ${what}${trees > 0 ? `, ${trees} ${trees === 1 ? "redwood" : "redwoods"}` : ""}`,
    );
    lines.push(`${"".padEnd(26)}${p.why}`);
  }
  lines.push(
    "",
    `What lies in each ring: this land / the guild land's ring.`,
    `ring  tiles        ${DEPOSITS.map((d) => d.padStart(13)).join("")}`,
  );
  const ours = byRing(land);
  const tiles = (ring: number): number => land.plots.filter((p) => p.ring === ring).reduce((s, p) => s + p.tiles, 0);
  for (let ring = 0; ring < ours.length; ring++) {
    const guild = GUILD_RINGS[ring];
    const cells = DEPOSITS.map((d, k) => `${ours[ring]?.[k] ?? 0}/${guild?.holds[d] ?? "-"}`.padStart(13));
    lines.push(
      `${String(ring).padStart(4)}  ${`${n(tiles(ring))}/${guild ? n(guild.tiles) : "-"}`.padEnd(12)} ${cells.join("")}`,
    );
  }
  return `${lines.join("\n")}\n`;
}

if (import.meta.main) {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: { into: { type: "string" }, outposts: { type: "boolean" } },
  });
  if (values.into === undefined) throw new Error("Say where the sheet goes: --into <folder outside the repository>.");
  const into = values.into;
  mkdirSync(into, { recursive: true });
  const region = keptRegion(STARTER, COUNTRY_SEED, undefined, false);
  // The outposts' sheet (`outposts.ts`): six outposts across the kinds of town.
  if (values.outposts === true) {
    // Other towns' parts are worked out where they are not kept yet (some seconds each).
    const towns = keptRegion(STARTER, COUNTRY_SEED, undefined, true);
    const index = drawOutposts(towns, into, (site, land, why, ms) => text(site, land, why, ms, []));
    writeFileSync(join(into, "index.txt"), `${index.join("\n")}\n`);
    console.log(`The outposts' sheet is in ${into}.`);
    process.exit(0);
  }
  const homes = keptTown(STARTER, region, 0).cuts.map((c) => c.parcel);
  const picks = chosen(region, homes);
  const index: string[] = [];
  const draw = (k: number, pick: Chosen, reached: readonly string[], name: string): void => {
    const began = performance.now();
    const land = landOf(siteLand(region, pick.site, homeRule(reached)));
    const ms = performance.now() - began;
    writeFileSync(join(into, `${name}.png`), sitePng(siteGround(region, pick.site), land));
    writeFileSync(join(into, `${name}.txt`), text(pick.site, land, pick.why, ms, reached));
    const natural = land.plots.filter((p) => !LAND.plots.some((q) => q.id === p.id));
    index.push(
      `${name.padEnd(28)} ${String(pick.site.n).padStart(11)} ${String(pick.site.area).padStart(6)} tiles  ${String(land.plots.length).padStart(3)} plots  rings to ${Math.max(...land.plots.map((p) => p.ring))}  natural ${Math.min(...natural.map((p) => p.tiles))}-${Math.max(...natural.map((p) => p.tiles))} tiles  ${ms.toFixed(0).padStart(4)} ms  ${pick.why}`,
    );
    console.log(`${k + 1}: ${name}`);
  };
  picks.forEach((pick, k) => draw(k, pick, [], `site-${String(k + 1).padStart(2, "0")}`));
  REACHED.forEach((some, r) => {
    const k = REACHED_ON[r] ?? 0;
    const pick = picks[k];
    if (pick === undefined) return;
    const reached = r === 2 && holds(region, pick.site, EVERY_PLOT) ? EVERY_PLOT : some;
    if (holds(region, pick.site, reached))
      draw(20 + r, pick, reached, `site-${String(k + 1).padStart(2, "0")}-ring-${r + 2}`);
  });
  // The twelve home sites nearest the square, each in its place: how homes side by side look.
  const near = homes.slice(0, 12).map((site) => {
    const g = siteGround(region, site);
    return { g, land: landOf(landParts(g, homeRule())), x: site.x, y: site.y };
  });
  writeFileSync(join(into, "neighbours.png"), neighboursPng(near, 2));
  index.push("neighbours.png: the twelve home sites nearest the square, each in its place, 2 pixels a tile");
  writeFileSync(join(into, "index.txt"), `${index.join("\n")}\n`);
  console.log(`The sheet is in ${into}.`);
}
