export interface Place {
  readonly x: number;
  readonly y: number;
}

interface Shelf {
  readonly y: number;
  readonly h: number;
  used: number;
}

const SLACK = 1.25;

export class Atlas<Pic extends object> {
  #size: number;
  readonly #most: number;
  #shelves: Shelf[] = [];
  #filled = 0;
  // A slot stays occupied until restart even if the caller releases the picture.
  #places = new WeakMap<Pic, Place>();
  #count = 0;
  #turn = 0;

  constructor(size: number, most: number) {
    this.#size = Math.min(size, most);
    this.#most = most;
  }

  get size(): number {
    return this.#size;
  }

  get turn(): number {
    return this.#turn;
  }

  get count(): number {
    return this.#count;
  }

  at(pic: Pic): Place | undefined {
    return this.#places.get(pic);
  }

  place(pic: Pic, w: number, h: number): Place | null {
    if (w > this.#most || h > this.#most) throw new Error(`a picture of ${w} by ${h} is larger than the atlas`);
    let best: Shelf | null = null;
    for (const s of this.#shelves) if (s.h >= h && s.used + w <= this.#size && (!best || s.h < best.h)) best = s;
    if ((!best || best.h > h * SLACK) && w <= this.#size && this.#filled + h <= this.#size) {
      best = { y: this.#filled, h, used: 0 };
      this.#shelves.push(best);
      this.#filled += h;
    }
    if (!best) return null;
    const place = { x: best.used, y: best.y };
    best.used += w;
    if (!this.#places.has(pic)) this.#count++;
    this.#places.set(pic, place);
    return place;
  }

  restart(): void {
    this.#size = Math.min(this.#most, this.#size * 2);
    this.#shelves = [];
    this.#filled = 0;
    this.#places = new WeakMap();
    this.#count = 0;
    this.#turn++;
  }

  empty(): void {
    this.#shelves = [];
    this.#filled = 0;
    this.#places = new WeakMap();
    this.#count = 0;
    this.#turn++;
  }
}
