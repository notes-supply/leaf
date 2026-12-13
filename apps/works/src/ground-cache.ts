/** One allowance across the page, including neighbours, outposts and the two
 * pictures of a plot while it clears. Charge RGBA pixels, once per backing.
 * The painter's shared sprite atlas has its own fixed maximum. */
export class GroundCache {
  readonly #max: number;
  readonly #entries = new Set<Entry>();
  #clock = 0;
  #bytes = 0;

  constructor(bytes: number) {
    this.#max = bytes;
  }

  get bytes(): number {
    return this.#bytes;
  }

  /** Touches are the hot path. Stamp in place and find the oldest only on a
   * miss at capacity, so a standing view needn't reinsert thousands of cuts. */
  keep(bytes: number, release: () => void): Entry {
    while (this.#bytes + bytes > this.#max) {
      let oldest: Entry | undefined;
      for (const e of this.#entries) if (!oldest || e.used < oldest.used) oldest = e;
      if (!oldest) throw new Error("One ground picture exceeds the cache");
      oldest.drop();
    }
    const entry = {
      used: ++this.#clock,
      touch: () => {
        entry.used = ++this.#clock;
      },
      drop: () => {
        if (!this.#entries.delete(entry)) return;
        this.#bytes -= bytes;
        release();
      },
    };
    this.#entries.add(entry);
    this.#bytes += bytes;
    return entry;
  }

  clear(): void {
    for (const e of this.#entries) e.drop();
  }
}

interface Entry {
  used: number;
  touch(): void;
  drop(): void;
}

export const groundCache = new GroundCache(64 * 1024 * 1024);
