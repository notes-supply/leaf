/**
 * An outpost's seams (13-12, the lead; `SiteRule.seams`): deposit tiles of richness 20, 30 or 40 (`Land.rich`), on which a
 * gatherer finishes a load of that many (`SEAMS` in the factory). Laid on an outpost's land once its plots are made, in
 * the order its plots are listed: the first two of each thing on the house's plot beside that thing's bed, the rest in
 * rows on the plots after it. Every seam tile has a free tile beside it that a line from the house can reach, so a
 * gatherer on it can be taken from: rows go in pairs about a lane row kept free, and every ninth column is kept free to
 * join the lanes. A seam the house cannot reach is taken up and laid further on (`laySeams`).
 */
import { item, type LandParts, NONE, REACH, squared } from "@sequoia-leaf/factory";

import { type DepositName, DEPOSITS, Refusal, type SiteRule } from "./rule.ts";

/** Tiles from the house's middle kept clear, each way: its nine tiles and the ring round them (as `layHouse` keeps them). */
const HOUSE_CLEAR = 2;
/** The square of the house's power reach in whole tiles, as `layHouse` reads it. */
const HOUSE_REACH = squared(REACH.depot);
/** Seam tiles of each thing on the house's plot, beside its bed: the rest lie on the plots it clears next. */
export const SEAMS_BY_HOUSE = 2;
/** Every this many columns of a plot, one kept free to join its lane rows. */
const JOIN_EVERY = 9;
/** How many times seams the house cannot reach are taken up and laid further on, at most. */
const ROUNDS = 8;

/**
 * What an outpost's seams came to: the tiles of each thing laid and reached, the starter seams on the house's plot and how
 * many of them lie within its power, and the plots (by place) they lie on.
 */
export interface SeamsLaid {
  readonly tiles: Readonly<Partial<Record<DepositName, number>>>;
  readonly reached: number;
  readonly starters: number;
  readonly powered: number;
  readonly plots: readonly number[];
}

/**
 * The parts with an outpost's seams laid (`rich` set on each seam tile, its thing in `deposit`), and what they came to.
 * Refused where the land has room for fewer seam tiles of a thing than the rule asks, or the house cannot reach one.
 */
export function laySeams(
  parts: LandParts,
  seams: NonNullable<SiteRule["seams"]>,
  house: readonly [number, number],
): { readonly parts: LandParts; readonly laid: SeamsLaid } {
  const { w, h, water, trunk, plot } = parts;
  const n = w * h;
  const deposit = Uint8Array.from(parts.deposit);
  const rich = new Uint8Array(n);
  /** Tiles kept free beside a seam: a line takes from its gatherer there. */
  const lane = new Uint8Array(n);
  /** Tiles a seam was taken up from: not laid again. */
  const banned = new Uint8Array(n);
  const [hx, hy] = house;
  const nearHouse = (i: number): boolean =>
    Math.max(Math.abs((i % w) - hx), Math.abs(Math.floor(i / w) - hy)) <= HOUSE_CLEAR;
  /** On the land, dry, with no redwood and nothing in the ground: a line may go there. */
  const open = (i: number): boolean =>
    i >= 0 && i < n && plot[i] !== NONE && water[i] === 0 && trunk[i] === 0 && deposit[i] === NONE;
  /** Room for a seam: open, off the house's ring, not a lane, never taken up. */
  const room = (i: number): boolean => open(i) && !nearHouse(i) && lane[i] === 0 && banned[i] === 0;
  const left = new Map(seams.tiles.map(([d, k]) => [d, k]));
  const lay = (i: number, d: DepositName, by: number): void => {
    deposit[i] = item(d);
    rich[i] = seams.rich;
    lane[by] = 1;
    left.set(d, (left.get(d) ?? 0) - 1);
  };

  // By the house: two of each thing, side by side with a lane along them, as near that thing's bed as there is room.
  for (const [d] of seams.tiles) {
    const bed: number[] = [];
    for (let i = 0; i < n; i++) if (plot[i] === 0 && deposit[i] === item(d)) bed.push(i);
    const [bx, by] =
      bed.length === 0
        ? [hx, hy]
        : [
            bed.reduce((s, i) => s + (i % w), 0) / bed.length,
            bed.reduce((s, i) => s + Math.floor(i / w), 0) / bed.length,
          ];
    const want = Math.min(SEAMS_BY_HOUSE, left.get(d) ?? 0);
    let best: { at: number[]; lanes: number[]; score: number } | null = null;
    for (let i = 0; i < n; i++) {
      const at = Array.from({ length: want }, (_, k) => i + k);
      if (want === 0 || (i % w) + want > w || !at.every((j) => plot[j] === 0 && room(j))) continue;
      for (const step of [-w, w]) {
        const lanes = at.map((j) => j + step);
        if (!lanes.every((j) => open(j) && !nearHouse(j))) continue;
        const [cx, cy] = [(i % w) + (want - 1) / 2, Math.floor(i / w)];
        // Within the house's power, every tile of it: a gatherer goes down at once.
        const unpowered = at.every((j) => powered(j, w, house)) ? 0 : 1e6;
        const score = unpowered + (cx - bx) ** 2 + (cy - by) ** 2;
        if (best === null || score < best.score) best = { at, lanes, score };
      }
    }
    const chosen = best;
    if (chosen !== null) chosen.at.forEach((j, k) => lay(j, d, chosen.lanes[k] ?? j));
  }

  // Then rows on the plots after the house's, in their order: each run of room along a seam row to the thing most owed.
  const rows = rowsOf(parts);
  const runs = (): number[][] => {
    const out: number[][] = [];
    for (const p of rows) {
      let run: number[] = [];
      for (const { i, by } of p) {
        if (room(i) && open(by) && !nearHouse(by) && (run.length === 0 || run.at(-1) === i - 1)) run.push(i);
        else {
          if (run.length > 0) out.push(run);
          run = room(i) && open(by) && !nearHouse(by) ? [i] : [];
        }
      }
      if (run.length > 0) out.push(run);
    }
    return out;
  };
  const laneOf = new Map(rows.flatMap((p) => p.map(({ i, by }) => [i, by] as const)));
  const owed = (): number => [...left.values()].reduce((s, k) => s + Math.max(0, k), 0);
  for (let round = 0; round < ROUNDS && owed() > 0; round++) {
    for (const run of runs()) {
      if (owed() === 0) break;
      const [d] = [...left.entries()].reduce((a, b) => (b[1] > a[1] ? b : a));
      for (const i of run.slice(0, Math.max(0, left.get(d) ?? 0)))
        if (room(i) && open(laneOf.get(i) ?? -1)) lay(i, d, laneOf.get(i) ?? i);
    }
    // A seam the house cannot reach is taken up and laid further on.
    const reached = reachedFrom(parts, deposit, house);
    for (let i = 0; i < n; i++) {
      if (rich[i] === 0 || besideReached(i, w, h, reached)) continue;
      const d = DEPOSIT_OF.get(deposit[i] ?? NONE);
      if (d !== undefined) left.set(d, (left.get(d) ?? 0) + 1);
      [deposit[i], rich[i], banned[i]] = [NONE, 0, 1];
    }
  }
  const short = [...left.entries()].find(([, k]) => k > 0);
  if (short !== undefined)
    throw new Refusal(`This outpost's land has room for ${short[1]} fewer seam tiles of ${short[0]} than it holds.`);
  return { parts: { ...parts, deposit, rich }, laid: seamsLaid(parts, deposit, rich, house) };
}

/** Whether a tile lies within the house's power (`REACH.depot`, squared tiles from its middle, as `layHouse` reads it). */
const powered = (i: number, w: number, house: readonly [number, number]): boolean =>
  ((i % w) - house[0]) ** 2 + (Math.floor(i / w) - house[1]) ** 2 <= HOUSE_REACH;

/** Each thing that lies in the ground, by its item. */
const DEPOSIT_OF = new Map<number, DepositName>(DEPOSITS.map((d) => [item(d), d]));

/**
 * Each plot after the house's, in its order, as the tiles of its seam rows: two rows of every three, each beside the
 * third, its lane (`by`), and every `JOIN_EVERY`th column left out to join the lanes.
 */
function rowsOf(parts: LandParts): { readonly i: number; readonly by: number }[][] {
  const { w, h, plot, plots } = parts;
  const box = plots.map(() => ({ x: Infinity, y: Infinity }));
  for (let i = 0; i < w * h; i++) {
    const b = box[plot[i] ?? NONE];
    if (b !== undefined) [b.x, b.y] = [Math.min(b.x, i % w), Math.min(b.y, Math.floor(i / w))];
  }
  const out: { i: number; by: number }[][] = plots.map(() => []);
  for (let i = 0; i < w * h; i++) {
    const p = plot[i] ?? NONE;
    const b = box[p];
    if (p === 0 || b === undefined) continue;
    const [x, y] = [i % w, Math.floor(i / w)];
    const r = (y - b.y) % 3;
    if (r === 0 || (x - b.x) % JOIN_EVERY === JOIN_EVERY - 1) continue;
    const by = r === 1 ? i - w : i + w;
    if (by >= 0 && by < w * h) out[p]?.push({ i, by });
  }
  return out.slice(1);
}

/** The tiles a line from the house can reach: open land joined to the ring round its nine tiles, side by side. */
function reachedFrom(
  parts: Pick<LandParts, "w" | "h" | "water" | "trunk" | "plot">,
  deposit: Uint8Array,
  house: readonly [number, number],
): Uint8Array {
  const { w, h, water, trunk, plot } = parts;
  const n = w * h;
  const open = (i: number): boolean => plot[i] !== NONE && water[i] === 0 && trunk[i] === 0 && deposit[i] === NONE;
  const seen = new Uint8Array(n);
  const queue: number[] = [];
  for (let dy = -HOUSE_CLEAR; dy <= HOUSE_CLEAR; dy++)
    for (let dx = -HOUSE_CLEAR; dx <= HOUSE_CLEAR; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== HOUSE_CLEAR) continue;
      const [x, y] = [house[0] + dx, house[1] + dy];
      const i = y * w + x;
      if (x >= 0 && y >= 0 && x < w && y < h && open(i)) {
        seen[i] = 1;
        queue.push(i);
      }
    }
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k] ?? 0;
    const [x, y] = [i % w, Math.floor(i / w)];
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
      if (j >= 0 && seen[j] === 0 && open(j)) {
        seen[j] = 1;
        queue.push(j);
      }
  }
  return seen;
}

/** Whether a tile has a reached tile beside it, side by side. */
function besideReached(i: number, w: number, h: number, reached: Uint8Array): boolean {
  const [x, y] = [i % w, Math.floor(i / w)];
  return (
    (x > 0 && reached[i - 1] === 1) ||
    (x < w - 1 && reached[i + 1] === 1) ||
    (y > 0 && reached[i - w] === 1) ||
    (y < h - 1 && reached[i + w] === 1)
  );
}

/** What a land's seams come to: the tiles of each thing, how many a line from the house reaches, and their plots. */
export function seamsLaid(
  parts: Pick<LandParts, "w" | "h" | "water" | "trunk" | "plot">,
  deposit: Uint8Array,
  rich: Uint8Array,
  house: readonly [number, number],
): SeamsLaid {
  const { w, h, plot } = parts;
  const reached = reachedFrom(parts, deposit, house);
  const tiles: Partial<Record<DepositName, number>> = {};
  const plots = new Set<number>();
  let [near, starters, inPower] = [0, 0, 0];
  for (let i = 0; i < w * h; i++) {
    if ((rich[i] ?? 0) <= 1) continue;
    const d = DEPOSIT_OF.get(deposit[i] ?? NONE);
    if (d !== undefined) tiles[d] = (tiles[d] ?? 0) + 1;
    plots.add(plot[i] ?? NONE);
    if (besideReached(i, w, h, reached)) near++;
    if (plot[i] === 0) {
      starters++;
      if (powered(i, w, house)) inPower++;
    }
  }
  return {
    tiles,
    reached: near,
    starters,
    powered: inPower,
    plots: [...plots].toSorted((a, b) => a - b),
  };
}
