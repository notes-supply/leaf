/**
 * The stamp: the guild land's plots a yard holds anything of (owns, has cleared, is clearing, or has smog on), and its
 * yard plot, laid at a home's heart, each tile as the guild land has it. Every plot of it lies whole inside the site's
 * outline with `CLEAR` tiles of the outline all round it. It is never turned: every tile of it keeps its offset from the
 * yard plot's corner, so a yard's pieces stand where they stood. No other guild plot is laid, even in a ring the yard
 * has reached (12-09): the rest of the outline is natural plots (`grow.ts`), each of the ring whose box it lies in
 * (`ringBoxOf`), priced by its area (`rings.ts`).
 */
import { LAND, type LandParts, NONE, type PlotParts, PLOTS, YARD_PLOT } from "@sequoia-leaf/factory";

import type { SiteGround } from "./ground.ts";

/** Tiles a plot of the stamp keeps clear of the site's outline on every side. */
export const CLEAR = 4;

/** Where a stamp lies on a site: the yard plot's corner in the box, its furthest ring, and the guild land's plots it holds by their places in the guild land's list, in that order. */
export interface Stamp {
  readonly x: number;
  readonly y: number;
  readonly ring: number;
  readonly plots: readonly number[];
}

/** A guild plot's box from the yard plot's corner. */
const OFFSETS = LAND.plots.map((p) => [p.x - LAND.origin[0], p.y - LAND.origin[1], p.w, p.h] as const);

/** The furthest ring among the plots a yard has reached, the first at least; a plot the guild land does not have is no yard's. */
export function ringReached(reached: readonly string[]): number {
  let ring = 1;
  for (const id of reached) {
    const p = LAND.plots.find((q) => q.id === id);
    if (p === undefined) throw new Error(`The guild land has no plot ${id}.`);
    ring = Math.max(ring, p.ring);
  }
  return ring;
}

/** The box a stamp of these plots and the yard plot needs, its clearance all round, in tiles: what a site's yard box must hold (`fits`). */
export function stampSize(reached: readonly string[]): { readonly w: number; readonly h: number } {
  const boxes = LAND.plots.flatMap((p, k) =>
    p.id === YARD_PLOT || reached.includes(p.id) ? [OFFSETS[k] ?? [0, 0, 0, 0]] : [],
  );
  const [x0, y0] = [Math.min(...boxes.map(([x]) => x)), Math.min(...boxes.map(([, y]) => y))];
  const [x1, y1] = [Math.max(...boxes.map(([x, , w]) => x + w)), Math.max(...boxes.map(([, y, , h]) => y + h))];
  return { w: x1 - x0 + 2 * CLEAR, h: y1 - y0 + 2 * CLEAR };
}

/** Sums of a box of bytes from its corner, one row and column more than the box: what any rectangle of it holds, at once. */
function summed(inside: Uint8Array, w: number, h: number): Int32Array {
  const sum = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += inside[y * w + x] ?? 0;
      sum[(y + 1) * (w + 1) + x + 1] = row + (sum[y * (w + 1) + x + 1] ?? 0);
    }
  }
  return sum;
}

/**
 * Where a yard that holds anything of these plots (`reachedPlots`: owns, has cleared, is clearing, or has smog on)
 * stands on a site, or null where the site does not hold it: those plots and the yard plot, each whole with its
 * clearance, never turned (12-09: no other guild plot is kept, even in a ring the yard has reached); of the places
 * that hold them, within the box the world gives its yard if any does, the one whose depot is nearest the gate, then
 * the furthest north and west.
 */
export function stampOn(
  site: Pick<SiteGround, "w" | "h" | "inside" | "gate" | "yard">,
  reached: readonly string[],
): Stamp | null {
  const { w, h, inside, gate, yard } = site;
  const ring = ringReached(reached);
  const sum = summed(inside, w, h);
  /** Whether a box with its clearance lies wholly inside the outline. */
  const whole = (x: number, y: number, bw: number, bh: number): boolean => {
    const [x0, y0, x1, y1] = [x - CLEAR, y - CLEAR, x + bw + CLEAR, y + bh + CLEAR];
    if (x0 < 0 || y0 < 0 || x1 > w || y1 > h) return false;
    const at = (px: number, py: number): number => sum[py * (w + 1) + px] ?? 0;
    return at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0) === (x1 - x0) * (y1 - y0);
  };
  const kept = LAND.plots.flatMap((p, k) => (p.id === YARD_PLOT || reached.includes(p.id) ? [k] : []));
  const boxes = kept.map((k) => OFFSETS[k] ?? ([0, 0, 0, 0] as const));
  // The corners the kept plots allow at all: every one inside the box with its clearance.
  const [minX, minY] = [Math.min(...boxes.map(([dx]) => dx)), Math.min(...boxes.map(([, dy]) => dy))];
  const [maxX, maxY] = [
    Math.max(...boxes.map(([dx, , bw]) => dx + bw)),
    Math.max(...boxes.map(([, dy, , bh]) => dy + bh)),
  ];
  const [dx, dy] = [LAND.depot[0] - LAND.origin[0], LAND.depot[1] - LAND.origin[1]];
  /** Whether the kept plots, with their clearance, lie inside the yard's box. */
  const inYard = (ox: number, oy: number): boolean =>
    yard !== undefined &&
    ox + minX - CLEAR >= yard[0] &&
    oy + minY - CLEAR >= yard[1] &&
    ox + maxX + CLEAR <= yard[0] + yard[2] &&
    oy + maxY + CLEAR <= yard[1] + yard[3];
  let best: { stamp: Stamp; far: number; inYard: boolean } | null = null;
  for (let oy = CLEAR - minY; oy + maxY + CLEAR <= h; oy++)
    for (let ox = CLEAR - minX; ox + maxX + CLEAR <= w; ox++) {
      if (!boxes.every(([bx, by, bw, bh]) => whole(ox + bx, oy + by, bw, bh))) continue;
      const far = (ox + dx - gate[0]) ** 2 + (oy + dy - gate[1]) ** 2;
      const mine = inYard(ox, oy);
      if (best === null || (mine && !best.inYard) || (mine === best.inYard && far < best.far))
        best = { stamp: { x: ox, y: oy, ring, plots: kept }, far, inYard: mine };
    }
  return best?.stamp ?? null;
}

/**
 * The guild land's ring each tile of a site lies in, from the stamp's yard plot corner: the first ring whose box (the
 * guild land's plots of that ring and nearer, the homestead's first) holds it, or 0 beyond the last. A natural plot
 * takes its ring so (`site.ts`), as the guild plot it stands for had.
 */
export function ringBoxOf(stamp: Pick<Stamp, "x" | "y">): (x: number, y: number) => number {
  return (x, y) => {
    const [gx, gy] = [x - stamp.x, y - stamp.y];
    const k = RING_BOXES.findIndex(([x0, y0, x1, y1]) => gx >= x0 && gy >= y0 && gx < x1 && gy < y1);
    return k < 0 ? 0 : k + 1;
  };
}

/** Each ring's box from the yard plot's corner: the bounds of the guild land's plots of that ring and nearer. */
const RING_BOXES: readonly (readonly [number, number, number, number])[] = Array.from(
  { length: Math.max(...LAND.plots.map((p) => p.ring)) },
  (_, k) => {
    const ours = OFFSETS.filter((_box, n) => (LAND.plots[n]?.ring ?? 0) <= k + 1);
    return [
      Math.min(...ours.map(([x]) => x)),
      Math.min(...ours.map(([, y]) => y)),
      Math.max(...ours.map(([x, , w]) => x + w)),
      Math.max(...ours.map(([, y, , h]) => y + h)),
    ] as const;
  },
);

/** The arrays a land is made of, as `siteLand` fills them (`LandParts`), the box's width with them. */
export type Laying = Pick<LandParts, "w" | "deposit" | "water" | "trunk" | "plot"> & { readonly ford: Uint8Array };

/**
 * Lays a stamp on a land's arrays: each of its plots' tiles as the guild land has them (what lies in
 * the ground, the stream and its fords, the redwoods), numbered by its place among the stamp's plots,
 * and each plot as the guild land gives it, with its name, price, ring, step and clearing. Gives the
 * plots, and the depot's middle tile.
 */
export function layStamp(on: Laying, stamp: Stamp): { plots: PlotParts[]; depot: [number, number] } {
  const [ox, oy] = [stamp.x - LAND.origin[0], stamp.y - LAND.origin[1]];
  stamp.plots.forEach((k, n) => {
    const p = LAND.plots[k];
    if (p === undefined) return;
    for (let y = p.y; y < p.y + p.h; y++)
      for (let x = p.x; x < p.x + p.w; x++) {
        const [i, j] = [y * LAND.w + x, (y + oy) * on.w + x + ox];
        on.plot[j] = n;
        on.deposit[j] = LAND.deposit[i] ?? NONE;
        on.water[j] = LAND.water[i] ?? 0;
        on.ford[j] = LAND.ford[i] ?? 0;
        on.trunk[j] = (LAND.tree[i] ?? -1) >= 0 ? 1 : 0;
      }
  });
  const plots = stamp.plots.map((k): PlotParts => {
    const [p, info] = [LAND.plots[k], PLOTS[k]];
    if (p === undefined || info === undefined) throw new Error(`The guild land has no plot ${k}.`);
    const { id, name, why, price, ring, step } = p;
    return { id, name, why, price, ring, step, ...(info.clearing ? { clearing: info.clearing } : {}) };
  });
  return { plots, depot: [LAND.depot[0] + ox, LAND.depot[1] + oy] };
}
