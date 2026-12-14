/**
 * A site's ground read from the world's files (`@sequoia-leaf/world`), in place of the old region: the `SiteGround` the
 * land maker takes (`landParts`). The world keeps a byte a tile of ground (ground.png), heights a texel every
 * `HEIGHT_STEP` tiles (height.png), and, once the generator writes it, each tile's site (sites.png: 0 on none, else the
 * site's place in world.json's `sites` plus 1). Until then a site is its box.
 */
import { hashU } from "@sequoia-leaf/core/plane.ts";
import { landFromRecord, landText, placeOn, type SeamSize, type Yard } from "@sequoia-leaf/factory";
import type { TownKind } from "@sequoia-leaf/land";
import { GROUNDS, HEIGHT_STEP, roadLengths, type Site, type World } from "@sequoia-leaf/world";

import { SEED, type SiteGround } from "./ground.ts";
import { type DepositName, outpostRule, outpostSeams, richAt, type SiteRule } from "./rule.ts";
import { backTo, fits, holdsOn, holdsYard, landOr, settledRefusal, type Size, yardRule } from "./site.ts";

export interface WorldGround {
  /** Tiles a side. */
  readonly size: number;
  /** ground.png: a byte a tile, its ground in the low four bits (`GROUNDS`), detail above. */
  readonly ground: Uint8Array;
  /** height.png: a texel every `HEIGHT_STEP` tiles a side, 0 low to 255 high. */
  readonly height: Uint8Array;
  /** sites.png, or null until the generator writes it (a site is then its box). */
  readonly sites: Uint8Array | null;
}

/**
 * The land maker's ground for each of the world's. It knew no field, green or lying: each is open ground to it, as a
 * plot's grass is (a field is cleared ground, a green the town's, and what lies in the ground is the rule's to lay).
 */
const SEED_OF: Readonly<Record<(typeof GROUNDS)[number], number>> = {
  grass: SEED.grass,
  trees: SEED.trees,
  clay: SEED.clay,
  stone: SEED.stone,
  water: SEED.water,
  road: SEED.road,
  sand: SEED.sand,
  shallows: SEED.shallows,
  marsh: SEED.marsh,
  rock: SEED.rock,
  face: SEED.face,
  field: SEED.grass,
  green: SEED.grass,
  lying: SEED.grass,
};
const SEED_BY_BYTE = GROUNDS.map((g) => SEED_OF[g]);
/** Grounds no outline holds, as the old plan's held none: water, shallows, rock face and road. */
const NEVER_INSIDE = new Set<number>([SEED.water, SEED.shallows, SEED.face, SEED.road]);

/**
 * A site's ground: its box, the world's ground and heights over it, and its outline: `inside` where a test or tool draws
 * one, else the world's sites.png, else the box; each less the grounds no outline holds. The site's place in world.json's
 * `sites` names it in sites.png.
 */
export function worldSiteGround(
  world: WorldGround,
  site: Pick<Site, "id" | "x" | "y" | "w" | "h" | "gate"> & Partial<Pick<Site, "yard">>,
  place: number,
  drawn?: Uint8Array,
): SiteGround {
  const { w, h } = site;
  const n = w * h;
  const ground = new Uint8Array(n);
  const wet = new Uint8Array(n);
  const inside = new Uint8Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [i, t] = [y * w + x, (site.y + y) * world.size + site.x + x];
      const byte = world.ground[t] ?? 0;
      const seed = SEED_BY_BYTE[byte & 15] ?? SEED.grass;
      ground[i] = seed;
      // Grass and trees keep their wetness two bits up their detail.
      if (seed === SEED.grass || seed === SEED.trees) wet[i] = (byte >> 6) & 3;
      const ours = drawn ? drawn[i] === 1 : world.sites ? world.sites[t] === place + 1 : true;
      inside[i] = ours && !NEVER_INSIDE.has(seed) ? 1 : 0;
    }
  const height = heightsOver(world, site.x, site.y, w, h);
  let [low, top] = [Infinity, -Infinity];
  for (let i = 0; i < n; i++)
    if (inside[i] === 1) [low, top] = [Math.min(low, height[i] ?? 0), Math.max(top, height[i] ?? 0)];
  const span = Math.max(1, top - low);
  const high = Uint8Array.from(height, (v) => Math.max(0, Math.min(255, Math.round(((v - low) * 255) / span))));
  const gate: [number, number] = [site.gate.x - site.x, site.gate.y - site.y];
  const yard =
    site.yard === undefined
      ? undefined
      : ([site.yard.x - site.x, site.yard.y - site.y, site.yard.w, site.yard.h] as const);
  return { w, h, ground, inside, high, wet, gate, salt: hashU(site.id, 0x517e), ...(yard ? { yard } : {}) };
}

/** Each tile's height over a box, between the texels round it (a texel's value at its middle), in 256ths of a step. */
function heightsOver(world: WorldGround, x0: number, y0: number, w: number, h: number): Float64Array {
  const side = world.size / HEIGHT_STEP;
  const at = (tx: number, ty: number): number =>
    world.height[Math.max(0, Math.min(side - 1, ty)) * side + Math.max(0, Math.min(side - 1, tx))] ?? 0;
  const out = new Float64Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [fx, fy] = [(x0 + x + 0.5) / HEIGHT_STEP - 0.5, (y0 + y + 0.5) / HEIGHT_STEP - 0.5];
      const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
      const [ax, ay] = [fx - ix, fy - iy];
      const top = at(ix, iy) * (1 - ax) + at(ix + 1, iy) * ax;
      const bottom = at(ix, iy + 1) * (1 - ax) + at(ix + 1, iy + 1) * ax;
      out[y * w + x] = top * (1 - ay) + bottom * ay;
    }
  return out;
}

/**
 * A world site's land record for a yard (none: a member with no yard yet), as Leaf makes it at the take (`placing` in
 * the api's `world/land.ts`): the land maker on the site's outline under the yard's rule, written as Leaf keeps it.
 * `place` is the site's index in the world's sites; its yard box is where the stamp prefers to stand, so it is asked
 * for, never left out. Or why the site cannot carry it. The page's site-land worker makes a first home's card with it,
 * so the card shows the land the take gives.
 */
export function siteLandText(
  world: WorldGround,
  site: Pick<Site, "id" | "x" | "y" | "w" | "h" | "gate" | "yard">,
  place: number,
  yard: Yard | null,
): { readonly text: string } | { readonly refused: string } {
  const parts = landOr(worldSiteGround(world, site, place), yardRule(yard));
  return "refused" in parts ? parts : { text: landText(parts) };
}

/**
 * Whether a world site has room for a yard that needs `need` (`yardNeeds`) as a move there lays it: its box first (`fits`),
 * then the box of what it keeps wholly inside the site's outline with room all round (`holdsYard`, the move's own test).
 * Cheap, so the page's map asks it of every free home it marks.
 */
export function yardRoom(
  world: WorldGround,
  site: Pick<Site, "id" | "x" | "y" | "w" | "h" | "gate" | "yard">,
  place: number,
  need: { readonly w: number; readonly h: number },
): boolean {
  return fits(site, need) && holdsYard(worldSiteGround(world, site, place), need);
}

/**
 * Whether a yard lays on a world site as a move there lays it (`placing` in the api's `world/land.ts`): null where it
 * does, else why not, in the words the move refuses it with. Asked only of a site that holds the yard (`fits`). The
 * page's site-land worker asks it for a free home's card, so the card offers Move only where the move lays. `stood` is
 * the box the yard left this site with, where it stood here before (`world_stood`).
 */
export function yardLays(
  world: WorldGround,
  site: Pick<Site, "id" | "x" | "y" | "w" | "h" | "gate" | "yard">,
  place: number,
  yard: Yard,
  stood: Size | null = null,
): string | null {
  const back = backTo(yard, stood);
  const ground = worldSiteGround(world, site, place);
  const settledWhy = settledRefusal(ground, yard, back);
  if (settledWhy !== null) return settledWhy;
  const rule = yardRule(yard, back);
  const parts = landOr(ground, rule);
  if ("refused" in parts) return parts.refused;
  const land = landFromRecord(landText(parts), "");
  if (land === null) throw new Error("A land made for a yard does not read back");
  const placed = placeOn(
    yard,
    land,
    holdsOn(rule.home?.built ?? null, parts),
    yard.routes.map((r) => r.length),
  );
  return "refused" in placed ? placed.refused : null;
}

/**
 * The ground a yard with no home site is laid on, off the world (12-10): open grass round the box it needs, twice that
 * each way, its gate on the south edge. Its land is its own until it takes a home, and moves there as any yard moves.
 */
export function offWorldGround(need: { readonly w: number; readonly h: number }, salt: number, tiles = 0): SiteGround {
  // Twice the box each way, and room three times over for the land it holds (`tiles`): what it owns and could buy.
  const scale = Math.max(2, Math.sqrt((3 * tiles) / Math.max(1, need.w * need.h)));
  const [w, h] = [Math.max(96, Math.ceil(need.w * scale)), Math.max(80, Math.ceil(need.h * scale))];
  const n = w * h;
  const inside = new Uint8Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) inside[y * w + x] = 1;
  return {
    w,
    h,
    ground: new Uint8Array(n).fill(SEED.grass),
    inside,
    high: new Uint8Array(n).fill(128),
    wet: new Uint8Array(n).fill(1),
    gate: [Math.floor(w / 2), h - 1],
    // Its yard in the middle, with room all round for every plot it could buy (12-11): no road comes to it.
    yard: [Math.floor((w - need.w) / 2), Math.floor((h - need.h) / 2), need.w, need.h],
    salt,
  };
}

/** What an outpost gate would hold were its land made now (`gateSeams`): its town's kind, its road, richness and seams. */
export interface GateSeams {
  /** Its town's kind as the land maker names it: the capital's is the metropolis. */
  readonly kind: TownKind;
  /** Whole road tiles from the capital's square to its gate along the quickest way; null where none joins them. */
  readonly road: number | null;
  readonly rich: SeamSize;
  readonly tiles: readonly (readonly [DepositName, number])[];
}

// Every gate measures from the same square. Growing the country gives it a new World and a new road search.
const fromCapital = new WeakMap<World, ReturnType<typeof roadLengths>>();

/**
 * What an outpost gate would hold were its land made now: its town's two things, at the richness of its road from the
 * capital's square (`richAt`), measured on the world as it is. A land is made once, so what it holds is fixed then and a
 * later road never moves it. The page's card and Leaf's land record both ask this, so they never disagree.
 */
export function gateSeams(w: World, site: Pick<Site, "node" | "town">): GateSeams {
  let length = fromCapital.get(w);
  if (!length) {
    const capital = w.towns.find((t) => t.kind === "capital");
    length = capital ? roadLengths(w, capital.node) : () => null;
    fromCapital.set(w, length);
  }
  const made = length(site.node);
  const road = made === null ? null : Math.round(made);
  const town = w.towns[site.town]?.kind ?? "open";
  const kind: TownKind = town === "capital" ? "metropolis" : town;
  return { kind, road, rich: richAt(road), tiles: outpostSeams(kind) };
}

/** The rule an outpost gate's land is made under now (`gateSeams`, `outpostRule`). */
export const gateRule = (w: World, site: Pick<Site, "node" | "town">): SiteRule => {
  const at = gateSeams(w, site);
  return outpostRule(at.kind, at.rich);
};
