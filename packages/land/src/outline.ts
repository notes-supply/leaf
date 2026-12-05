/**
 * A parcel's outline: which tiles of its box are its own (`parcels.ts`). It is held as the runs of
 * its own tiles along each row of the box, never as a byte a tile: a home parcel's box is about
 * 32,000 tiles and its outline about 180 runs, a little over a kilobyte.
 *
 * An outline is one run of numbers. First, for each row and one more, where the row's runs begin
 * in it; then the runs, row after row, each two numbers: the first tile across of the run, and the
 * tile after its last. So whether a tile is the parcel's is read from its row's few runs (`has`),
 * and a row's runs are walked without looking at any other row (`walk`). The numbers are of 16 bits
 * wherever they fit, which is every outline the land gives; one too large for that is held in 32.
 *
 * A part's bytes write an outline another way: the lengths of its runs of tiles out of it and in it
 * by turns, over the whole box as one line (`plan-bytes.ts`). That is the smallest to send and to
 * keep on disk, but a run of it may lie over the end of a row, and no row of it can be found
 * without reading every row before: so it is read into this form, and written from it.
 *
 * Whoever needs a byte a tile for one piece of work (a plot's own outline is made from one, and a
 * cut is checked in one) has the outline painted into a box of its own (`paint`, `box`), and lets
 * the box go with the work.
 */

/** The most a number of 16 bits holds. */
const MOST_16 = 65_535;

/** Its row, its first tile across, and the tile after its last. */
export type RunSeen = (ly: number, x0: number, x1: number) => void;

/** From `x0`, `y0` up to but not `x1`, `y1`. */
export interface TileBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Tells of each run of some, three numbers each (the row, the first tile across, the tile after the last), but those of no tiles. */
function eachRun(runs: ArrayLike<number>, seen: RunSeen): void {
  for (let k = 0; k + 2 < runs.length; k += 3) {
    const x0 = runs[k + 1] ?? 0;
    const x1 = runs[k + 2] ?? 0;
    if (x1 > x0) seen(runs[k] ?? 0, x0, x1);
  }
}

/** As runs along the box's rows. */
export class Outline {
  /** Tiles. */
  readonly w: number;
  readonly h: number;
  /** For each row and one more, where its runs begin in this; then the runs, each its first tile across and the tile after its last. */
  readonly #data: Uint16Array | Uint32Array;

  /**
   * The outline of a box `w` by `h` from its runs, three numbers each (the row, the first tile
   * across, the tile after the last), in the order of the rows and along each row, no two of a row
   * sharing a tile. A run of no tiles is left out. With no runs, an outline of no tiles.
   */
  constructor(w: number, h: number, runs: ArrayLike<number> = []) {
    this.w = w;
    this.h = h;
    let size = h + 1;
    eachRun(runs, () => (size += 2));
    const data = size > MOST_16 || w > MOST_16 ? new Uint32Array(size) : new Uint16Array(size);
    // Where the next run goes, the row the last one was of, and the tile after that one's last.
    let [at, row, end] = [h + 1, 0, 0];
    data[0] = at;
    eachRun(runs, (ly, x0, x1) => {
      if (ly > row) end = 0;
      if (ly < row || ly >= h || x0 < end || x1 > w)
        throw new Error("An outline's runs are in the order of its rows and along each, inside its box.");
      while (row < ly) data[++row] = at;
      data[at++] = x0;
      data[at++] = x1;
      end = x1;
    });
    while (row < h) data[++row] = at;
    this.#data = data;
  }

  /** By its place in the box; false for a place outside the box. */
  has(lx: number, ly: number): boolean {
    if (ly < 0 || ly >= this.h) return false;
    const data = this.#data;
    for (let k = data[ly] ?? 0, end = data[ly + 1] ?? 0; k < end; k += 2) {
      if (lx < (data[k] ?? 0)) return false;
      if (lx < (data[k + 1] ?? 0)) return true;
    }
    return false;
  }

  /**
   * Walks the outline's runs, row after row and along each: all of them, or what of them lies
   * within a box of the outline's own tiles (`within`), each run cut to it.
   */
  walk(seen: RunSeen, within: TileBox = { x0: 0, y0: 0, x1: this.w, y1: this.h }): void {
    const data = this.#data;
    const [y0, y1] = [Math.max(0, within.y0), Math.min(this.h, within.y1)];
    for (let ly = y0; ly < y1; ly++) {
      const end = data[ly + 1] ?? 0;
      for (let k = data[ly] ?? 0; k < end; k += 2) {
        const [a, b] = [Math.max(within.x0, data[k] ?? 0), Math.min(within.x1, data[k + 1] ?? 0)];
        if (a < b) seen(ly, a, b);
      }
    }
  }

  get tiles(): number {
    const data = this.#data;
    let tiles = 0;
    for (let k = this.h + 1; k < data.length; k += 2) tiles += (data[k + 1] ?? 0) - (data[k] ?? 0);
    return tiles;
  }

  get runs(): number {
    return (this.#data.length - this.h - 1) / 2;
  }

  get bytes(): number {
    return this.#data.byteLength;
  }

  /**
   * Paints the outline into a box of bytes of whoever asks, for one piece of work: 1 for each tile
   * that is the parcel's own, at `y * w + x` of a box `w` wide, the outline's own corner at `dx`,
   * `dy` of it. What of the outline lies outside the box is left out.
   */
  paint(out: Uint8Array, w: number, dx = 0, dy = 0): Uint8Array {
    const h = Math.floor(out.length / Math.max(1, w));
    this.walk(
      (ly, x0, x1) => {
        const from = (ly + dy) * w + dx;
        out.fill(1, from + x0, from + x1);
      },
      { x0: -dx, y0: -dy, x1: w - dx, y1: h - dy },
    );
    return out;
  }

  /** The outline as a byte a tile of its box (1 for each tile that is the parcel's own, at `ly * w + lx`), made now for one piece of work: never to be kept. */
  box(): Uint8Array {
    return this.paint(new Uint8Array(this.w * this.h), this.w);
  }
}

/**
 * The outline of what a box of bytes keeps (`keep`, `w` wide: 1 for each tile kept) within a box of
 * its tiles `bw` by `bh` whose corner is at `bx`, `by` of it; what of that box lies outside `keep`
 * is nobody's.
 */
export function outlineOf(keep: Uint8Array, w: number, bx: number, by: number, bw: number, bh: number): Outline {
  const h = Math.floor(keep.length / Math.max(1, w));
  const runs: number[] = [];
  const [x0, x1] = [Math.max(0, bx), Math.min(w, bx + bw)];
  for (let y = Math.max(0, by); y < Math.min(h, by + bh); y++) {
    let from = -1;
    for (let x = x0; x < x1; x++) {
      const kept = keep[y * w + x] === 1;
      if (kept && from < 0) from = x;
      if (!kept && from >= 0) {
        runs.push(y - by, from - bx, x - bx);
        from = -1;
      }
    }
    if (from >= 0) runs.push(y - by, from - bx, x1 - bx);
  }
  return new Outline(bw, bh, runs);
}
