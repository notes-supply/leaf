import { type Land, NONE, redwoodAt, type Solid, TILE_PX, type Yard, yardSolid } from "@sequoia-leaf/factory";
import { EDGE, IN_THE_WAY, OUTSIDE, WATER } from "@sequoia-leaf/factory/footing.ts";
import { ROAD_HALF } from "@sequoia-leaf/world";

import { type Gate, type Lane, laneSteps } from "../lane.ts";

/** Room either side of the arch for the people coming for orders, in art pixels. */
export const GATE_VERGE = 4.5 * TILE_PX;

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

export function siteSolid(yard: Yard): Solid {
  const { land } = yard;
  const base = yardSolid(yard);
  return {
    version: () => base.version(),
    at(x, y) {
      const why = base.at(x, y);
      if (why !== OUTSIDE) return why;
      const i = Math.floor(y / TILE_PX) * land.w + Math.floor(x / TILE_PX);
      if ((land.plot[i] ?? NONE) === NONE) return EDGE;
      if (land.water[i] === 1 && land.ford[i] !== 1) return WATER;
      return redwoodAt(yard, i) ? IN_THE_WAY : null;
    },
  };
}
