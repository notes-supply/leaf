import { hash, vnoise } from "@sequoia-leaf/core/plane.ts";
import { readTownSiteMap, SITE, type SiteCodes, siteCodes, townSiteMap } from "@sequoia-leaf/country";
/**
 * Sites far out, each from its own land (`docs/COUNTRY.md` 11): Leaf's map of each town's sites
 * (`GET /v1/game/country/towns/<town>/sitemap`, `packages/country` `sitemap.ts`) and your own site
 * from your running yard's land, its owned plots cleared; read a tile at a time by the far rungs' land
 * (`SitedLand`) and what stands (`sitedStands`), so a site's plots, redwoods and stream are drawn as its
 * land has them, never the country's under it: its wild plots as thick with undergrowth as the near view
 * lays them, so a site reads as its land does near in, not as a slab. Your own comes first, then the
 * towns', each as it came.
 */
import { SEED } from "@sequoia-leaf/country/ground";
import type { Land } from "@sequoia-leaf/factory";

/** A still's yard as its site's map is made from it: its land. */
interface Still {
  readonly land: Land;
}

import type { MapLand, Stands } from "./blockpaint.ts";
import { STAND } from "./stands.ts";
import type { Bounds } from "./zoom.ts";

/** Where a town's map is asked for. */
export const siteMapPath = (town: number): string => `/v1/game/country/towns/${town}/sitemap`;
/** The name your own site's map goes by among the maps (a land worker is sent it by that name). */
export const OWN = "sitemap-own";
/** A town's map's name among the maps. */
export const townMapName = (town: number): string => `sitemap-${town}`;
/** A neighbour's yard held still: its site's map, by where its land's corner lies (`yards.ts`). */
export const stillMapName = (x: number, y: number): string => `sitemap-still-${x}-${y}`;

/** Which maps say first where they meet: your own site's, then a neighbour's yard held still (its plots as it has cleared them), then its town's. */
const rankOf = (name: string): number => (name === OWN ? 0 : name.startsWith("sitemap-still-") ? 1 : 2);

/** Each site code's ground far out: a cleared plot is open ground, a wild one the forest's floor, a redwood a wood, the stream and its fords water. */
const GROUND: readonly number[] = [-1, SEED.grass, SEED.trees, SEED.trees, SEED.water, SEED.shallows];
/** A site code's ground far out; -1 for the country's. */
export const siteGround = (code: number): number => GROUND[code] ?? -1;

/**
 * What stands on a tile of a wild plot, as the near view lays it over the plots a yard does not own
 * (`art/index.ts`, `undergrowth`): a bush a tile across on most tiles, thicker and thinner in patches a
 * few tiles across, the wood's floor between. Near, a bush is wider than its tile and overlaps the next
 * (six in ten tiles have one, and the floor shows on about a third); far, a bush is its tile, so seven
 * in ten have one.
 */
function wildStand(x: number, y: number): number {
  const thick = vnoise(x / 2.6, y / 2.6, 130);
  return hash(x, y, 120) > 0.72 + (thick - 0.5) * 0.7 ? STAND.none : STAND.growth;
}

/** What a tile of a site is far out (`SITE`), and whether any site lies in a box: the towns' maps on the page (`FarSites`), or one block's codes in a land worker (`BoxSites`). */
export interface SiteCodesAt {
  codeAt(x: number, y: number): number;
  meets(x0: number, y0: number, x1: number, y1: number): boolean;
}

/** The codes of a box of tiles, a tile every `step` from its corner, as `FarSites.codesIn` gives them: what a land worker is sent with a block. */
export class BoxSites implements SiteCodesAt {
  readonly #box: {
    readonly x0: number;
    readonly y0: number;
    readonly step: number;
    readonly w: number;
    readonly h: number;
  };
  readonly #codes: Uint8Array;

  constructor(x0: number, y0: number, step: number, w: number, h: number, codes: Uint8Array) {
    this.#box = { x0, y0, step, w, h };
    this.#codes = codes;
  }

  codeAt(x: number, y: number): number {
    const { x0, y0, step, w, h } = this.#box;
    const [i, j] = [Math.floor((x - x0) / step), Math.floor((y - y0) / step)];
    return i < 0 || j < 0 || i >= w || j >= h ? SITE.country : (this.#codes[j * w + i] ?? SITE.country);
  }

  meets(): boolean {
    return true;
  }
}

/** Tiles along a side of a cell of the grid sites are found by. */
const CELL = 128;
const cellKey = (i: number, j: number): number => j * 1024 + i;

export class FarSites implements SiteCodesAt {
  /** The maps, by name. */
  readonly #maps = new Map<string, readonly SiteCodes[]>();
  /** Each cell's sites, your own first. */
  #cells = new Map<number, SiteCodes[]>();

  /** A map came (`OWN` for your own site, else a town's): its sites are drawn from it from now. Gives the box it changed, to draw again; none where it does not read or says what it said. */
  set(name: string, bytes: Uint8Array): Bounds | null {
    const sites = readTownSiteMap(bytes);
    if (sites === null) return null;
    const had = this.#maps.get(name) ?? [];
    if (same(had, sites)) return null;
    this.#maps.set(name, sites);
    this.#index();
    return boxOf([...had, ...sites]);
  }

  /** A map let go (a neighbour's still gone): its sites drawn from their towns' maps from now. Gives the box it covered, to draw again; none where it was not kept. */
  drop(name: string): Bounds | null {
    const had = this.#maps.get(name);
    if (had === undefined) return null;
    this.#maps.delete(name);
    this.#index();
    return boxOf(had);
  }

  /** How many maps are kept: the towns', your own and the neighbours' held still. */
  get size(): number {
    return this.#maps.size;
  }

  /** Each cell's sites from the maps kept, the first to say in the order the maps rank. */
  #index(): void {
    this.#cells = new Map();
    const ranked = [...this.#maps].toSorted(([a], [b]) => rankOf(a) - rankOf(b)).map(([, m]) => m);
    for (const list of ranked)
      for (const site of list)
        for (let j = Math.floor(site.y / CELL); j <= Math.floor((site.y + site.h - 1) / CELL); j++)
          for (let i = Math.floor(site.x / CELL); i <= Math.floor((site.x + site.w - 1) / CELL); i++) {
            const at = this.#cells.get(cellKey(i, j));
            if (at === undefined) this.#cells.set(cellKey(i, j), [site]);
            else at.push(site);
          }
  }

  /** The codes of `w` by `h` tiles, a tile every `step` from (`x0`, `y0`), each the middle of its step; null where no site lies there. */
  codesIn(x0: number, y0: number, step: number, w: number, h: number): Uint8Array | null {
    if (!this.meets(x0, y0, x0 + w * step, y0 + h * step)) return null;
    const out = new Uint8Array(w * h);
    const mid = step >> 1;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) out[j * w + i] = this.codeAt(x0 + i * step + mid, y0 + j * step + mid);
    return out;
  }

  /** Whether any site that came lies in a box of tiles. */
  meets(x0: number, y0: number, x1: number, y1: number): boolean {
    for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++)
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
        if (this.#cells.has(cellKey(i, j))) return true;
    return false;
  }

  /** What a tile of a site is far out (`SITE`): the country's where no map that came says otherwise. */
  codeAt(x: number, y: number): number {
    const sites = this.#cells.get(cellKey(Math.floor(x / CELL), Math.floor(y / CELL)));
    if (sites === undefined) return SITE.country;
    for (const s of sites) {
      const [i, j] = [x - s.x, y - s.y];
      if (i < 0 || j < 0 || i >= s.w || j >= s.h) continue;
      const c = s.codes[j * s.w + i] ?? SITE.country;
      if (c !== SITE.country) return c;
    }
    return SITE.country;
  }
}

/** A neighbour's yard held still, as the far rungs are told it: its yard (and its land), the plots it owns, and its land's corner in the country's tiles. */
export interface StillSite {
  readonly yard: Still;
  readonly owned: readonly boolean[];
  readonly tiles: { readonly x: number; readonly y: number };
}

/**
 * The neighbours' yards held still, as maps of their sites (`FarSites`): each one's plots as it has
 * cleared them, made again only when they changed, and let go with the still (`gone`), so what is
 * kept is bounded by the stills held (`STILLS_HELD`), not by every neighbourhood passed.
 */
export class StillMaps {
  readonly #sites: FarSites;
  /** Each still's map's name, with the yard shown there last, and the land and plots its map was made from. */
  readonly #kept = new Map<string, { yard: Still; land: Land; key: string }>();

  constructor(sites: FarSites) {
    this.#sites = sites;
  }

  /** The stills shown this frame: a map made for each that is new or changed. Gives the boxes changed, to draw again. */
  told(stills: readonly StillSite[]): Bounds[] {
    const changed: Bounds[] = [];
    for (const s of stills) {
      const { x, y } = s.tiles;
      const name = stillMapName(x, y);
      const key = s.owned.map((o) => (o ? 1 : 0)).join("");
      const had = this.#kept.get(name);
      if (had?.land === s.yard.land && had.key === key) {
        had.yard = s.yard;
        continue;
      }
      this.#kept.set(name, { yard: s.yard, land: s.yard.land, key });
      const cleared = new Set(s.owned.flatMap((o, n) => (o ? [n] : [])));
      const { land } = s.yard;
      const box = this.#sites.set(name, townSiteMap([{ x, y, w: land.w, h: land.h, codes: siteCodes(land, cleared) }]));
      if (box !== null) changed.push(box);
    }
    return changed;
  }

  /** A still let go (its yard): its map goes with it, unless another yard is shown there since. Gives the boxes changed, to draw again. */
  gone(yard: Still): Bounds[] {
    const changed: Bounds[] = [];
    for (const [name, kept] of this.#kept) {
      if (kept.yard !== yard) continue;
      this.#kept.delete(name);
      const box = this.#sites.drop(name);
      if (box !== null) changed.push(box);
    }
    return changed;
  }

  /** How many stills' maps are kept. */
  get size(): number {
    return this.#kept.size;
  }
}

/** The box a list of sites covers; none for none. */
function boxOf(sites: readonly SiteCodes[]): Bounds | null {
  if (sites.length === 0) return null;
  return {
    x0: Math.min(...sites.map((s) => s.x)),
    y0: Math.min(...sites.map((s) => s.y)),
    x1: Math.max(...sites.map((s) => s.x + s.w)),
    y1: Math.max(...sites.map((s) => s.y + s.h)),
  };
}

/** Whether two maps say the same. */
const same = (a: readonly SiteCodes[], b: readonly SiteCodes[]): boolean =>
  a.length === b.length &&
  a.every((s, k) => {
    const t = b[k];
    return (
      t !== undefined &&
      s.x === t.x &&
      s.y === t.y &&
      s.w === t.w &&
      s.h === t.h &&
      s.codes.every((c, n) => c === t.codes[n])
    );
  });

/** The far rungs' land with every site's tiles its own land's (`FarSites`): the ground a site's code says, the country's elsewhere. */
export class SitedLand implements MapLand {
  readonly #land: MapLand;
  readonly #sites: SiteCodesAt;

  constructor(land: MapLand, sites: SiteCodesAt) {
    this.#land = land;
    this.#sites = sites;
  }

  waiting(x0: number, y0: number, x1: number, y1: number): boolean {
    return this.#land.waiting?.(x0, y0, x1, y1) === true;
  }

  keeps(x0: number, y0: number, x1: number, y1: number): boolean {
    return this.#land.keeps?.(x0, y0, x1, y1) === true;
  }

  at(x: number, y: number): number {
    const g = siteGround(this.#sites.codeAt(x, y));
    return g >= 0 ? g : this.#land.at(x, y);
  }

  chunk(cx: number, cy: number): Uint8Array {
    return this.#land.chunk(cx, cy);
  }

  more(cx: number, cy: number): Uint8Array {
    return this.#land.more(cx, cy);
  }
}

/** What stands, with every site's tiles its own land's: its redwoods, undergrowth on its wild plots, nothing on its cleared plots or its stream. */
export const sitedStands =
  (stands: Stands, sites: SiteCodesAt): Stands =>
  (x0, y0, w, h) => {
    const out = stands(x0, y0, w, h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const c = sites.codeAt(x0 + i, y0 + j);
        if (c === SITE.country) continue;
        out[j * w + i] = c === SITE.redwood ? STAND.trunk : c === SITE.wild ? wildStand(x0 + i, y0 + j) : STAND.none;
      }
    return out;
  };
