// A copy is in here or in its lane, never both: one job at a time has it. At most `most` copies, the oldest put out first: a
// copy's memory is its decoded state, whatever its text's size, so they are counted, not their text.
export class Copies<C> {
  readonly #copies = new Map<string, C>();
  readonly #most: number;
  constructor(most: number) {
    this.#most = most;
  }
  put(key: string, copy: C): void {
    this.#copies.delete(key);
    this.#copies.set(key, copy);
    for (const oldest of this.#copies.keys()) {
      if (this.#copies.size <= this.#most) break;
      this.#copies.delete(oldest);
    }
  }
  take(key: string): C | undefined {
    const copy = this.#copies.get(key);
    this.#copies.delete(key);
    return copy;
  }
  get size(): number {
    return this.#copies.size;
  }
}
