/**
 * The tiles a box of the country's ground is painted from: read from the land once for the box, and
 * everything a pixel would else work out again and again worked out once for each tile (`Patch`), so
 * that a pixel is a few lookups. The patch holds the box's tiles and `BORDER` more each way, which is
 * as far as any pixel of the box reads: the wandering edge (4 pixels), the water's ring (8), the sand's
 * look up the beach (10), the shade under a rock face (7) and the light's slope (two tiles). What reads
 * further is worked out here for the patch's own tiles, reading the land as far as it needs: how far
 * up and down a rock face runs (four tiles), which way a bridge runs (five tiles either way), and where
 * a site's boundary stones stand (a tile).
 */

import { type Land, LAND_CHUNK, type Plan, type Town } from "@sequoia-leaf/land";

import { depthOf, G, M } from "./looks.ts";

/** Tiles past a box each way that the patch holds. */
export const BORDER = 4;
/** A rock face's span is looked for so many pixels up and down at most, as the face is drawn (`face`). */
export const FACE_REACH = 48;
/** How far a bridge's tiles are counted either way to say which way it runs: a bridge is at most four tiles wide. */
const BRIDGE_REACH = 5;
/** A height step (`MORE.height`) is this many of the land's height units: a bank is drawn where the ground crosses one. */
export const LEVEL = 64;
/** A site's marks on a tile: the gate of a home parcel, and a boundary stone. */
export const SITE = { gate: 1, stone: 2 } as const;
/** Boundary stones stand on every so many diagonals of a site's line. */
const STONE_EVERY = 12;

const CHUNK_MASK = LAND_CHUNK - 1;

/** Whether a tile's ground is water as the water's edges see it: water, shallows, and a road that bridges or fords them. */
const wetGround = (look: number, kind: number): boolean =>
  look === G.water || look === G.shallows || (look === G.road && (kind & (M.bridge | M.ford)) !== 0);

export class Patch {
  /** The patch's first tile and its size in tiles. */
  readonly tx0: number;
  readonly ty0: number;
  readonly w: number;
  readonly h: number;
  /** By tile, row by row: its ground, its more's kind byte and trunk byte, and its height in the land's units. */
  readonly look: Uint8Array;
  readonly kind: Uint8Array;
  readonly tree: Uint8Array;
  readonly height: Float64Array;
  /** By tile: how deep its water is (0 to 7), and 0 for land. */
  readonly depth: Float64Array;
  /** How the height falls across two tiles, east and south summed: the light's slope, read between tile middles (`Pixels.light`). */
  readonly slope: Float64Array;
  /** By cell (between the middles of a tile and the tiles east, south and south-east of it): 1 where it and the three cells east, south and south-east of it lie in one height step, so no bank is near. */
  readonly calm: Uint8Array;
  /** By tile: 1 where it is wet, 2 where any of the nine round it is, 4 where all of them are. */
  readonly wet: Uint8Array;
  /** By face tile: the pixels at which the run of face tiles it is in begins above it and ends below it. */
  readonly top: Float64Array;
  readonly foot: Float64Array;
  /** By bridge tile: 1 where the bridge runs east and west. */
  readonly across: Uint8Array;
  /** By tile: a site's marks on it (`SITE`). */
  readonly site: Uint8Array;
  /** The towns whose square reaches into the patch. */
  readonly squares: readonly Town[];
  readonly #land: Land;

  constructor(land: Land, plan: Plan, tx0: number, ty0: number, w: number, h: number) {
    this.#land = land;
    [this.tx0, this.ty0, this.w, this.h] = [tx0, ty0, w, h];
    const n = w * h;
    this.look = new Uint8Array(n);
    this.kind = new Uint8Array(n);
    this.tree = new Uint8Array(n);
    this.height = new Float64Array(n);
    this.depth = new Float64Array(n);
    this.slope = new Float64Array(n);
    this.calm = new Uint8Array(n);
    this.wet = new Uint8Array(n);
    this.top = new Float64Array(n);
    this.foot = new Float64Array(n);
    this.across = new Uint8Array(n);
    this.site = new Uint8Array(n);
    this.#read();
    this.#relief();
    this.#waters();
    this.#faces();
    this.#bridges();
    this.#sites(plan);
    this.squares = plan.towns.filter(
      (t) =>
        t.x + t.square[0] + 3 >= tx0 &&
        t.x - t.square[0] - 3 < tx0 + w &&
        t.y + t.square[1] + 3 >= ty0 &&
        t.y - t.square[1] - 3 < ty0 + h,
    );
  }

  /** The place of a tile in the patch's arrays; the tile must be in the patch. */
  at(tx: number, ty: number): number {
    return (ty - this.ty0) * this.w + (tx - this.tx0);
  }

  /** Whether a tile is in the patch. */
  holds(tx: number, ty: number): boolean {
    return tx >= this.tx0 && ty >= this.ty0 && tx < this.tx0 + this.w && ty < this.ty0 + this.h;
  }

  /** A tile's ground, in the patch or out of it. */
  lookOf(tx: number, ty: number): number {
    return this.holds(tx, ty) ? (this.look[this.at(tx, ty)] ?? 0) : this.#land.at(tx, ty);
  }

  /** A tile's kind byte, in the patch or out of it. */
  kindOf(tx: number, ty: number): number {
    if (this.holds(tx, ty)) return this.kind[this.at(tx, ty)] ?? 0;
    const more = this.#land.more(Math.floor(tx / LAND_CHUNK), Math.floor(ty / LAND_CHUNK));
    return more[((ty & CHUNK_MASK) * LAND_CHUNK + (tx & CHUNK_MASK)) * 4 + 2] ?? 0;
  }

  /** Each land chunk the patch meets, copied in: grounds, kinds, trunks and heights. */
  #read(): void {
    const { tx0, ty0, w, h } = this;
    for (let cy = Math.floor(ty0 / LAND_CHUNK); cy <= Math.floor((ty0 + h - 1) / LAND_CHUNK); cy++)
      for (let cx = Math.floor(tx0 / LAND_CHUNK); cx <= Math.floor((tx0 + w - 1) / LAND_CHUNK); cx++) {
        const ground = this.#land.chunk(cx, cy);
        const more = this.#land.more(cx, cy);
        const [x0, y0] = [Math.max(tx0, cx * LAND_CHUNK), Math.max(ty0, cy * LAND_CHUNK)];
        const [x1, y1] = [Math.min(tx0 + w, (cx + 1) * LAND_CHUNK), Math.min(ty0 + h, (cy + 1) * LAND_CHUNK)];
        for (let ty = y0; ty < y1; ty++)
          for (let tx = x0; tx < x1; tx++) {
            const k = (ty - cy * LAND_CHUNK) * LAND_CHUNK + (tx - cx * LAND_CHUNK);
            const i = (ty - ty0) * w + (tx - tx0);
            this.look[i] = ground[k] ?? 0;
            this.height[i] = ((more[k * 4] ?? 0) << 8) | (more[k * 4 + 1] ?? 0);
            this.kind[i] = more[k * 4 + 2] ?? 0;
            this.tree[i] = more[k * 4 + 3] ?? 0;
          }
      }
  }

  /** The light's slope at each tile but the patch's edge, and where the ground keeps to one height step. */
  #relief(): void {
    const { w, h, height: hg } = this;
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        this.slope[i] = (hg[i + 1] ?? 0) - (hg[i - 1] ?? 0) + (hg[i + w] ?? 0) - (hg[i - w] ?? 0);
      }
    const flat = this.#flat();
    for (let y = 0; y < h - 2; y++)
      for (let x = 0; x < w - 2; x++) {
        const i = y * w + x;
        this.calm[i] = flat[i] && flat[i + 1] && flat[i + w] && flat[i + w + 1] ? 1 : 0;
      }
  }

  /** By cell (between the middles of a tile and the three east, south and south-east of it): 1 where its four heights lie in one step. */
  #flat(): Uint8Array {
    const { w, h, height: hg } = this;
    const flat = new Uint8Array(w * h);
    for (let y = 0; y < h - 1; y++)
      for (let x = 0; x < w - 1; x++) {
        const i = y * w + x;
        const [a, b, c, d] = [hg[i] ?? 0, hg[i + 1] ?? 0, hg[i + w] ?? 0, hg[i + w + 1] ?? 0];
        flat[i] = Math.floor(Math.min(a, b, c, d) / LEVEL) === Math.floor(Math.max(a, b, c, d) / LEVEL) ? 1 : 0;
      }
    return flat;
  }

  /** Which tiles are wet, and which have water near or all round them. */
  #waters(): void {
    const { w, h } = this;
    for (let i = 0; i < w * h; i++) {
      const [look, kind] = [this.look[i] ?? 0, this.kind[i] ?? 0];
      this.wet[i] = wetGround(look, kind) ? 1 : 0;
      this.depth[i] = look === G.water || look === G.shallows ? depthOf(kind) : 0;
    }
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        let any = 0;
        let all = 1;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const v = (this.wet[(y + dy) * w + x + dx] ?? 0) & 1;
            any |= v;
            all &= v;
          }
        this.wet[y * w + x] = ((this.wet[y * w + x] ?? 0) & 1) | (any << 1) | (all << 2);
      }
  }

  /** How far each face tile's run of face tiles goes up and down, read past the patch where it must be. */
  #faces(): void {
    const reach = Math.ceil(FACE_REACH / 16) + 1;
    for (let ty = this.ty0; ty < this.ty0 + this.h; ty++)
      for (let tx = this.tx0; tx < this.tx0 + this.w; tx++) {
        const i = this.at(tx, ty);
        if (this.look[i] !== G.face) continue;
        let up = 0;
        while (up < reach && this.lookOf(tx, ty - up - 1) === G.face) up++;
        let down = 0;
        while (down < reach && this.lookOf(tx, ty + down + 1) === G.face) down++;
        this.top[i] = up >= reach ? Number.NEGATIVE_INFINITY : (ty - up) * 16;
        this.foot[i] = down >= reach ? Number.POSITIVE_INFINITY : (ty + down + 1) * 16;
      }
  }

  /** Whether a tile is a bridge's: road laid over water. */
  bridgeAt(tx: number, ty: number): boolean {
    return this.lookOf(tx, ty) === G.road && (this.kindOf(tx, ty) & M.bridge) !== 0;
  }

  /** Which way each bridge tile runs: the way more of the bridge's tiles lie, five tiles either way. */
  #bridges(): void {
    for (let ty = this.ty0; ty < this.ty0 + this.h; ty++)
      for (let tx = this.tx0; tx < this.tx0 + this.w; tx++) {
        const i = this.at(tx, ty);
        if (this.look[i] !== G.road || ((this.kind[i] ?? 0) & M.bridge) === 0) continue;
        let alongX = 0;
        let alongY = 0;
        for (let k = 1; k <= BRIDGE_REACH; k++) {
          alongX += Number(this.bridgeAt(tx + k, ty)) + Number(this.bridgeAt(tx - k, ty));
          alongY += Number(this.bridgeAt(tx, ty + k)) + Number(this.bridgeAt(tx, ty - k));
        }
        this.across[i] = alongX >= alongY ? 1 : 0;
      }
  }

  /**
   * The marks of the sites the plan knows on the patch's tiles: a home parcel's gate, and its
   * boundary stones, which stand along its line where no line of the land bounds it (the tile outside
   * is of the same ground), on every `STONE_EVERY`th diagonal.
   */
  #sites(plan: Plan): void {
    const { tx0, ty0, w, h } = this;
    for (const p of plan.sitesIn(tx0, ty0, tx0 + w, ty0 + h)) {
      const outline = plan.outline(p);
      const has = (tx: number, ty: number): boolean => outline.has(tx - p.x, ty - p.y);
      for (let ty = Math.max(ty0, p.y); ty < Math.min(ty0 + h, p.y + p.h); ty++)
        for (let tx = Math.max(tx0, p.x); tx < Math.min(tx0 + w, p.x + p.w); tx++) {
          if (!has(tx, ty)) continue;
          const i = this.at(tx, ty);
          if (p.gate !== null && p.gate.x === tx && p.gate.y === ty) this.site[i] = (this.site[i] ?? 0) | SITE.gate;
          else if ((tx + ty) % STONE_EVERY === 0 && this.#bounded(tx, ty, has))
            this.site[i] = (this.site[i] ?? 0) | SITE.stone;
        }
    }
  }

  /** Whether a tile of a site's line has, beside it outside the site, a tile of its own ground. */
  #bounded(tx: number, ty: number, has: (tx: number, ty: number) => boolean): boolean {
    const here = this.lookOf(tx, ty);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const)
      if (!has(tx + dx, ty + dy) && this.lookOf(tx + dx, ty + dy) === here) return true;
    return false;
  }

  /** Whether a home parcel's gate is on a tile or either side of it. */
  besideGate(tx: number, ty: number): boolean {
    for (let dx = -1; dx <= 1; dx++)
      if (this.holds(tx + dx, ty) && ((this.site[this.at(tx + dx, ty)] ?? 0) & SITE.gate) !== 0) return true;
    return false;
  }
}
