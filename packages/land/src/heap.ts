/**
 * The one binary heap: items by a number key, the least first, for every search and flood of the
 * game's own (the page's run router, the region's waters, roads, lanes and ways).
 *
 * Which of two items with the same key comes out first is part of what those searches find, so it
 * is fixed: an item rises only past a strictly greater key, and sinks under its lesser child (the
 * left one on a tie) while that child's key is strictly less. A caller that wants equal keys in the
 * order they came gives each push a `tie` that goes up with every push.
 */
export class Heap<T extends number | string = number> {
  readonly #keys: number[] = [];
  readonly #ties: number[] = [];
  readonly #items: T[] = [];

  get size(): number {
    return this.#items.length;
  }

  /** The least key; undefined when empty. */
  get least(): number | undefined {
    return this.#keys[0];
  }

  /** Whether the entry at `at` comes strictly before key `key`, tie `tie`. */
  #before(at: number, key: number, tie: number): boolean {
    const k = this.#keys[at] ?? 0;
    return k < key || (k === key && (this.#ties[at] ?? 0) < tie);
  }

  #set(at: number, key: number, tie: number, item: T): void {
    this.#keys[at] = key;
    this.#ties[at] = tie;
    this.#items[at] = item;
  }

  #move(to: number, from: number): void {
    const item = this.#items[from];
    if (item !== undefined) this.#set(to, this.#keys[from] ?? 0, this.#ties[from] ?? 0, item);
  }

  push(key: number, item: T, tie = 0): void {
    let i = this.#items.length;
    this.#keys.push(key);
    this.#ties.push(tie);
    this.#items.push(item);
    while (i > 0) {
      const up = (i - 1) >> 1;
      const k = this.#keys[up] ?? 0;
      if (k < key || (k === key && (this.#ties[up] ?? 0) <= tie)) break;
      this.#move(i, up);
      i = up;
    }
    this.#set(i, key, tie, item);
  }

  /** Takes out the item of the least key; undefined when empty. */
  pop(): T | undefined {
    const top = this.#items[0];
    const item = this.#items.pop();
    const key = this.#keys.pop() ?? 0;
    const tie = this.#ties.pop() ?? 0;
    const n = this.#items.length;
    if (item === undefined || n === 0) return top;
    let i = 0;
    for (let low = 1; low < n; low = i * 2 + 1) {
      if (low + 1 < n && this.#before(low + 1, this.#keys[low] ?? 0, this.#ties[low] ?? 0)) low++;
      if (!this.#before(low, key, tie)) break;
      this.#move(i, low);
      i = low;
    }
    this.#set(i, key, tie, item);
    return top;
  }
}
