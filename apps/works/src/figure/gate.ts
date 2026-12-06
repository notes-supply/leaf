/**
 * A yard on its site, walked (`docs/COUNTRY.md`, section 11): what is solid for you and for the pony
 * trap inside the yard's fence and out of it.
 *
 * Inside the fence, the yard's own rule (`yardSolid`: the stream but its fords, a standing redwood,
 * the depot, every piece but those that lie flat). Outside it, on the site's land the yard does not
 * own, wild land: walked, but for water and a standing redwood. Off the site's plots, the country's
 * (`solid.ts`). And the fence itself, along every edge between land the yard owns and land it does
 * not, drawn or not: so you leave and come in by the gate and nowhere else. To the trap the gate is
 * shut, and the whole of the yard's inside is solid (`INSIDE`): it is never called there, drawn up
 * there or driven in, by the one rule. The fence lies wholly on the outside, so inside it you walk to
 * the very edge of the yard's land, as in a yard alone; and the tile just outside the gate (its
 * porch) carries none while the gate is open, so the way through is a whole tile wide.
 *
 * The gate is the yard's own, where a yard alone has it (`gateOf`): where the path south from the
 * depot's door meets the fence. It is not the site's gate (Leaf's, where the site meets a road or
 * lane, `site.ts`): on a site whose stamp stands away from that, you cross the site's wild land
 * between the two.
 */
import {
  type Land,
  NONE,
  type Place,
  redwoodAt,
  type Solid,
  TILE_PX,
  type Yard,
  yardSolid,
} from "@sequoia-leaf/factory";
import { IN_THE_WAY, WATER } from "@sequoia-leaf/land";

/** Why nothing may stand at a place on the fence. */
export const FENCE = "fence";
/** Why the trap may not stand at a place: inside the fence, on the yard's own land. */
export const INSIDE = "inside";
/** How deep the fence is, outside the yard's land, in pixels: deeper than one look along a walk (two pixels), so no walk steps over it. */
const DEPTH = 4;

/** The yard's gate: where the path south from the depot's door meets the fence, the middle of its sill in the yard's pixels. */
export function gateOf(land: Land, owned: readonly boolean[]): Place {
  const [cx, cy] = land.depot;
  let gy = cy + 2;
  while (gy < land.h && (owned[land.plot[gy * land.w + cx] ?? NONE] ?? false)) gy++;
  return { x: cx * TILE_PX + 8, y: gy * TILE_PX };
}

/** What is solid round a yard on its site: for you (the gate open), for the trap (shut); and whether a place is inside the fence. */
export interface SiteSolids {
  readonly you: Solid;
  readonly trap: Solid;
  inside(p: Place): boolean;
  /** Just outside the gate, where the trap stops for you: a tile south of its sill. */
  outside(): Place;
}

/** What is worked out of a yard once for each change the rules count (`rev`): which plots it owns, its gate, and its own rule. */
interface Kept {
  readonly yard: Yard;
  readonly rev: number;
  readonly owned: readonly boolean[];
  readonly gate: Place;
  readonly own: Solid;
}

/**
 * The solids round the yard that runs (`yard`, asked each time: the page may take another) on its
 * site, with the country's (`country`, in the page's places) off the site's plots.
 */
export function siteSolids(yard: () => Yard, country: Solid): SiteSolids {
  const kept: { now: Kept | null } = { now: null };
  const read = (): Kept => {
    const y = yard();
    const k = kept.now;
    if (k !== null && k.yard === y && k.rev === y.rev) return k;
    const owned = y.land.plots.map((p) => y.plots.includes(p.plot));
    kept.now = { yard: y, rev: y.rev, owned, gate: gateOf(y.land, owned), own: yardSolid(y) };
    return kept.now;
  };
  /** Whether a tile is on a plot the yard owns. */
  const mine = (k: Kept, tx: number, ty: number): boolean => {
    const { land } = k.yard;
    return tx >= 0 && ty >= 0 && tx < land.w && ty < land.h && (k.owned[land.plot[ty * land.w + tx] ?? NONE] ?? false);
  };
  /** Whether a place is on the fence: on land the yard does not own, near an edge of its tile with the yard's land beyond; but the gate's porch while it is open. */
  const fenced = (k: Kept, x: number, y: number, open: boolean): boolean => {
    const [tx, ty] = [Math.floor(x / TILE_PX), Math.floor(y / TILE_PX)];
    if (mine(k, tx, ty) || (open && tx * TILE_PX + 8 === k.gate.x && ty * TILE_PX === k.gate.y)) return false;
    const [fx, fy] = [x - tx * TILE_PX, y - ty * TILE_PX];
    if (fx < DEPTH && mine(k, tx - 1, ty)) return true;
    if (fx >= TILE_PX - DEPTH && mine(k, tx + 1, ty)) return true;
    return (fy < DEPTH && mine(k, tx, ty - 1)) || (fy >= TILE_PX - DEPTH && mine(k, tx, ty + 1));
  };
  /** Why nothing may stand at a place: for you (the gate open), or for the trap (`open` false), to which all the yard's inside is solid. */
  const at = (x: number, y: number, open: boolean): string | null => {
    const k = read();
    const [tx, ty] = [Math.floor(x / TILE_PX), Math.floor(y / TILE_PX)];
    if (!open && mine(k, tx, ty)) return INSIDE;
    if (fenced(k, x, y, open)) return FENCE;
    const { land } = k.yard;
    const on = tx >= 0 && ty >= 0 && tx < land.w && ty < land.h;
    const i = ty * land.w + tx;
    const plot = on ? (land.plot[i] ?? NONE) : NONE;
    if (plot === NONE) return country.at(x, y);
    if (k.owned[plot] ?? false) return k.own.at(x, y);
    // Wild land: the yard's, not owned.
    if (land.water[i] === 1 && land.ford[i] !== 1) return WATER;
    return redwoodAt(k.yard, i) ? IN_THE_WAY : null;
  };
  /** A number that moves when the yard changes or the country's solid does. */
  const seen = { rev: -1, country: -1, version: 0 };
  const version = (): number => {
    const [r, c] = [yard().rev, country.version()];
    if (r !== seen.rev || c !== seen.country) Object.assign(seen, { rev: r, country: c, version: seen.version + 1 });
    return seen.version;
  };
  return {
    you: { at: (x, y) => at(x, y, true), version },
    trap: { at: (x, y) => at(x, y, false), version },
    inside: (p) => {
      const k = read();
      return mine(k, Math.floor(p.x / TILE_PX), Math.floor(p.y / TILE_PX));
    },
    outside: () => {
      const g = read().gate;
      return { x: g.x, y: g.y + TILE_PX };
    },
  };
}
