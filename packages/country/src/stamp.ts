/**
 * The stamp (`docs/COUNTRY.md`, section 6): the guild land laid at a home's heart, out to the
 * furthest ring among the plots the yard has reached, the homestead (its first ring) at least. Every
 * plot of it that is laid lies whole inside the site's outline with `CLEAR` tiles of the outline all
 * round it; the plots the yard has reached and the homestead must, and any other that does not is
 * left out, its tiles the country's. Of the places where it may lie, the stamp lies where the most of
 * its plots stay, and of those where the yard's depot is nearest the gate. It is never turned: every
 * tile of it keeps its offset from the yard plot's corner, so a yard's pieces stand where they stood.
 */
import { LAND, type LandParts, NONE, type PlotParts, PLOTS } from "@sequoia-leaf/factory";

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
 * Where a yard that has reached these plots stands on a site, or null where the site does not hold
 * it: the place that keeps the most of the stamp's plots, then the one whose depot is nearest the
 * gate, then the furthest north and west.
 */
export function stampOn(
  site: Pick<SiteGround, "w" | "h" | "inside" | "gate">,
  reached: readonly string[],
): Stamp | null {
  const { w, h, inside, gate } = site;
  const ring = ringReached(reached);
  const sum = summed(inside, w, h);
  /** Whether a box with its clearance lies wholly inside the outline. */
  const whole = (x: number, y: number, bw: number, bh: number): boolean => {
    const [x0, y0, x1, y1] = [x - CLEAR, y - CLEAR, x + bw + CLEAR, y + bh + CLEAR];
    if (x0 < 0 || y0 < 0 || x1 > w || y1 > h) return false;
    const at = (px: number, py: number): number => sum[py * (w + 1) + px] ?? 0;
    return at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0) === (x1 - x0) * (y1 - y0);
  };
  const ours = LAND.plots.flatMap((p, k) => (p.ring <= ring ? [k] : []));
  const must = ours.filter((k) => (LAND.plots[k]?.ring ?? 0) > 1 && reached.includes(LAND.plots[k]?.id ?? ""));
  const fits = (ox: number, oy: number, k: number): boolean => {
    const [dx, dy, bw, bh] = OFFSETS[k] ?? [0, 0, 0, 0];
    return whole(ox + dx, oy + dy, bw, bh);
  };
  // The homestead's nine plots make one box of three plots by three, whose clearance is the box's.
  const [hx, hy, hw, hh] = [-16, -12, 48, 36];
  const [dx, dy] = [LAND.depot[0] - LAND.origin[0], LAND.depot[1] - LAND.origin[1]];
  let best: { stamp: Stamp; far: number } | null = null;
  for (let oy = -hy; oy + hy + hh <= h; oy++)
    for (let ox = -hx; ox + hx + hw <= w; ox++) {
      if (!whole(ox + hx, oy + hy, hw, hh) || !must.every((k) => fits(ox, oy, k))) continue;
      const kept = ours.filter((k) => (LAND.plots[k]?.ring ?? 0) <= 1 || must.includes(k) || fits(ox, oy, k));
      const far = (ox + dx - gate[0]) ** 2 + (oy + dy - gate[1]) ** 2;
      const more = best === null || kept.length > best.stamp.plots.length;
      if (more || (kept.length === best?.stamp.plots.length && far < best.far))
        best = { stamp: { x: ox, y: oy, ring, plots: kept }, far };
    }
  return best?.stamp ?? null;
}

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
