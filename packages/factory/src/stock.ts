import { ITEMS } from "./content/items.ts";
import type { Holders } from "./yard.ts";

const ITEM_COUNT = ITEMS.length;
const overflow = new RangeError("Stock exceeds the machine's input slots");

// Sorted by item number, the order the save, the checksum and a crate
// deciding between equally full stacks all use. Counts sit above that byte.
export const INLINE = 4;
const MASK = 255;

/** A crate may take the whole catalogue. The first 255 of a
 * stack live in its byte. Each further 255 (or part of it) needs one
 * more byte at the end naming the item. Even a crate full of one thing
 * needs only 16 of those. Reserve them when placing the piece. */
export function mixedStock(capacity: number): Uint8Array {
  return new Uint8Array(ITEM_COUNT + Math.floor((capacity - 1) / MASK));
}

function countAt(row: Uint8Array | Uint16Array | Uint32Array, n: number): number {
  let count = row[n] ?? 0;
  if (count && row.BYTES_PER_ELEMENT === 1) for (let j = ITEM_COUNT; row[j]; j++) if (row[j] === n + 1) count += MASK;
  return count;
}

function setCount(row: Uint8Array | Uint16Array | Uint32Array, n: number, before: number, after: number): void {
  if (row.BYTES_PER_ELEMENT > 1) {
    row[n] = after;
    return;
  }
  const high = after > 0 ? Math.floor((after - 1) / MASK) : 0;
  row[n] = after - high * MASK;
  if (before <= MASK && !high) return;
  let end = ITEM_COUNT;
  for (let j = ITEM_COUNT; row[j]; j++) {
    const id = row[j] ?? 0;
    if (id !== n + 1) row[end++] = id;
  }
  for (let j = 0; j < high; j++) row[end++] = n + 1;
  if (end < row.length) row[end] = 0;
}

/** Pass the previous word to skip empty kinds on a wide row. The
 * first word is kept ready even there, for single-item crates. */
export function stackAt(h: Holders, r: number, i: number, previous: number): number {
  const more = h.mixed[r];
  if (!i || !more) return h.stock[r * INLINE + i] ?? 0;
  for (let n = (previous & MASK) + 1; n < ITEM_COUNT; n++) if (more[n]) return (countAt(more, n) << 8) | n;
  return 0;
}

export function held(h: Holders, r: number, n: number): number {
  const size = h.kinds[r] ?? 0;
  if (!size) return 0;
  const more = h.mixed[r];
  if (more) return countAt(more, n);
  const at = r * INLINE;
  for (let i = at; i < at + size; i++) {
    const word = h.stock[i] ?? 0;
    if ((word & MASK) === n) return word >>> 8;
    if ((word & MASK) > n) break;
  }
  return 0;
}

export function mostHeld(h: Holders, r: number): number | undefined {
  let winner = 0;
  let stack = 0;
  for (let j = 0; j < (h.kinds[r] ?? 0); j++) {
    stack = stackAt(h, r, j, stack);
    if (stack >>> 8 > winner >>> 8) winner = stack;
  }
  return winner ? winner & MASK : undefined;
}

export function addStock(h: Holders, r: number, n: number, amount: number): void {
  const size = h.kinds[r] ?? 0;
  const at = r * INLINE;
  const more = h.mixed[r];
  const parts = h.stock;
  if (more) {
    const before = countAt(more, n);
    const after = Math.max(0, before + amount);
    if (after === before) return;
    setCount(more, n, before, after);
    h.count[r] = (h.count[r] ?? 0) + after - before;
    h.kinds[r] = size + (before ? 0 : 1) - (after ? 0 : 1);
    if (!size || n <= ((parts[at] ?? 0) & MASK)) {
      parts[at] = after ? (after << 8) | n : h.kinds[r] ? stackAt(h, r, 1, n) : 0;
    }
    return;
  }
  let i = at;
  while (i < at + size && ((parts[i] ?? 0) & MASK) < n) i++;
  const word = parts[i] ?? 0;
  if (i < at + size && (word & MASK) === n) {
    const count = word >>> 8;
    if (count + amount > 0) parts[i] = word + (amount << 8);
    else {
      amount = -count;
      if (i + 1 < at + size) parts.copyWithin(i, i + 1, at + size);
      parts[at + size - 1] = 0;
      h.kinds[r] = size - 1;
    }
  } else {
    if (amount <= 0) return;
    if (size === INLINE) throw overflow;
    if (i < at + size) parts.copyWithin(i + 1, i, at + size);
    parts[i] = (amount << 8) | n;
    h.kinds[r] = size + 1;
  }
  h.count[r] = (h.count[r] ?? 0) + amount;
}
