import { type Crossing, crossings, isCrossing } from "@sequoia-leaf/country/city/crossings.ts";
import { stopsFor, wearAtStops } from "@sequoia-leaf/country/city/stops.ts";
// The country by region on the page (`view/country.ts` draws it): the first region from the page's own files, each
// region grown since from Leaf by its tag (`/v1/game/world/regions`), the world joined from them all, and each region's
// pictures fetched and read only once one of its squares comes into view (`want`), off the page's thread
// (`country-files.worker.ts`). Past the made squares, the wild land from the world's seed, and the haze over everything
// far from a home (`country-wild.worker.ts`). A region's files never change, so the browser keeps them by their tag.
import { askText, isRecord } from "@sequoia-leaf/kit/net.ts";
import { Scope } from "@sequoia-leaf/kit/scope.ts";
import { type PageWorker, startWorker } from "@sequoia-leaf/kit/worker.ts";
import { HEIGHT_STEP } from "@sequoia-leaf/world";
import { buildCity, marketLanes, paveTown } from "@sequoia-leaf/world/city";
import {
  cellsOf,
  type Grown,
  joinCountry,
  readRegion,
  REGION,
  type Region,
  type RegionFile,
  regionOfSite,
  WORLD_SEED,
  type XY,
} from "@sequoia-leaf/world/regions";

import { grey } from "../grey.ts";
import { type Box, boxOfCells, cellKey, cellOf, cellsIn, extentOf, HAZE_CELL } from "./cells.ts";
import { blockColours, blockSites, FAR_BLOCK, litColours, WIDE_BLOCK } from "./colours.ts";

/**
 * A region's pictures as the page holds them: a byte a tile (ground; sites, 0 on none, else the site's place in its
 * region plus 1), a byte a height texel, and its colours drawn back (`colours.ts`): plain a `FAR_BLOCK`, lit a
 * `WIDE_BLOCK`.
 */
export interface Pictures {
  readonly city?: Int16Array;
  readonly bridges?: readonly Crossing[];
  readonly ground: Uint8Array;
  readonly height: Uint8Array;
  readonly sites: Uint8Array;
  readonly far: Uint8Array;
  readonly wide: Uint8Array;
  /** Its sites a `WIDE_BLOCK` (`blockSites`), as sites.png names them, for the map's marks past the window. */
  readonly blocks: Uint8Array;
}

/**
 * What of a square the page draws it from far out, past the window: its heights, its colours drawn back, lit, and a
 * made region's sites a block (null for wild land, which has none).
 */
export interface Far {
  readonly height: Uint8Array;
  readonly wide: Uint8Array;
  readonly blocks: Uint8Array | null;
}

/** A wild square's ground a tile and its window colours, while it lies in the window. */
export interface WildTiles {
  readonly ground: Uint8Array;
  readonly far: Uint8Array;
}

/** A site as its region's land is made from (`Country.siteIn`). */
export interface SiteIn {
  readonly place: number;
  readonly dx: number;
  readonly dy: number;
  readonly urls: readonly string[] | null;
}

interface Held {
  readonly towns: RegionFile["towns"];
  readonly region: Region;
  /** Its pictures' addresses: ground, heights, sites. */
  readonly urls: readonly [string, string, string];
  /** Its heights alone (for the wild land beside it), its far colours (kept for good once read), its whole pictures. */
  heights: Uint8Array | null;
  far: Far | null;
  pictures: Pictures | null;
  asked: { heights: boolean; far: boolean; all: boolean };
  /** When its whole pictures were last wanted (`Country.want`'s count): the longest unwanted are let go. */
  used: number;
}

interface WildHeld {
  far: Far | null;
  tiles: WildTiles | null;
  asked: { far: boolean; tiles: boolean };
  used: number;
}

/** Asks a worker (`said` given the ask's number); null where it could not answer. */
export type Ask = (said: (id: number) => unknown[], moved?: Transferable[]) => Promise<readonly unknown[] | null>;

/** A worker started when first asked, its answers matched to their asks by number. */
class Asking {
  readonly #name: string;
  #worker: PageWorker | null | undefined;
  #life: Scope | null = null;
  readonly #waiting = new Map<number, (said: readonly unknown[] | null) => void>();
  #next = 1;

  constructor(name: string) {
    this.#name = name;
  }

  /** Asks the worker (`said` given the ask's number); null where it could not answer. */
  ask(said: (id: number) => unknown[], moved: Transferable[] = []): Promise<readonly unknown[] | null> {
    if (this.#worker === undefined) {
      this.#life = new Scope();
      this.#worker = startWorker(
        this.#name,
        this.#life,
        (heard) => {
          if (!Array.isArray(heard) || typeof heard[1] !== "number") return;
          this.#waiting.get(heard[1])?.(heard.length > 2 ? heard : null);
          this.#waiting.delete(heard[1]);
        },
        () => this.#failed(),
      );
    }
    const w = this.#worker;
    if (w === null) return Promise.resolve(null);
    const id = this.#next++;
    return new Promise((done) => {
      this.#waiting.set(id, done);
      w.send(said(id), moved);
    });
  }

  #failed(): void {
    for (const done of this.#waiting.values()) done(null);
    this.#waiting.clear();
    this.#life?.close();
    [this.#worker, this.#life] = [undefined, null];
  }

  close(): void {
    this.#failed();
  }
}

const bytes = (v: unknown): Uint8Array | null => (v instanceof Uint8Array ? v : null);

/** Pictures from the country-files worker's answer; null for any other. */
export function picturesOf(said: readonly unknown[] | null): Pictures | null {
  if (said === null || said[0] !== "files") return null;
  const [ground, height, sites, far, wide, blocks] = said.slice(2).map(bytes);
  const city = said[8];
  const bridges = said[9];
  return ground && height && sites && far && wide && blocks
    ? {
        ground,
        height,
        sites,
        far,
        wide,
        blocks,
        ...(city instanceof Int16Array ? { city } : {}),
        ...(Array.isArray(bridges) && bridges.every(isCrossing) ? { bridges } : {}),
      }
    : null;
}

/** Tiles round a view whose squares are fetched ahead of it, so a drag finds the next region read. */
const AHEAD = 256;
/**
 * Regions past the first whose whole pictures are kept (8 MB each of ground and sites) once out of the window: the
 * window holds four squares, so these are the ones it was on last. Their far colours are kept for good (half a MB).
 */
const KEPT_WHOLE = 4;
/** A wild square under this much haze everywhere is not made: nothing of it would show. */
const ALL_HAZE = 254 / 255;

export class Country {
  readonly world: Grown;
  /** The box round the made squares, and what the page draws: it and the wild land round it. */
  readonly made: Box;
  readonly extent: Box;
  readonly #held: Held[];
  readonly #byCell = new Map<string, number>();
  readonly #wild = new Map<string, WildHeld>();
  readonly #tints: Uint8Array;
  #haze: { readonly cw: number; readonly ch: number; readonly bytes: Uint8Array } | null = null;
  #hazeAsked = false;
  readonly #files: Ask;
  readonly #wilds: Ask;
  readonly #close: () => void;
  /** Counts the views asked for (`want`), for what was wanted last. */
  #wants = 0;
  /** Counts what has come since the page opened the country: the view looks again when it moves on. */
  came = 0;

  private constructor(
    files: readonly RegionFile[],
    urls: readonly (readonly [string, string, string])[],
    tints: Uint8Array,
    asking: { readonly files: Ask; readonly wilds: Ask; readonly close: () => void },
  ) {
    this.world = joinCountry(files);
    this.#tints = tints;
    [this.#files, this.#wilds, this.#close] = [asking.files, asking.wilds, asking.close];
    this.#held = this.world.regions.map((region, k) => ({
      region,
      towns: files[k]?.towns ?? [],
      urls: urls[k] ?? ["", "", ""],
      heights: null,
      far: null,
      pictures: null,
      asked: { heights: k === 0, far: k === 0, all: k === 0 },
      used: 0,
    }));
    for (const [k, r] of this.world.regions.entries()) for (const c of cellsOf(r)) this.#byCell.set(cellKey(c), k);
    this.made = boxOfCells(this.world.regions.flatMap((r) => cellsOf(r)));
    this.extent = extentOf(this.made);
  }

  /**
   * The country, opened once the first region's pictures are read (`first`, from the page's own files): off the page's
   * thread where a worker can, else by `here`, while the regions grown since (`grown`) are read from Leaf. Throws where
   * the first region's cannot be read at all. Its workers are the page's (`country-files`, `country-wild`) unless given.
   */
  static async open(
    first: { readonly file: RegionFile; readonly urls: readonly [string, string, string] },
    grown: Promise<{ readonly files: readonly RegionFile[]; readonly urls: readonly [string, string, string][] }>,
    tints: Uint8Array,
    here: (urls: readonly [string, string, string]) => Promise<Pictures>,
    workers?: { readonly files: Ask; readonly wilds: Ask },
  ): Promise<Country> {
    const [files, wilds] = [new Asking("country-files"), new Asking("country-wild")];
    const asking = {
      files: workers?.files ?? ((said: (id: number) => unknown[], moved?: Transferable[]) => files.ask(said, moved)),
      wilds: workers?.wilds ?? ((said: (id: number) => unknown[], moved?: Transferable[]) => wilds.ask(said, moved)),
      close: () => [files, wilds].forEach((a) => a.close()),
    };
    const reading = asking.files((id) => ["files", id, ...first.urls, tints, stopsFor(first.file.towns)]);
    const g = await grown;
    const country = new Country([first.file, ...g.files], [first.urls, ...g.urls], tints, asking);
    const read = picturesOf(await reading) ?? (await here(first.urls));
    const held = country.#held[0];
    if (held !== undefined) country.#whole(held, read);
    return country;
  }

  /**
   * A site (by its place in the world's sites) as its region's land is made from (`site-land.worker.ts`): its place in
   * its region's sites, how far it moves to stand in that region's own tiles, and a grown region's pictures (null for
   * the first's, the page's own).
   */
  siteIn(at: number): SiteIn | null {
    const r = regionOfSite(this.world, at);
    const h = r === undefined ? undefined : this.#held[r.region];
    if (r === undefined || h === undefined) return null;
    return { place: at - r.from.sites, dx: -r.at[0], dy: -r.at[1], urls: r.region === 0 ? null : h.urls };
  }

  /** The region made on a square, if one is. */
  regionOn(c: XY): Region | undefined {
    return this.#heldOn(c)?.region;
  }

  /** A made square's region and its whole pictures, while the page holds them. */
  picturesOn(c: XY): { readonly region: Region; readonly pictures: Pictures } | null {
    const h = this.#heldOn(c);
    return h?.pictures ? { region: h.region, pictures: h.pictures } : null;
  }

  /** A square's colours past the window, once come: a made region's (where it lies, its size) or a wild square's. */
  farOn(c: XY): { readonly at: XY; readonly size: number; readonly far: Far; readonly sitesFrom: number } | null {
    const h = this.#heldOn(c);
    if (h !== undefined)
      return h.far ? { at: h.region.at, size: h.region.size, far: h.far, sitesFrom: h.region.from.sites } : null;
    const w = this.#wild.get(cellKey(c))?.far;
    return w ? { at: [c[0] * REGION, c[1] * REGION], size: REGION, far: w, sitesFrom: 0 } : null;
  }

  /** A wild square's heights and ground a tile, while it lies in the window. */
  wildOn(c: XY): (WildTiles & { readonly height: Uint8Array }) | null {
    const w = this.#wild.get(cellKey(c));
    return w?.tiles && w.far ? { ...w.tiles, height: w.far.height } : null;
  }

  /** The haze, a byte a `HAZE_CELL` over the extent; null till it comes. */
  get haze(): { readonly cw: number; readonly ch: number; readonly bytes: Uint8Array } | null {
    return this.#haze;
  }

  /**
   * Asks for what a view needs (`view`, with `AHEAD` tiles round it): each made region's colours past the window, and
   * where `whole` says (the window's squares, close in) its whole pictures; the wild land past them likewise; the haze.
   */
  want(view: Box, whole: (c: XY) => boolean): void {
    this.#wants++;
    const ahead = { x: view.x - AHEAD, y: view.y - AHEAD, w: view.w + 2 * AHEAD, h: view.h + 2 * AHEAD };
    for (const c of cellsIn(ahead, this.extent)) {
      const h = this.#heldOn(c);
      if (h !== undefined) this.#region(h, whole(c));
      else this.#wildSquare(c, whole(c));
    }
    if (!this.#hazeAsked) this.#askHaze();
  }

  /** The ground byte at a tile, where the page holds it. */
  groundAt(tx: number, ty: number): number | undefined {
    const c = cellOf(tx, ty);
    const h = this.#heldOn(c);
    if (h === undefined) {
      const g = this.#wild.get(cellKey(c))?.tiles?.ground;
      return g ? g[(ty - c[1] * REGION) * REGION + tx - c[0] * REGION] : undefined;
    }
    const p = h.pictures;
    const { at, size } = h.region;
    return p ? p.ground[(ty - at[1]) * size + tx - at[0]] : undefined;
  }

  /** The site at a tile by its outline, as its place in the world's sites plus 1 (0 on none); undefined till read. */
  siteAt(tx: number, ty: number): number | undefined {
    const h = this.#heldOn(cellOf(tx, ty));
    if (h === undefined) return 0;
    const p = h.pictures;
    const { at, size, from } = h.region;
    const n = p?.sites[(ty - at[1]) * size + tx - at[0]];
    return n === undefined ? undefined : n === 0 ? 0 : n + from.sites;
  }

  /** The most haze anywhere in a box (none till the haze comes), and the least (all of it till then). */
  hazeIn(box: Box): number {
    return this.#hazeOver(box, Math.max, 0) / 255;
  }

  #hazeLeast(box: Box): number {
    return this.#haze === null ? 1 : this.#hazeOver(box, Math.min, 255) / 255;
  }

  #hazeOver(box: Box, pick: (a: number, b: number) => number, from: number): number {
    const z = this.#haze;
    if (z === null) return from;
    const [x, y] = [box.x - this.extent.x, box.y - this.extent.y];
    const [i0, j0] = [Math.floor(x / HAZE_CELL) - 1, Math.floor(y / HAZE_CELL) - 1];
    const [i1, j1] = [Math.floor((x + box.w) / HAZE_CELL) + 1, Math.floor((y + box.h) / HAZE_CELL) + 1];
    let got = from;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const inside = i >= 0 && j >= 0 && i < z.cw && j < z.ch;
        got = pick(got, inside ? (z.bytes[j * z.cw + i] ?? 255) : 255);
      }
    return got;
  }

  close(): void {
    this.#close();
  }

  #heldOn(c: XY): Held | undefined {
    const k = this.#byCell.get(cellKey(c));
    return k === undefined ? undefined : this.#held[k];
  }

  /** A region's far colours asked for, or where `whole`, its whole pictures. */
  #region(h: Held, whole: boolean): void {
    if (whole) h.used = this.#wants;
    if (whole && !h.asked.all) {
      h.asked = { heights: true, far: true, all: true };
      void this.#readWhole(h);
    } else if (!h.asked.far) {
      h.asked = { ...h.asked, heights: true, far: true };
      void this.#readFar(h);
    }
  }

  async #readWhole(h: Held): Promise<void> {
    const read = picturesOf(await this.#files((id) => ["files", id, ...h.urls, this.#tints]));
    // Not read (a phone dropped it): asked again, its far colours and heights too, as anything not had.
    if (read === null) this.#notRead(h);
    else this.#whole(h, read);
    this.came++;
  }

  /** What a region has not got, asked for again when next wanted. */
  #notRead(h: Held): void {
    h.asked = { heights: h.heights !== null, far: h.far !== null, all: h.pictures !== null };
  }

  /** A region's whole pictures kept; past `KEPT_WHOLE` regions besides the first, the longest unwanted let go. */
  #whole(h: Held, read: Pictures): void {
    const { at, size } = h.region;
    if (!h.region.region)
      for (const street of this.world.highStreets ?? [])
        if (!street.town.district) marketLanes(street, read.ground, read.sites, size);
    for (const town of h.towns)
      paveTown(town, (x, y, code) => {
        const i = (y - at[1]) * size + x - at[0];
        if (code !== 5 || ((read.ground[i] ?? 0) & 15) !== 5) read.ground[i] = code === 5 ? 53 : code;
      });
    [h.pictures, h.far, h.heights] = [read, { height: read.height, wide: read.wide, blocks: read.blocks }, read.height];
    const whole = this.#held
      .filter((o) => o.pictures !== null && o.region.region > 0)
      .toSorted((a, b) => b.used - a.used);
    for (const o of whole.slice(KEPT_WHOLE)) [o.pictures, o.asked.all] = [null, false];
  }

  async #readFar(h: Held): Promise<void> {
    const said = await this.#files((id) => ["far", id, ...h.urls, this.#tints]);
    const [height, wide, blocks] = (said ?? []).slice(2).map(bytes);
    if (height && wide && blocks) [h.far, h.heights] = [{ height, wide, blocks }, height];
    else this.#notRead(h);
    this.came++;
  }

  #heights(h: Held): void {
    if (h.asked.heights) return;
    h.asked.heights = true;
    void this.#readHeights(h);
  }

  async #readHeights(h: Held): Promise<void> {
    const said = await this.#files((id) => ["heights", id, h.urls[1]]);
    h.heights ??= said === null ? null : bytes(said[2]);
    if (h.heights === null) h.asked.heights = false;
    this.came++;
  }

  /**
   * A wild square asked for once the haze has come, and once the heights of every made square beside it have: its far
   * colours, and where `tiles`, its ground a tile too. Not at all where the haze hides the whole of it.
   */
  #wildSquare(c: XY, tiles: boolean): void {
    const key = cellKey(c);
    const w = this.#wild.get(key) ?? { far: null, tiles: null, asked: { far: false, tiles: false }, used: 0 };
    if (tiles) w.used = this.#wants;
    if (w.asked.tiles || (w.asked.far && !tiles)) return;
    if (this.#haze === null) return;
    if (this.#hazeLeast({ x: c[0] * REGION, y: c[1] * REGION, w: REGION, h: REGION }) >= ALL_HAZE) return;
    const beside = [-1, 0, 1].flatMap((dy) =>
      [-1, 0, 1].flatMap((dx) => {
        const h = this.#heldOn([c[0] + dx, c[1] + dy]);
        return h === undefined ? [] : [h];
      }),
    );
    for (const h of beside) this.#heights(h);
    if (beside.some((h) => h.heights === null)) return;
    w.asked = { far: true, tiles };
    this.#wild.set(key, w);
    const near = new Set(beside);
    const made = this.#held.map((h) => ({
      cell: h.region.cell,
      size: h.region.size,
      at: h.region.at,
      height: near.has(h) ? h.heights : null,
    }));
    void this.#makeWild(w, ["wild", WORLD_SEED, c, made, tiles, this.#tints]);
  }

  async #makeWild(w: WildHeld, [kind, ...rest]: readonly unknown[]): Promise<void> {
    const said = await this.#wilds((id) => [kind, id, ...rest]);
    const [height, wide, ground, far] = (said ?? []).slice(2).map(bytes);
    // Not made (the worker could not): asked again when next in view.
    if (height && wide) w.far = { height, wide, blocks: null };
    else w.asked = { far: false, tiles: false };
    if (ground && far) {
      w.tiles = { ground, far };
      const tiled = [...this.#wild.values()].filter((o) => o.tiles !== null).toSorted((a, b) => b.used - a.used);
      for (const o of tiled.slice(KEPT_WHOLE)) [o.tiles, o.asked.tiles] = [null, false];
    } else w.asked.tiles = false;
    this.came++;
  }

  #askHaze(): void {
    this.#hazeAsked = true;
    void this.#makeHaze();
  }

  async #makeHaze(): Promise<void> {
    const places = new Float64Array([
      ...this.world.sites.flatMap((s) => [s.yard.x, s.yard.y, s.yard.w, s.yard.h]),
      ...this.world.towns.flatMap((t) => [t.square.x, t.square.y, t.square.w, t.square.h]),
    ]);
    const { x, y, w, h } = this.extent;
    const said = await this.#wilds((id) => ["haze", id, WORLD_SEED, [x, y, w, h], places], [places.buffer]);
    const [cw, ch, z] = (said ?? []).slice(2);
    if (typeof cw === "number" && typeof ch === "number" && z instanceof Uint8Array) this.#haze = { cw, ch, bytes: z };
    else this.#hazeAsked = false;
    this.came++;
  }
}

/** A region's address at Leaf, by its tag, so a region grown again under the same number is fetched again. */
const regionPath = (region: number, file: string, tag: string): string =>
  `/v1/game/world/regions/${region}/${file}?tag=${encodeURIComponent(tag)}`;

/**
 * The regions grown since the first, as Leaf lists them, each's file read: none while the world has none, or where Leaf
 * cannot say (the world shut). Those after one that could not be read are left out, so the world read is whole.
 */
export async function grownRegions(): Promise<{ files: RegionFile[]; urls: [string, string, string][] }> {
  const listed = await askText("/v1/game/world/regions");
  const regions: { region: number; tag: string }[] = [];
  try {
    const body: unknown = listed === null ? null : JSON.parse(listed);
    if (isRecord(body) && Array.isArray(body.regions))
      for (const r of body.regions)
        if (isRecord(r) && typeof r.region === "number" && r.region > 0 && typeof r.etag === "string")
          regions.push({ region: r.region, tag: r.etag });
  } catch {
    return { files: [], urls: [] };
  }
  regions.sort((a, b) => a.region - b.region);
  const texts = await Promise.all(regions.map((r) => askText(regionPath(r.region, "world.json", r.tag))));
  const files: RegionFile[] = [];
  const urls: [string, string, string][] = [];
  for (const [k, text] of texts.entries()) {
    const r = regions[k];
    if (text === null || r === undefined || r.region !== k + 1) break;
    try {
      files.push(readRegion(text));
    } catch {
      break;
    }
    const at = (f: string): string => new URL(regionPath(r.region, f, r.tag), document.baseURI).href;
    urls.push([at("ground.png"), at("height.png"), at("sites.png")]);
  }
  return { files, urls };
}

/** A region's pictures read on the page's own thread, where no worker can (some 100 ms each on a phone). */
export async function readPictures(urls: readonly string[], tints: Uint8Array, stops?: Int16Array): Promise<Pictures> {
  const [ground, height, sites] = await Promise.all(urls.map((u) => grey(u)));
  if (!ground || !height || !sites) throw new Error("a region's pictures could not be read");
  const bridges = crossings(ground, sites);
  const city = buildCity(ground, sites);
  if (stops) wearAtStops(ground, sites, stops);
  const side = Math.round(Math.sqrt(ground.length));
  const n = side / WIDE_BLOCK;
  const wide = litColours(blockColours(ground, side, tints, WIDE_BLOCK), n, height, side / HEIGHT_STEP, WIDE_BLOCK);
  const blocks = blockSites(sites, side, WIDE_BLOCK);
  return { city, bridges, ground, height, sites, far: blockColours(ground, side, tints, FAR_BLOCK), wide, blocks };
}
