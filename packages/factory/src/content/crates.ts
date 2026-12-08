/**
 * The sizes a crate may be told to hold at most (`crateHolds`), each below what every crate of a yard
 * may come to hold (`Open.crate`, which goals and levels raise): a small crate is a buffer on a line.
 * A crate keeps its size as its power of two (`kinds/cratesize.ts`), so each is a power of two.
 */
export const CRATE_SIZES: readonly number[] = [16, 64, 256, 1024];
