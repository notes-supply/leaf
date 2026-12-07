/**
 * What a site's land must be (`docs/COUNTRY.md`, section 6), as checks the fast tests run on a site
 * drawn by hand (`drawn.ts`) and the pins on every home site of the seed's capital and two other towns:
 * each check gives the faults it finds, as sentences, and none for a land that is sound.
 */
import {
  ALL_ITEMS,
  type Item,
  item,
  itemNamed,
  LAND,
  type Land,
  MIXES_N,
  NONE,
  PLOT_ID,
  REACH,
  RECIPE,
  squared,
} from "@sequoia-leaf/factory";

import { DEPOSITS, GUILD_RINGS, LAST_RING, type SiteGround } from "../src/index.ts";

/** The fewest tiles of a natural plot, and the most plots of a land, under the home rule. */
const LEAST = 120;
const MOST = 250;

/** The guild land's plots by id. */
const GUILD = new Map(LAND.plots.map((p) => [p.id, p]));

/** Each plot's tiles, by its number. */
export function tilesOf(land: Land): number[][] {
  const tiles: number[][] = land.plots.map(() => []);
  land.plot.forEach((p, i) => p !== NONE && tiles[p]?.push(i));
  return tiles;
}

/** Whether some tiles are one piece, joined across and down. */
function onePiece(tiles: readonly number[], w: number): boolean {
  const own = new Set(tiles);
  const seen = new Set([tiles[0] ?? -1]);
  const todo = [tiles[0] ?? -1];
  for (let t = todo.pop(); t !== undefined; t = todo.pop())
    for (const j of [t - 1, t + 1, t - w, t + w]) {
      const across = Math.abs((j % w) - (t % w)) <= 1;
      if (own.has(j) && across && !seen.has(j)) {
        seen.add(j);
        todo.push(j);
      }
    }
  return seen.size === tiles.length;
}

/** Whether a plot has three tiles by three of its own with no water and no redwood on them: room for a machine of that size. */
function roomFor3(land: Land, tiles: readonly number[], p: number): boolean {
  const free = (i: number): boolean => land.plot[i] === p && land.water[i] !== 1 && land.tree[i] === -1;
  return tiles.some(
    (i) => i % land.w < land.w - 2 && [0, 1, 2].every((dy) => [0, 1, 2].every((dx) => free(i + dy * land.w + dx))),
  );
}

/** The plots of a land, its shape: each in one piece, the natural ones of `LEAST` tiles at least and room for a machine, each touching another, all reached from the yard plot, at most `MOST`. */
export function shapeFaults(land: Land): string[] {
  const faults: string[] = [];
  const tiles = tilesOf(land);
  if (land.plots.length > MOST) faults.push(`${land.plots.length} plots`);
  for (const p of land.plots) {
    const own = tiles[p.plot] ?? [];
    if (!onePiece(own, land.w)) faults.push(`${p.id} is in more than one piece`);
    if (GUILD.has(p.id)) continue;
    if (own.length < LEAST) faults.push(`${p.id} has ${own.length} tiles`);
    if (!roomFor3(land, own, p.plot)) faults.push(`${p.id} has no room for a machine of 3 by 3`);
    if ((land.touch[p.plot] ?? []).length === 0) faults.push(`${p.id} touches no other plot`);
  }
  const yard = land.plots.findIndex((p) => p.id === "yard");
  const reached = new Set([yard]);
  const todo = [yard];
  for (let p = todo.pop(); p !== undefined; p = todo.pop())
    for (const q of land.touch[p] ?? [])
      if (!reached.has(q)) {
        reached.add(q);
        todo.push(q);
      }
  if (reached.size !== land.plots.length)
    faults.push(`${land.plots.length - reached.size} plots are not reached from the yard plot`);
  return faults;
}

/**
 * The stamp's plots, tile for tile the guild land's: each kept guild plot at the same offset from the
 * yard plot's corner, with what lies in its ground, its stream and fords, its redwoods, and its name,
 * price, ring, step and clearing; the depot at the same offset.
 */
export function stampFaults(land: Land): string[] {
  const faults: string[] = [];
  const [ox, oy] = [land.origin[0] - LAND.origin[0], land.origin[1] - LAND.origin[1]];
  if (land.depot[0] - ox !== LAND.depot[0] || land.depot[1] - oy !== LAND.depot[1]) faults.push("the depot has moved");
  for (const p of land.plots) {
    const g = GUILD.get(p.id);
    if (g === undefined) continue;
    const same =
      p.name === g.name && p.price === g.price && p.ring === g.ring && p.step === g.step && p.tiles === g.tiles;
    const cleared =
      (p.clearing === null) === (g.clearing === null) &&
      (p.clearing ?? []).every((v, k) => v === (g.clearing?.[k] ?? 0));
    if (!same || !cleared || p.x - ox !== g.x || p.y - oy !== g.y) faults.push(`${p.id} is not the guild land's`);
    for (let y = g.y; y < g.y + g.h; y++)
      for (let x = g.x; x < g.x + g.w; x++) {
        const [i, j] = [y * LAND.w + x, (y + oy) * land.w + x + ox];
        const tree = (LAND.tree[i] ?? -1) >= 0 === (land.tree[j] ?? -1) >= 0;
        const alike = land.plot[j] === p.plot && land.deposit[j] === LAND.deposit[i] && land.water[j] === LAND.water[i];
        if (!alike || !tree || land.ford[j] !== LAND.ford[i]) {
          faults.push(`${p.id} differs at ${x - LAND.origin[0]}, ${y - LAND.origin[1]}`);
          y = g.y + g.h;
          break;
        }
      }
  }
  return faults;
}

/** What lies in the ground that a good is made of, all the way down. */
function rawOf(good: Item, into: Set<Item> = new Set()): Set<Item> {
  const recipe = RECIPE[good];
  const mixed = MIXES_N.find((m) => m.gives.includes(good));
  if (!recipe && !mixed) return into.add(good);
  for (const part of recipe ? recipe.from : [mixed?.from ?? good])
    if (part !== good && !into.has(part)) rawOf(part, into);
  return into;
}

/** No plot's clearing asks for a good made of the salvage or star crystal that lies in it. */
export function clearingFaults(land: Land): string[] {
  const scarce = [item("salvage"), item("crystal")];
  const tiles = tilesOf(land);
  return land.plots.flatMap((p) => {
    const lies = new Set((tiles[p.plot] ?? []).map((i) => land.deposit[i]));
    const asked = new Set<Item>();
    for (const good of ALL_ITEMS) if ((p.clearing?.[good] ?? 0) > 0) rawOf(good, asked);
    return scarce.some((n) => lies.has(n) && asked.has(n)) ? [`${p.id}'s clearing asks for what lies in it`] : [];
  });
}

/** What lies in each ring of a land, by thing in `DEPOSITS`' order, and each ring's tiles. */
export function ringsOf(land: Land): { holds: number[][]; tiles: number[] } {
  const holds: number[][] = [];
  const tiles: number[] = [];
  land.plot.forEach((p, i) => {
    const ring = land.plots[p]?.ring;
    if (ring === undefined) return;
    tiles[ring] = (tiles[ring] ?? 0) + 1;
    const row = (holds[ring] ??= DEPOSITS.map(() => 0));
    const d = DEPOSITS.findIndex((name) => item(name) === land.deposit[i]);
    if (d >= 0) row[d] = (row[d] ?? 0) + 1;
  });
  return { holds, tiles };
}

/**
 * What the guild land's rings hold of each thing, ring by ring, as a ring of a site's natural plots is
 * to hold it: the guild land's ring of that number, and past its last the last's for each of as many
 * tiles; by thing in `DEPOSITS`' order.
 */
export function owedOf(land: Land, stampRing: number): number[][] {
  const { tiles } = ringsOf(land);
  const last = GUILD_RINGS[LAST_RING];
  return tiles.map((n, ring) =>
    DEPOSITS.map((d) => {
      if (ring <= stampRing) return 0;
      if (ring <= LAST_RING) return GUILD_RINGS[ring]?.holds[d] ?? 0;
      return Math.ceil(((last?.holds[d] ?? 0) * n) / (last?.tiles ?? 1));
    }),
  );
}

/** A site's natural plots hold, between them, at least what their rings are owed of each thing (`owedOf`), and all nine things lie somewhere on the land. */
export function depositFaults(land: Land, stampRing: number): string[] {
  const { holds } = ringsOf(land);
  const owed = owedOf(land, stampRing);
  const faults: string[] = [];
  DEPOSITS.forEach((d, k) => {
    const [has, wants] = [0, 0].map((_, by) =>
      (by === 0 ? holds : owed).reduce((sum, row, ring) => sum + (ring > stampRing ? (row?.[k] ?? 0) : 0), 0),
    );
    if ((has ?? 0) < (wants ?? 0)) faults.push(`the natural plots hold ${has} ${d} of ${wants}`);
  });
  const none = DEPOSITS.filter((_, k) => holds.every((row) => (row?.[k] ?? 0) === 0));
  if (none.length > 0) faults.push(`no ${none.join(", ")}`);
  return faults;
}

/** Of some rows by ring, a thing's total over some rings. */
const sum = (rows: readonly (readonly number[] | undefined)[], d: number, rings: readonly number[]): number =>
  rings.reduce((total, ring) => total + (rows[ring]?.[d] ?? 0), 0);

/**
 * What a yard needs before the fourth ring opens lies in the natural plots that open at step 5: the
 * guild land's second ring's salvage (tier 5 is begun on it) and the second and third rings' tar (tier
 * 6's goods are made of it), as much as the natural rings there are owed (`owedOf`).
 */
export function stepFaults(land: Land, stampRing: number): string[] {
  const { holds } = ringsOf(land);
  const owed = owedOf(land, stampRing);
  const [salvage, tar] = [DEPOSITS.indexOf("salvage"), DEPOSITS.indexOf("tar")];
  const faults: string[] = [];
  if (sum(holds, salvage, [2, 3]) < sum(owed, salvage, [2]))
    faults.push(`step 5 holds ${sum(holds, salvage, [2, 3])} salvage`);
  if (sum(holds, tar, [2, 3]) < sum(owed, tar, [2, 3])) faults.push(`step 5 holds ${sum(holds, tar, [2, 3])} tar`);
  return faults;
}

/** Every tile outside the outline on no plot, its water as the seed's; nothing lying on water; every natural plot named for what it is, never numbered, as no other plot. */
export function siteFaults(land: Land, g: SiteGround): string[] {
  const faults: string[] = [];
  g.inside.forEach((v, i) => {
    if (v !== 1 && land.plot[i] !== NONE) faults.push(`tile ${i} outside the outline is on a plot`);
    if (land.water[i] === 1 && land.deposit[i] !== NONE) faults.push(`tile ${i} is water with something lying on it`);
  });
  const names = new Set<string>();
  for (const p of land.plots) {
    if (names.has(p.name) || names.has(p.id)) faults.push(`two plots are ${p.name}`);
    names.add(p.name).add(p.id);
    if (GUILD.has(p.id)) continue;
    if (!PLOT_ID.test(p.id) || /\d/.test(p.name) || [...GUILD.values()].some((q) => q.name === p.name))
      faults.push(`${p.id} is named ${p.name}`);
    if (p.why.length === 0) faults.push(`${p.id} says nothing of why`);
  }
  return faults;
}

/** The things besides deadfall that lie in each natural plot (not the guild land's), by plot: a set of deposit numbers. */
export function thingsIn(land: Land): Map<number, Set<number>> {
  const out = new Map<number, Set<number>>(land.plots.filter((p) => !GUILD.has(p.id)).map((p) => [p.plot, new Set()]));
  land.deposit.forEach((d, i) => {
    if (d !== NONE && d !== item("deadfall")) out.get(land.plot[i] ?? NONE)?.add(d);
  });
  return out;
}

/** How many places a thing lies in on a land's natural plots: pieces of plots that touch, each holding 12 tiles of it or more. */
export function placesOf(land: Land, d: string): number {
  const n = DEPOSITS.find((name) => name === d);
  const counts = new Map<number, number>();
  land.deposit.forEach((v, i) => {
    if (n !== undefined && v === item(n) && !GUILD.has(land.plots[land.plot[i] ?? NONE]?.id ?? "yard"))
      counts.set(land.plot[i] ?? NONE, (counts.get(land.plot[i] ?? NONE) ?? 0) + 1);
  });
  const holds = new Set([...counts].flatMap(([p, c]) => (c >= 12 ? [p] : [])));
  const seen = new Set<number>();
  let places = 0;
  for (const start of holds) {
    if (seen.has(start)) continue;
    places++;
    const todo = [start];
    seen.add(start);
    for (let p = todo.pop(); p !== undefined; p = todo.pop())
      for (const q of land.touch[p] ?? [])
        if (holds.has(q) && !seen.has(q)) {
          seen.add(q);
          todo.push(q);
        }
  }
  return places;
}

/** How many tiles of a thing each plot of a land holds, by the plot's number. */
function countsOf(land: Land, d: string): number[] {
  const n = DEPOSITS.find((name) => name === d);
  const counts = land.plots.map(() => 0);
  land.deposit.forEach((v, i) => {
    const p = land.plot[i] ?? NONE;
    if (n !== undefined && v === item(n) && p !== NONE) counts[p] = (counts[p] ?? 0) + 1;
  });
  return counts;
}

/**
 * Nothing a tier needs comes later in a home than on the guild land: for each thing, worked out from
 * the guild land's own plots, a plot of the home no further out than the guild land's first ring that
 * holds it, opened no later than the guild land's cheapest plot that holds it, holds at least as much
 * of it as that plot does.
 */
export function firstFaults(land: Land): string[] {
  return DEPOSITS.flatMap((d) => {
    const guild = countsOf(LAND, d);
    const holding = LAND.plots.filter((p) => (guild[p.plot] ?? 0) > 0);
    const ring = Math.min(...holding.map((p) => p.ring));
    const cheapest = holding.reduce((a, b) => (b.price < a.price ? b : a));
    const [step, tiles] = [cheapest.step, guild[cheapest.plot] ?? 0];
    const ours = countsOf(land, d);
    const first = land.plots.some((p) => p.ring <= ring && p.step <= step && (ours[p.plot] ?? 0) >= tiles);
    return first ? [] : [`no ${tiles} ${d} by ring ${ring} at step ${step}, as ${cheapest.name} has`];
  });
}

/** The cheapest plot of a land that holds a thing: its name and base price; null where none does. */
export function cheapestHolding(land: Land, d: string): { name: string; price: number } | null {
  const counts = countsOf(land, d);
  const holding = land.plots.filter((p) => (counts[p.plot] ?? 0) > 0);
  if (holding.length === 0) return null;
  const p = holding.reduce((a, b) => (b.price < a.price ? b : a));
  return { name: p.name, price: p.price };
}

/** An outpost's house stands: its plot is the land's first, the yard plot, and the nine tiles round the depot's place are all of it, clear ground. */
export function houseFaults(land: Land): string[] {
  const [x, y] = land.depot;
  const first = land.plots[0];
  if (first?.id !== "yard") return ["the house's plot is not the land's first"];
  const nine = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => (y + dy) * land.w + x + dx));
  return nine.some((i) => land.plot[i] !== first.plot || land.water[i] === 1 || land.deposit[i] !== NONE)
    ? ["the house does not stand on nine clear tiles of its plot"]
    : [];
}

/**
 * An outpost's house's plot holds by the house a bed of at least `side` by `side` tiles of each of its
 * town's two things, every tile of it within the house's power (`REACH.depot`, as the factory's power
 * reads it), and nothing on its own tiles of the ring round the house, where belts reach it (a plot
 * beside it lays its own as any natural plot does).
 */
export function houseBedFaults(land: Land, things: readonly string[], side: number): string[] {
  const [hx, hy] = land.depot;
  const reach = squared(REACH.depot);
  const near = new Map<number, number>();
  const faults: string[] = [];
  land.plot.forEach((p, i) => {
    const [dx, dy] = [(i % land.w) - hx, Math.floor(i / land.w) - hy];
    const lies = land.deposit[i] !== NONE || land.tree[i] !== -1;
    if (p === 0 && Math.max(Math.abs(dx), Math.abs(dy)) <= 2 && lies)
      faults.push(`something lies beside the house at (${dx}, ${dy})`);
    if (p === 0 && dx * dx + dy * dy <= reach)
      near.set(land.deposit[i] ?? NONE, (near.get(land.deposit[i] ?? NONE) ?? 0) + 1);
  });
  for (const d of things) {
    const n = near.get(itemNamed(d) ?? NONE) ?? 0;
    if (n < side * side) faults.push(`the house has ${n} ${d} within its power, not ${side * side}`);
  }
  return faults;
}

/**
 * An outpost holds, in its natural plots, `share` times what a home's natural plots are owed of each of
 * its two things on rings of the same number and size, each ring's share rounded up as the rule rounds
 * it (from the guild land's second ring; past its last, the last's for each of as many tiles); and how
 * many times a home's owed share each thing came to.
 */
export function richOf(
  land: Land,
  things: readonly string[],
  share: number,
  least = 1,
): { faults: string[]; times: number[] } {
  const { holds, tiles } = ringsOf(land);
  const last = GUILD_RINGS[LAST_RING];
  const times: number[] = [];
  const faults = things.flatMap((d) => {
    const k = DEPOSITS.findIndex((name) => name === d);
    const thing = DEPOSITS[k] ?? "deadfall";
    const owed = (n: number, ring: number): number =>
      ring <= LAST_RING ? (GUILD_RINGS[ring]?.holds[thing] ?? 0) : ((last?.holds[thing] ?? 0) * n) / (last?.tiles ?? 1);
    const has = holds.reduce((total, row, ring) => total + (ring > 1 ? (row?.[k] ?? 0) : 0), 0);
    const wants = tiles.reduce((total, n, ring) => total + (ring > 1 ? Math.ceil(share * owed(n, ring)) : 0), 0);
    times.push((has * share) / Math.max(1, wants));
    return has < least * wants ? [`the natural plots hold ${has} ${d} of ${wants}`] : [];
  });
  return { faults, times };
}
