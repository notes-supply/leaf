/**
 * Numbers as bytes in columns, as the plan's parts and the region's waters are written (`plan-bytes.ts`,
 * `map.ts`, `waters-bytes.ts`): a few lines of header (what the bytes are, and how they are written:
 * `PLAN_BYTES_VERSION`), then columns, each a run of 64-bit floats, 32-bit whole numbers or bytes,
 * each begun on a multiple of eight bytes so that it is read by laying a typed array over the bytes,
 * never parsed. The numbers are little-endian, as on every machine the game runs on.
 */

/**
 * How the plan's parts are written as bytes, as a number: it goes up whenever they are written
 * another way. It is in the plan's mark (`planMarkOf`), under which a page fetches parts and the
 * world keeps them, so no browser or disk ever reads a part written another way; and in the game's
 * (`markOf`), so a page and a world that write them differently know they are not the same build.
 */
export const PLAN_BYTES_VERSION = 2;

/** "OWPL". */
const MAGIC = 0x4c50574f;
/** What the bytes are, as their header says: a part of the plan (a map of the region is one, `map.ts`), or the region's waters. */
export const KIND = { base: 1, town: 2, stretch: 3, waters: 4, map: 5 } as const;
/** What a column holds, as its header says. */
const COLUMN = { f64: 1, i32: 2, u8: 3 } as const;

export const notOurs = (): Error => new Error("A part of the plan is not as the world writes one.");

/** Their header, then their columns. */
export class Writer {
  readonly #chunks: Uint8Array[] = [];
  #size = 0;

  constructor(kind: number) {
    const head = new DataView(new ArrayBuffer(16));
    head.setUint32(0, MAGIC, true);
    head.setUint32(4, PLAN_BYTES_VERSION, true);
    head.setUint32(8, kind, true);
    this.#add(new Uint8Array(head.buffer));
  }

  #add(bytes: Uint8Array): void {
    this.#chunks.push(bytes);
    this.#size += bytes.length;
  }

  /** What it holds and how many, then its bytes, then room to the next multiple of eight. */
  #column(kind: number, count: number, bytes: Uint8Array): void {
    const head = new DataView(new ArrayBuffer(8));
    head.setUint32(0, kind, true);
    head.setUint32(4, count, true);
    this.#add(new Uint8Array(head.buffer));
    this.#add(bytes);
    const pad = (8 - (bytes.length % 8)) % 8;
    if (pad > 0) this.#add(new Uint8Array(pad));
  }

  f64(xs: ArrayLike<number>): void {
    this.#column(COLUMN.f64, xs.length, new Uint8Array(Float64Array.from(xs).buffer));
  }

  i32(xs: ArrayLike<number>): void {
    this.#column(COLUMN.i32, xs.length, new Uint8Array(Int32Array.from(xs).buffer));
  }

  u8(xs: ArrayLike<number>): void {
    this.#column(COLUMN.u8, xs.length, Uint8Array.from(xs));
  }

  bytes(): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(this.#size);
    let at = 0;
    for (const c of this.#chunks) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  }
}

/** Their header checked, then their columns in the order they were written. */
export class Reader {
  readonly #bytes: Uint8Array;
  readonly #view: DataView;
  #at = 16;

  constructor(given: Uint8Array, kind: number) {
    // A typed array is laid over the bytes only from a multiple of its size: bytes that do not start on one are copied once.
    const bytes = given.byteOffset % 8 === 0 ? given : given.slice();
    this.#bytes = bytes;
    this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (
      bytes.length < 16 ||
      this.#view.getUint32(0, true) !== MAGIC ||
      this.#view.getUint32(4, true) !== PLAN_BYTES_VERSION ||
      this.#view.getUint32(8, true) !== kind
    )
      throw notOurs();
  }

  get done(): boolean {
    return this.#at >= this.#bytes.length;
  }

  /** If it holds what is asked for and fits; it is then passed over. */
  #column(kind: number, size: number): { at: number; count: number } {
    if (this.#at + 8 > this.#bytes.length || this.#view.getUint32(this.#at, true) !== kind) throw notOurs();
    const count = this.#view.getUint32(this.#at + 4, true);
    const at = this.#at + 8;
    if (at + count * size > this.#bytes.length) throw notOurs();
    this.#at = at + Math.ceil((count * size) / 8) * 8;
    return { at, count };
  }

  f64(): Float64Array {
    const { at, count } = this.#column(COLUMN.f64, 8);
    return new Float64Array(this.#bytes.buffer, this.#bytes.byteOffset + at, count);
  }

  i32(): Int32Array {
    const { at, count } = this.#column(COLUMN.i32, 4);
    return new Int32Array(this.#bytes.buffer, this.#bytes.byteOffset + at, count);
  }

  u8(): Uint8Array {
    const { at, count } = this.#column(COLUMN.u8, 1);
    return this.#bytes.subarray(at, at + count);
  }
}
