import { Buffer } from "node:buffer";

// A copy is in here or in its lane, never both: one job at a time has it.
export class Copies<C extends { readonly text: string }> {
  readonly #copies = new Map<string, C>();
  #bytes = 0;
  readonly #most: number;
  constructor(most: number) {
    this.#most = most;
  }
  put(key: string, copy: C): void {
    this.take(key);
    this.#copies.set(key, copy);
    this.#bytes += copy.text.length;
    for (const [oldest, old] of this.#copies) {
      if (this.#bytes <= this.#most) break;
      this.#copies.delete(oldest);
      this.#bytes -= old.text.length;
    }
  }
  take(key: string): C | undefined {
    const copy = this.#copies.get(key);
    if (copy !== undefined) {
      this.#copies.delete(key);
      this.#bytes -= copy.text.length;
    }
    return copy;
  }
  get bytes(): number {
    return this.#bytes;
  }
  get size(): number {
    return this.#copies.size;
  }
  get textBytes(): number {
    let n = 0;
    for (const copy of this.#copies.values()) n += Buffer.byteLength(copy.text);
    return n;
  }
}
