/**
 * The land: the seeded land of a region and its plan, the same wherever it is worked out. Copied
 * from Outworks' `packages/region` at `eff89a0` (README). It imports only Leaf's hashes and noise
 * (`packages/core/src/plane.ts`).
 *
 * - `noise.ts`: numbers that are the same for the same place and seed, on every engine.
 * - `starter.ts`: what the land is made of, as data: its grounds, its parts, its resources, and what
 *   every home parcel holds at least.
 * - `land.ts`: the ground of every tile, from the seed, a chunk at a time, and what the page reads
 *   of it beyond its ground; made of `relief.ts` (the height), `waters.ts` (rivers and lakes) and
 *   `cover.ts` (what each tile is).
 * - `town.ts`: the towns' squares and pictures, as data.
 * - `plan.ts`: the towns, the roads, the lanes and the parcels, from the seed (`towns.ts`,
 *   `roads.ts`, `lanes.ts`, `homes.ts`, `homecut.ts`, `parcels.ts`, `wide.ts`), a parcel's outline as
 *   the runs of its rows (`outline.ts`), and the parts as bytes (`plan-bytes.ts`); kept on disk by
 *   `cache.ts`, which is not in this index (it reads files). The country's parcels read the land
 *   through `held.ts`: only which tiles a parcel may hold, as cheaply as each can be told.
 * - `map.ts`: the maps of the region a page shows when zoomed right out, parts of the plan too.
 * - `waters-bytes.ts`: the waters as bytes, for a thread of its own to work them out and hand them
 *   over; also the package's `/waters-bytes`, which a page's thread imports alone.
 * - `solid.ts`: what is solid at a place.
 * - `walk.ts`: how fast a character goes, and the pace a mover is held to (the walking rule itself
 *   is the Works' own, `packages/factory/src/footing.ts`); `byroad.ts`, the way by lane and road.
 * - `vehicles.ts`: the vehicles, and how fast they may go.
 * - `claim.ts`: from where a site may be claimed.
 * - `game.ts`: a region opened from a seed under what its land is made of, and the plan's mark.
 */
export * from "./byroad.ts";
export * from "./claim.ts";
export * from "./dry.ts";
export * from "./game.ts";
export * from "./held.ts";
export * from "./kept.ts";
export * from "./needles.ts";
export * from "./homecut.ts";
export * from "./homes.ts";
export * from "./land.ts";
export * from "./lanes.ts";
export * from "./laying.ts";
export * from "./map.ts";
export * from "./noise.ts";
export * from "./outline.ts";
export * from "./parcels.ts";
export * from "./plan-bytes.ts";
export * from "./plan.ts";
export * from "./roads.ts";
export * from "./solid.ts";
export * from "./starter.ts";
export * from "./town.ts";
export * from "./towns.ts";
export * from "./vehicles.ts";
export * from "./walk.ts";
export * from "./waters-bytes.ts";
export type { RiverPoints, WatersSent } from "./waters.ts";
export { SECOND_REACH, WIDE, type WideKind } from "./wide.ts";
