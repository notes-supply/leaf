/**
 * A yard on its site, walked: what is solid for you and for the pony
 * trap inside the yard's fence and out of it.
 *
 * Inside the fence, the yard's own rule (`yardSolid`: the stream but its fords, a standing redwood,
 * the depot, every piece but those that lie flat). Outside it, on the site's land the yard does not
 * own, wild land: walked, but for water and a standing redwood. Off the site's plots, the country's
 * (`solid.ts`). A fence does not hold a person: you cross it anywhere, with a hop (`out.ts`), and a
 * way found across it goes by the gate where that is not far out of the way. It holds the trap: along
 * every edge between land the yard owns and land it does not, drawn or not, wholly outside the yard's
 * land, the gate shut too; and to the trap the whole of the yard's inside is solid (`INSIDE`), so it
 * is never called there, drawn up there or driven in, by the one rule.
 *
 * The yard's gate is its site's (`gateOf`): where the world's lane meets the site's outline, where its
 * carts come and the trap waits, told for the land by whoever knows the site (`tellGate`: the running
 * yard's by its claim, `country/wired.ts`; a neighbour's and your places' from the world). Its lane runs from there to the depot's door
 * (`lane.ts`). A yard on no site (the guild land, or a site not told yet) keeps the gate it always had:
 * where the line south from the depot's door meets the fence.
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
import { ROAD_HALF } from "@sequoia-leaf/world";

import { type Gate, type Lane, laneFor, laneSteps } from "../lane.ts";

/** Room either side of the arch for the people coming for orders, in art pixels. */
export const GATE_VERGE = 4.5 * TILE_PX;

/** Why nothing may stand at a place on the fence. */
export const FENCE = "fence";
/** Why the trap may not stand at a place: inside the fence, on the yard's own land. */
export const INSIDE = "inside";
/** How deep the fence is to the trap, outside the yard's land, in pixels: deeper than one look along a drive (two pixels), so none passes over it. */
const DEPTH = 4;

/** Each land's site's gate, as told (`tellGate`): its tile, in the land's tiles; by its record's id (one land, however often read), else by the land. */
const toldById = new Map<string, readonly [number, number]>();
const toldByLand = new WeakMap<Land, readonly [number, number]>();
const toldOf = (land: Land): readonly [number, number] | undefined =>
  land.id === undefined ? toldByLand.get(land) : toldById.get(land.id);

/** Tells the gate of the site `land` was made for: its tile in the land's tiles (the site's gate less the land's corner, in tiles of the country). */
export function tellGate(land: Land, tx: number, ty: number): void {
  const had = toldOf(land);
  if (had?.[0] === tx && had[1] === ty) return;
  if (land.id === undefined) toldByLand.set(land, [tx, ty]);
  else toldById.set(land.id, [tx, ty]);
}

/** The yard can open before the country tells it where the gate stands.
 * Trace the new lane while the map is arriving, leaving the gate and the
 * visible layout alone. An edit or a newer answer takes precedence. */
export function* prepareGate(y: Yard, tx: number, ty: number): Generator<void, Lane | undefined> {
  const { land, rev } = y;
  if (toldOf(land)) return;
  const steps = laneSteps(y, siteGate(land, [tx, ty]));
  while (y.rev === rev && !toldOf(land)) {
    const next = steps.next();
    if (next.done) return next.value;
    yield;
  }
  return undefined;
}

/** The tile of the gate told for a land's site, or null where none was. */
export const siteGateOf = (land: Land): readonly [number, number] | null => toldOf(land) ?? null;

/** Whether a tile is one of the land's (on the site's outline or in it). */
const onSite = (land: Land, tx: number, ty: number): boolean =>
  tx >= 0 && ty >= 0 && tx < land.w && ty < land.h && (land.plot[ty * land.w + tx] ?? NONE) !== NONE;

/**
 * The gate on a site's tile `at`: the way out through it is to the side of the tile off the site (of two or
 * more, the one furthest from the depot), its sill that tile's edge, the lane's search beginning on it. A
 * tile told off the site is stepped toward the depot onto it.
 */
function siteGate(land: Land, at: readonly [number, number]): Gate {
  let [tx, ty] = at;
  const [dx0, dy0] = [land.depot[0] - tx, land.depot[1] - ty];
  for (let k = 0; k < 6 && !onSite(land, tx, ty); k++)
    if (Math.abs(dx0) >= Math.abs(dy0)) tx += Math.sign(dx0);
    else ty += Math.sign(dy0);
  let out: readonly [number, number] =
    Math.abs(dx0) >= Math.abs(dy0) ? [-Math.sign(dx0) || 1, 0] : [0, -Math.sign(dy0) || 1];
  let best = -Infinity;
  for (const d of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ] as const) {
    if (onSite(land, tx + d[0], ty + d[1])) continue;
    const away = -(d[0] * (land.depot[0] - tx) + d[1] * (land.depot[1] - ty));
    if (away > best) [best, out] = [away, d];
  }
  const [mx, my] = [tx * TILE_PX + TILE_PX / 2, ty * TILE_PX + TILE_PX / 2];
  // The lane comes in from the gate's own tile, though it is the world's lane and none of the land's plots, and past it.
  const mouth: [number, number] = [at[0] * TILE_PX + out[0] * (TILE_PX + 2), at[1] * TILE_PX + out[1] * (TILE_PX + 2)];
  return {
    x: mx + (out[0] * TILE_PX) / 2,
    y: my + (out[1] * TILE_PX) / 2,
    out,
    tile: [tx, ty],
    mouth,
    half: ROAD_HALF.lane * TILE_PX,
  };
}

/** The gate of a yard on no site: where the line south from the depot's door meets the fence. */
function fenceGate(land: Land, owned: readonly boolean[]): Gate {
  const [cx, cy] = land.depot;
  let gy = cy + 2;
  while (gy < land.h && (owned[land.plot[gy * land.w + cx] ?? NONE] ?? false)) gy++;
  return {
    x: cx * TILE_PX + 8,
    y: gy * TILE_PX,
    out: [0, 1],
    tile: [cx, gy - 1],
    mouth: [cx * TILE_PX + 8, gy * TILE_PX + 10],
  };
}

/**
 * The yard's gate: its site's, where one was told for its land (`tellGate`); else where the line south
 * from the depot's door meets the fence. The middle of its sill in the yard's pixels, the way out, and the
 * tile just inside.
 */
export function gateOf(land: Land, owned: readonly boolean[]): Gate {
  const at = toldOf(land);
  return at ? siteGate(land, at) : fenceGate(land, owned);
}

/** What is solid round a yard on its site: for you (no fence), for the trap (the fence, the gate shut, the yard's inside); and whether a place is inside the fence. */
export interface SiteSolids {
  readonly you: Solid;
  readonly trap: Solid;
  inside(p: Place): boolean;
  /** Just outside the gate, where the trap stops for you: a tile out from its sill. */
  outside(): Place;
  /** Just inside the gate, `by` pixels in from where the trap stops (`outside`). */
  sill(by: number): Place;
  /** Whether a place is on the lane where it goes through the fence of the yard that runs: a person walks through there, no hop. */
  onLane(p: Place): boolean;
  /**
   * Just outside the gate of the yard whose inside a place is in, yours or a neighbour's held still
   * beside it (where the trap waits for you there), the way out through it, and whether it is yours; null
   * outside every fence.
   */
  gateFor(p: Place): { readonly porch: Place; readonly out: readonly [number, number]; readonly own: boolean } | null;
}

/** What is worked out of a yard once for each change the rules count (`rev`): which plots it owns, its gate, and its own rule. */
interface Kept {
  readonly yard: Yard;
  readonly rev: number;
  readonly owned: readonly boolean[];
  readonly gate: Gate;
  readonly own: Solid;
  /** The site's gate told when it was worked out (`tellGate`), if one was. */
  readonly site: readonly [number, number] | undefined;
}

/**
 * What lies beside the yard that runs (`stills/`), with its land's corner in the page's pixels: a
 * neighbour's yard held still, or a free site's land, which nobody holds.
 */
export type Beside = { readonly yard: Yard; readonly at: Place } | { readonly land: Land; readonly at: Place };

/** Each yard's own, kept by the yard for its revision. */
const keptBy = new WeakMap<Yard, Kept>();
function keptOf(y: Yard): Kept {
  const k = keptBy.get(y);
  if (k !== undefined && k.rev === y.rev && toldOf(y.land) === k.site) return k;
  const owned = y.land.plots.map((p) => y.plots.includes(p.plot));
  const made = { yard: y, rev: y.rev, owned, gate: gateOf(y.land, owned), own: yardSolid(y), site: toldOf(y.land) };
  keptBy.set(y, made);
  return made;
}

/** Just outside a yard's gate, where the trap stops for you, in the yard's own pixels (from its land's corner): a tile out from its sill. */
export function outsideGate(y: Yard): Place {
  return porchOf(keptOf(y), { x: 0, y: 0 });
}

/** Whether a tile is on a plot the yard owns. */
function mine(k: Kept, tx: number, ty: number): boolean {
  const { land } = k.yard;
  return tx >= 0 && ty >= 0 && tx < land.w && ty < land.h && (k.owned[land.plot[ty * land.w + tx] ?? NONE] ?? false);
}

/** Whether a place is on the fence (the trap's): on land the yard does not own, near an edge of its tile with the yard's land beyond. */
function fenced(k: Kept, x: number, y: number): boolean {
  const [tx, ty] = [Math.floor(x / TILE_PX), Math.floor(y / TILE_PX)];
  if (mine(k, tx, ty)) return false;
  const [fx, fy] = [x - tx * TILE_PX, y - ty * TILE_PX];
  if (fx < DEPTH && mine(k, tx - 1, ty)) return true;
  if (fx >= TILE_PX - DEPTH && mine(k, tx + 1, ty)) return true;
  return (fy < DEPTH && mine(k, tx, ty - 1)) || (fy >= TILE_PX - DEPTH && mine(k, tx, ty + 1));
}

/** Why nothing may stand on a tile (`i`) of wild land: water but at a ford, and a redwood if one stands there (`standing`). */
function wild(land: Land, i: number, standing: boolean): string | null {
  if (land.water[i] === 1 && land.ford[i] !== 1) return WATER;
  return standing ? IN_THE_WAY : null;
}

/** Why nothing may stand at a place of a free site's land (its own pixels): all of it wild, every redwood standing; undefined off its plots. */
function freeAt(land: Land, x: number, y: number): string | null | undefined {
  const [tx, ty] = [Math.floor(x / TILE_PX), Math.floor(y / TILE_PX)];
  if (tx < 0 || ty < 0 || tx >= land.w || ty >= land.h) return undefined;
  const i = ty * land.w + tx;
  return (land.plot[i] ?? NONE) === NONE ? undefined : wild(land, i, (land.tree[i] ?? -1) >= 0);
}

/**
 * Why nothing may stand at a place of a yard's land (its own pixels): for you, or for the trap (`trap`),
 * to which the fence and all the yard's inside are solid; undefined off its plots, where it says nothing.
 */
function yardAt(k: Kept, x: number, y: number, trap: boolean): string | null | undefined {
  const [tx, ty] = [Math.floor(x / TILE_PX), Math.floor(y / TILE_PX)];
  if (trap && mine(k, tx, ty)) return INSIDE;
  // A fence holds the trap; a person hops it (`out.ts`).
  if (trap && fenced(k, x, y)) return FENCE;
  const { land } = k.yard;
  const on = tx >= 0 && ty >= 0 && tx < land.w && ty < land.h;
  const i = ty * land.w + tx;
  const plot = on ? (land.plot[i] ?? NONE) : NONE;
  if (plot === NONE) return undefined;
  return (k.owned[plot] ?? false) ? k.own.at(x, y) : wild(land, i, redwoodAt(k.yard, i));
}

/**
 * The solids round the yard that runs (`yard`, asked each time: the page may take another) on its
 * site, and round each neighbour's yard held still beside it (`beside`, asked each time), with the
 * country's (`country`, in the page's places) off all their plots. A neighbour's yard is solid as
 * your own: its pieces and water to you, its fence and all its inside to the trap.
 */
export function siteSolids(yard: () => Yard, country: Solid, beside: () => readonly Beside[] = () => []): SiteSolids {
  const read = (): Kept => keptOf(yard());
  /** Why nothing may stand at a place: the yard that runs, else the neighbour's whose plots it is on, else the country. */
  const at = (x: number, y: number, trap: boolean): string | null => {
    const own = yardAt(read(), x, y, trap);
    if (own !== undefined) return own;
    for (const b of beside()) {
      const [bx, by] = [x - b.at.x, y - b.at.y];
      const there = "yard" in b ? yardAt(keptOf(b.yard), bx, by, trap) : freeAt(b.land, bx, by);
      if (there !== undefined) return there;
    }
    return country.at(x, y);
  };
  /** A number that moves when the yard changes, the neighbours held still do, or the country's solid does. */
  const seen = { rev: -1, country: -1, beside: beside(), version: 0 };
  const version = (): number => {
    const [r, c, b] = [yard().rev, country.version(), beside()];
    if (r !== seen.rev || c !== seen.country || b !== seen.beside)
      Object.assign(seen, { rev: r, country: c, beside: b, version: seen.version + 1 });
    return seen.version;
  };
  return {
    you: { at: (x, y) => at(x, y, false), version },
    trap: { at: (x, y) => at(x, y, true), version },
    inside: (p) => {
      const k = read();
      return mine(k, Math.floor(p.x / TILE_PX), Math.floor(p.y / TILE_PX));
    },
    outside: () => porchOf(read(), { x: 0, y: 0 }),
    onLane: (p) => {
      const k = read();
      const [tx, ty] = [Math.floor(p.x / TILE_PX), Math.floor(p.y / TILE_PX)];
      const { land } = k.yard;
      return tx >= 0 && ty >= 0 && tx < land.w && ty < land.h && laneFor(k.yard, k.gate).path[ty * land.w + tx] === 1;
    },
    sill: (by) => {
      const k = read();
      const p = porchOf(k, { x: 0, y: 0 });
      return { x: p.x - k.gate.out[0] * by, y: p.y - k.gate.out[1] * by };
    },
    gateFor: (p) => {
      const k = read();
      if (mine(k, Math.floor(p.x / TILE_PX), Math.floor(p.y / TILE_PX)))
        return { porch: porchOf(k, { x: 0, y: 0 }), out: k.gate.out, own: true };
      for (const b of beside()) {
        if (!("yard" in b)) continue;
        const their = keptOf(b.yard);
        if (mine(their, Math.floor((p.x - b.at.x) / TILE_PX), Math.floor((p.y - b.at.y) / TILE_PX)))
          return { porch: porchOf(their, b.at), out: their.gate.out, own: false };
      }
      return null;
    },
  };
}

/** Just outside a yard's gate, its land's corner at `at` on the page: a tile out from its sill. */
const porchOf = (k: Kept, at: Place): Place => ({
  x: at.x + k.gate.x + k.gate.out[0] * TILE_PX,
  y: at.y + k.gate.y + k.gate.out[1] * TILE_PX,
});
