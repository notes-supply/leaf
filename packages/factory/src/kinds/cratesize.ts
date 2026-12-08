/**
 * How many items a crate holds: what every crate of the yard holds (`Open.crate`), or fewer where its
 * owner has told it one of the sizes (`CRATE_SIZES`). A crate keeps its size in what it is set to
 * (`Yard.set`) as the size's power of two, and nothing (`NONE`) while it holds all a crate may. A size
 * past what every crate holds is no size: the crate holds all a crate may, until the yard's crates
 * come to hold more.
 */
import { CRATE_SIZES } from "../content/crates.ts";
import type { Yard } from "../yard.ts";

/** What a crate set to each byte holds at most: 0 for a byte that is no size. */
const BY_BYTE = Uint32Array.from({ length: 256 }, (_, b) => (b < 31 && CRATE_SIZES.includes(2 ** b) ? 2 ** b : 0));

/** What a crate set to the byte `b` holds at most, or null for a byte that is no size. */
export const sizeOfByte = (b: number): number | null => BY_BYTE[b] || null;

/** The byte a crate told to hold at most `size` keeps, or null for a number that is not one of the sizes. */
export const byteOfSize = (size: number): number | null => (CRATE_SIZES.includes(size) ? Math.log2(size) : null);

/** How many items the crate on tile `i` holds at most: its size, under what every crate of the yard holds. */
export function crateHolds(y: Yard, i: number): number {
  const size = BY_BYTE[y.set[i] ?? 0] ?? 0;
  return size > 0 && size < y.open.crate ? size : y.open.crate;
}
