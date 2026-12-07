/**
 * The far rungs' pictures of the land, made as views ask for them, the blocks nearest the middle of the
 * view first, each at its rung's own pixels (`s`, screen pixels a tile): from a pixel a tile in, the
 * land's own tiles as cells (`blockpaint.ts`, a chunk of the land a block); further out, the country
 * sketched a texel a pixel (`sketch.ts`, `1 / s` tiles a texel). Made by the page's land workers where
 * it has them (`pool.ts`), as many at once as they take and off the page's thread; else on the page a
 * step a frame (a chunk of the land, or a row of a sketch, about 2 ms).
 */
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { type Land, LAND_CHUNK, type PlanBase, REGION } from "@sequoia-leaf/land";

import {
  type BlockLand,
  blockPixels,
  blockTiles,
  type MapLand,
  type Stands,
  TILE_BLOCK,
  type Ways,
} from "./blockpaint.ts";
import { CROSS_REACH } from "./crossings.ts";
import { onSquare } from "./lines.ts";
import { texelColours } from "./looks.ts";
import type { FarSites } from "./sites.ts";
import { SKETCH_BLOCK, Sketching } from "./sketch.ts";
import type { TownMap } from "./townmap.ts";
import type { Bounds } from "./zoom.ts";

/** Pixels of blocks kept made, of every size: at four bytes a pixel, about 64 MB. */
const KEPT_PIXELS = 16_000_000;
/** The furthest out the page sketches the country, in pixels a tile: further out, the far maps Leaf keeps. */
export const SKETCHED_TO = 1 / 8;

/**
 * What a view's frame needs of the land's pictures, at every scale it is made at, said once: each scale
 * (`s`) with its box of tiles, made in this order, those meeting `view` first. `LandTiles.work` makes it
 * and never throws any of it out to keep its budget, so one scale's making cannot throw out another's
 * and be made again for ever; every caller gives it, whole.
 */
export class Needed {
  readonly view: Bounds;
  readonly wants: readonly { readonly s: number; readonly box: Bounds }[];
  /** What a frame draws and is kept, not made: never thrown out while it is wanted (`#forget`). */
  readonly keeps: readonly { readonly s: number; readonly box: Bounds }[];

  constructor(
    view: Bounds,
    wants: readonly { readonly s: number; readonly box: Bounds }[],
    keeps: readonly { readonly s: number; readonly box: Bounds }[] = [],
  ) {
    this.view = view;
    this.wants = wants;
    this.keeps = keeps;
  }
}

/** What makes blocks off the page's thread (`pool.ts`): whether it takes another now, and each kind's job. */
export interface Makers {
  readonly free: boolean;
  cells(x0: number, y0: number, k: number): Promise<CanvasImageSource | null>;
  sketch(x0: number, y0: number, g: number): Promise<CanvasImageSource | null>;
}

/** A block made on the page: a step at a time (true once all are taken), then its pixels. */
interface OnPage {
  step(): boolean;
  pixels(): Uint32Array<ArrayBuffer>;
}

/** A kind of block: tiles along its side, its pixels along a side, and how it is made on the page or off it (none: on the page always). */
interface Kind {
  /** Whether it is drawn from the land's own tiles (`blockpaint.ts`). */
  readonly cells: boolean;
  readonly tiles: number;
  readonly px: number;
  onPage(x0: number, y0: number): OnPage;
  readonly ask: ((m: Makers, x0: number, y0: number) => Promise<CanvasImageSource | null>) | null;
}

/** A block of the country's far map at `g` tiles a pixel, a texel a pixel or less: each pixel the texel under its middle, lit. */
function farOnPage(far: TownMap, x0: number, y0: number, g: number): OnPage {
  return {
    step: () => true,
    pixels: () => {
      const colours = texelColours();
      const { side, tiles } = far.shape;
      const out = new Uint32Array(SKETCH_BLOCK * SKETCH_BLOCK);
      const at = (v: number, i: number): number => Math.min(side - 1, Math.floor((v + (i + 0.5) * g) / tiles));
      for (let j = 0; j < SKETCH_BLOCK; j++)
        for (let i = 0; i < SKETCH_BLOCK; i++)
          out[j * SKETCH_BLOCK + i] = colours[far.texels[at(y0, j) * side + at(x0, i)] ?? 0] ?? 0;
      return out;
    },
  };
}

/** A block of a kind with its corner tile (`x0`, `y0`), the tiles along its side and its pixels: its picture once made. */
class Block {
  readonly x0: number;
  readonly y0: number;
  readonly tiles: number;
  readonly px: number;
  canvas: CanvasImageSource | null = null;
  asked = false;
  making: OnPage | null = null;

  constructor(x0: number, y0: number, kind: Kind) {
    [this.x0, this.y0, this.tiles, this.px] = [x0, y0, kind.tiles, kind.px];
  }
}

/** The chunks of the land a block of tiles reads, its own and those round it its rim reads, made one a step; then its pixels. */
function cellsOnPage(b: BlockLand, x0: number, y0: number, k: number): OnPage {
  const [bi, bj, n] = [x0 / TILE_BLOCK, y0 / TILE_BLOCK, blockTiles(k) / TILE_BLOCK];
  const chunks: [number, number][] = [];
  for (let j = bj - 1; j <= bj + n; j++) for (let i = bi - 1; i <= bi + n; i++) chunks.push([i, j]);
  const max = REGION / LAND_CHUNK;
  return {
    step: () => {
      const [ci = -1, cj = -1] = chunks.pop() ?? [];
      if (ci >= 0 && cj >= 0 && ci < max && cj < max) b.land.chunk(ci, cj);
      return chunks.length === 0;
    },
    pixels: () => blockPixels(b, x0, y0, k),
  };
}

/** Pixels row by row as a canvas the page draws. */
function canvasOf(pixels: Uint32Array<ArrayBuffer>, px: number): HTMLCanvasElement {
  const { c, g } = makeCanvas(px, px);
  const img = g.createImageData(px, px);
  new Uint32Array(img.data.buffer).set(pixels);
  g.putImageData(img, 0, 0);
  return c;
}

/** Lets go of a picture the page no longer wants: a worker's picture holds memory until closed. */
const close = (c: CanvasImageSource): void => {
  if (typeof ImageBitmap === "function" && c instanceof ImageBitmap) c.close();
};

/** The land's pictures at every far rung, made as views ask for them. */
export class LandTiles {
  readonly #land: BlockLand;
  readonly #country: { readonly land: Land; readonly base: PlanBase; readonly sites?: FarSites } | null;
  readonly #makers: () => Makers | null;
  readonly #blocks = new Map<string, Block>();
  #pixels = 0;
  /** The pixels kept when the budget was last kept: not kept again until more is made. */
  #trimmed = -1;
  /** Whether a block came from the workers since the last `work`. */
  #came = false;
  /** The country's far map at the town's grain (`map-country`), once it came: the furthest rungs' own pictures. */
  #far: TownMap | null = null;

  /**
   * On a region's land, with its towns' squares (setts there, in tiles), what stands and the ways; with
   * the whole land and its plan's base (`country`), it sketches the country too; with `makers`, its
   * blocks are made off the page.
   */
  constructor(
    land: MapLand,
    squares: readonly Bounds[],
    stands: Stands = (_x, _y, w, h) => new Uint8Array(w * h),
    ways: Ways = () => [],
    country: { readonly land: Land; readonly base: PlanBase; readonly sites?: FarSites } | null = null,
    makers: () => Makers | null = () => null,
  ) {
    this.#land = { land, square: onSquare(squares), stands, ways };
    this.#country = country;
    this.#makers = makers;
  }

  /** Whether a scale has pictures of its own here: the land's cells from a pixel a tile in; a sketch out to `SKETCHED_TO`, with the whole country; further out, the country's far map once it came. */
  has(s: number): boolean {
    return this.#kind(s) !== null;
  }

  /** The country's far map came: the furthest rungs are drawn from it. */
  set far(map: TownMap) {
    this.#far = map;
  }

  /** The kind of block a scale is drawn with; none where it has no pictures of its own. */
  #kind(s: number): Kind | null {
    const country = this.#country;
    if (s >= 1 && Number.isInteger(s))
      return {
        cells: true,
        tiles: blockTiles(s),
        px: blockTiles(s) * s,
        onPage: (x0, y0) => cellsOnPage(this.#land, x0, y0, s),
        ask: (m, x0, y0) => m.cells(x0, y0, s),
      };
    const g = 1 / s;
    const far = this.#far;
    if (!Number.isInteger(g)) return null;
    if (s < SKETCHED_TO)
      return far === null
        ? null
        : {
            cells: false,
            tiles: SKETCH_BLOCK * g,
            px: SKETCH_BLOCK,
            onPage: (x0, y0) => farOnPage(far, x0, y0, g),
            ask: null,
          };
    if (country === null) return null;
    return {
      cells: false,
      tiles: SKETCH_BLOCK * g,
      px: SKETCH_BLOCK,
      onPage: (x0, y0) => new Sketching(country.land, country.base, x0, y0, g, country.sites ?? null),
      ask: (m, x0, y0) => m.sketch(x0, y0, g),
    };
  }

  /** The blocks drawn whole at `s` pixels a tile that touch a box of tiles, each with its pixels along a side. */
  blocks(
    s: number,
    box: Bounds,
  ): { readonly canvas: CanvasImageSource; readonly x0: number; readonly y0: number; readonly px: number }[] {
    return this.#wanted(s, box).flatMap(({ key }) => {
      const b = this.#blocks.get(key);
      return b === undefined || b.canvas === null ? [] : [{ canvas: b.canvas, x0: b.x0, y0: b.y0, px: b.px }];
    });
  }

  /** Whether a box of tiles is answered from land Leaf keeps (`kept.ts`): its blocks a pixel a tile cost no working out. */
  keeps(box: Bounds): boolean {
    return this.#land.land.keeps?.(box.x0, box.y0, box.x1, box.y1) === true;
  }

  /** Whether any block a box wants at `s` pixels a tile is still to be drawn. */
  making(s: number, box: Bounds): boolean {
    return this.#wanted(s, box).some(({ key }) => (this.#blocks.get(key)?.canvas ?? null) === null);
  }

  /** How many blocks a box wants at `s` pixels a tile are drawn. */
  got(s: number, box: Bounds): number {
    return this.#wanted(s, box).filter(({ key }) => (this.#blocks.get(key)?.canvas ?? null) !== null).length;
  }

  /** The blocks a box wants, those meeting `first` (the view, within a sheet a margin larger) first, each nearest its middle first. */
  #wanted(s: number, box: Bounds, first: Bounds = box): { key: string; x0: number; y0: number }[] {
    const tiles = this.#kind(s)?.tiles;
    if (tiles === undefined) return [];
    const [mx, my] = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
    const out: { key: string; x0: number; y0: number; far: number }[] = [];
    const later = (x0: number, y0: number): number =>
      x0 + tiles <= first.x0 || x0 >= first.x1 || y0 + tiles <= first.y0 || y0 >= first.y1 ? REGION * 2 : 0;
    const last = Math.ceil(REGION / tiles) - 1;
    for (let j = Math.max(0, Math.floor(box.y0 / tiles)); j <= Math.min(last, Math.floor(box.y1 / tiles)); j++)
      for (let i = Math.max(0, Math.floor(box.x0 / tiles)); i <= Math.min(last, Math.floor(box.x1 / tiles)); i++) {
        const [x0, y0] = [i * tiles, j * tiles];
        out.push({
          key: `${s}:${i},${j}`,
          x0,
          y0,
          far: later(x0, y0) + Math.hypot(x0 + tiles / 2 - mx, y0 + tiles / 2 - my),
        });
      }
    return out.toSorted((a, b) => a.far - b.far);
  }

  /** The block of a key, made the first time it is asked for. */
  #block(key: string, x0: number, y0: number, kind: Kind): Block {
    const had = this.#blocks.get(key);
    if (had !== undefined) return had;
    const b = new Block(x0, y0, kind);
    this.#blocks.set(key, b);
    this.#pixels += b.px * b.px;
    return b;
  }

  /** Draws what a frame needs (`Needed`), scale by scale, for no more than `ms` milliseconds on the page; then keeps the budget, never throwing out what it needs. Says whether a block was finished since last asked. */
  work(needed: Needed, ms: number, now: () => number): boolean {
    const until = now() + ms;
    let finished = false;
    for (const { s, box } of needed.wants) finished = this.#make(s, box, needed.view, until, now) || finished;
    this.#forget(needed);
    finished = this.#came || finished;
    this.#came = false;
    return finished;
  }

  /** Makes what a box wants at `s` pixels a tile (what meets `first` first) until `until`; says whether a block was finished. */
  #make(s: number, box: Bounds, first: Bounds, until: number, now: () => number): boolean {
    const kind = this.#kind(s);
    if (kind === null || now() >= until) return false;
    // Off the page where there are workers and the kind is made there; else on it, in the time given.
    const off = kind.ask !== null ? this.#makers() : null;
    let finished = false;
    for (const { key, x0, y0 } of this.#wanted(s, box, first)) {
      const known = this.#blocks.get(key);
      if ((known?.canvas ?? null) !== null || known?.asked === true || this.#waits(kind, x0, y0)) continue;
      if (off !== null && !off.free) break;
      finished = this.#take(kind, off, key, this.#block(key, x0, y0, kind), until, now) || finished;
      if (now() >= until) break;
    }
    return finished;
  }

  /** Whether a block of the land's tiles (with its rim and its crossings' reach) waits for land still coming (`kept.ts`): made once it comes. */
  #waits(kind: Kind, x0: number, y0: number): boolean {
    const r = CROSS_REACH + 1;
    return kind.cells && this.#land.land.waiting?.(x0 - r, y0 - r, x0 + kind.tiles + r, y0 + kind.tiles + r) === true;
  }

  /** A block taken in hand: given to the workers, or made on the page until `until`; says whether it was made now. */
  #take(kind: Kind, off: Makers | null, key: string, b: Block, until: number, now: () => number): boolean {
    if (off === null || kind.ask === null) return this.#onPage(kind, b, until, now);
    this.#ask(off, kind.ask, key, b);
    return false;
  }

  /** A block given to the workers: kept when it comes, if it is still wanted; asked for again if it does not. */
  #ask(
    m: Makers,
    ask: (m: Makers, x0: number, y0: number) => Promise<CanvasImageSource | null>,
    key: string,
    b: Block,
  ): void {
    b.asked = true;
    void ask(m, b.x0, b.y0).then(
      (canvas) => {
        if (this.#blocks.get(key) !== b) {
          if (canvas !== null) close(canvas);
          return null;
        }
        b.canvas = canvas;
        b.asked = false;
        this.#came ||= canvas !== null;
        return canvas;
      },
      () => (b.asked = false),
    );
  }

  /** Steps a block on the page until it is made or the time is up; says whether it was made. */
  #onPage(kind: Kind, b: Block, until: number, now: () => number): boolean {
    b.making ??= kind.onPage(b.x0, b.y0);
    while (now() < until) {
      if (!b.making.step()) continue;
      b.canvas = canvasOf(b.making.pixels(), b.px);
      b.making = null;
      return true;
    }
    return false;
  }

  /**
   * The land changed in a box of tiles (a town's lanes came): the blocks it touches, and those whose rim
   * reads it, are made again. Gives the box and those blocks together: all a picture drawn from them
   * shows anew (`ahead.ts`'s tiles).
   */
  changed(box: Bounds): Bounds {
    const all = { ...box };
    for (const [key, b] of this.#blocks) {
      if (
        box.x1 < b.x0 - b.tiles / 32 - 1 ||
        box.x0 > b.x0 + b.tiles ||
        box.y1 < b.y0 - b.tiles / 32 - 1 ||
        box.y0 > b.y0 + b.tiles
      )
        continue;
      this.#drop(key, b);
      [all.x0, all.y0] = [Math.min(all.x0, b.x0), Math.min(all.y0, b.y0)];
      [all.x1, all.y1] = [Math.max(all.x1, b.x0 + b.tiles), Math.max(all.y1, b.y0 + b.tiles)];
    }
    return all;
  }

  #drop(key: string, b: Block): void {
    this.#blocks.delete(key);
    this.#pixels -= b.px * b.px;
    if (b.canvas !== null) close(b.canvas);
  }

  /**
   * Once too many pixels are kept, the blocks furthest from the view go: never one the frame needs at
   * any scale (`Needed`), even where that alone is over the budget. Done again only once more was made.
   */
  #forget(needed: Needed): void {
    if (this.#pixels <= KEPT_PIXELS || this.#pixels === this.#trimmed) return;
    const keep = new Set(
      [...needed.wants, ...needed.keeps].flatMap(({ s, box }) => this.#wanted(s, box).map((w) => w.key)),
    );
    const { view } = needed;
    const [mx, my] = [(view.x0 + view.x1) / 2, (view.y0 + view.y1) / 2];
    const far = (b: Block): number => Math.hypot(b.x0 - mx, b.y0 - my);
    for (const [key, b] of [...this.#blocks].toSorted((a, z) => far(z[1]) - far(a[1]))) {
      if (this.#pixels <= KEPT_PIXELS * 0.8) break;
      if (!keep.has(key)) this.#drop(key, b);
    }
    this.#trimmed = this.#pixels;
  }
}
