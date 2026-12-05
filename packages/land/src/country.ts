/**
 * What the region's towns do to the land round them (`Land.setTowns`): within a town's own country
 * (as far as its home parcels reach) meadows set the line wood must pass higher, most near the town,
 * and copses stand in them; and how far the nearest town is from a place, for where a resource
 * begins (`ResourceRoom`). The land asks it for the towns whose country reaches the tiles it is
 * making (`nearIn`), so that each tile asks only of those.
 */
import type { Spot } from "./cover.ts";
import { ramp, unit, vnoise } from "./noise.ts";

/** A town as the land asks of it (`Land.setTowns`): where its square's middle is, in tiles, how far its own ground reaches from there, and how far its own country. */
export interface TownAt {
  readonly x: number;
  readonly y: number;
  readonly ground: number;
  readonly home: number;
}

/** The copses a town's country is given: the scale of their noise in tiles, where on it they begin and how far it rises to their middles, and how much more wooded their middles are. */
const COPSE = { scale: 23, from: 0.72, rise: 0.08, more: 0.62 } as const;
/** How much higher a town's country sets the line wood must pass to stand: its meadows, cleared most near the town and less toward its country's edge. */
const MEADOW = 0.2;

/** And those whose country reaches the tiles being made. */
export class Country {
  readonly #seed: number;
  towns: readonly TownAt[] = [];
  /** The towns whose own country reaches the tiles being made (`nearIn`): one list, filled anew each time, since a map asks for every texel. */
  readonly #near: TownAt[] = [];

  constructor(seed: number) {
    this.#seed = seed;
  }

  /** Keeps which towns' own country reaches a box of tiles (`x0`, `y0` up to but not `x1`, `y1`), for the tiles in it to ask; gives whether any does. */
  nearIn(x0: number, y0: number, x1: number, y1: number): boolean {
    const near = this.#near;
    near.length = 0;
    for (const t of this.towns) {
      const dx = Math.max(x0 - t.x, 0, t.x - x1);
      const dy = Math.max(y0 - t.y, 0, t.y - y1);
      if (dx * dx + dy * dy < t.home * t.home) near.push(t);
    }
    return near.length > 0;
  }

  nearest(x: number, y: number, out: { far: number }): void {
    let least = Number.POSITIVE_INFINITY;
    for (const t of this.towns) least = Math.min(least, (x - t.x) * (x - t.x) + (y - t.y) * (y - t.y));
    out.far = Math.sqrt(least);
  }

  /**
   * What a town's country does to a filled spot in it, among the towns `nearIn` kept: its meadows
   * (`MEADOW`) set the line wood must pass higher, most near the town and none at its country's
   * edge; and its copses (`COPSE`) make it more wooded, small woods in the meadows where a noise some
   * tens of tiles across is highest, none on the town's own ground and fading in past it, and fading
   * out toward its country's edge.
   */
  shape(x: number, y: number, s: Spot): void {
    if (this.#near.length === 0) return;
    const c = vnoise(x / COPSE.scale, y / COPSE.scale, this.#seed + 67);
    let [copse, meadow] = [0, 0];
    for (const t of this.#near) {
      const d2 = (x - t.x) * (x - t.x) + (y - t.y) * (y - t.y);
      if (d2 >= t.home * t.home) continue;
      const d = Math.sqrt(d2);
      meadow = Math.max(meadow, 1 - ramp(d, t.ground + 300, t.home));
      if (d > t.ground) copse = Math.max(copse, Math.min(unit((d - t.ground - 100) / 200), unit((t.home - d) / 300)));
    }
    s.line += MEADOW * meadow;
    if (c > COPSE.from) s.wood += copse * COPSE.more * unit((c - COPSE.from) / COPSE.rise);
  }
}
