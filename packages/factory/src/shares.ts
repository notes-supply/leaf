/**
 * A splitter's shares (`Yard.shares`): a whole number for each of its ways out, ahead, left and right
 * (0 to `SHARE_MOST`), so that of every round of as many things as they add up to, each way gets its
 * share: 1, 5 and 0 send one thing in six ahead and five left. The things of a round are dealt in one fixed order, as even as whole things allow (`dealOrder`: each thing goes to
 * the way furthest behind its share), and the splitter keeps its place in it (`dealt`), so shares are
 * exact over time as the clock is, and a yard read back deals on from where it was.
 *
 * A way whose turn it is that cannot take its thing holds the splitter: no other way gets more than
 * its share. A splitter told to spill (`spill`) sends that thing to the next of its other ways that
 * takes it instead, and deals on: its shares then hold for what its ways took.
 *
 * Shares take the place of turns and of a way put first; a shut way, and a way turned to take things
 * in, has none. Setting them forgets what Undo would undo, as setting a recipe does, and Undo stands a
 * splitter back with none: Undo's bytes keep no shares. Kept with the splitter as one number (`packShares`): each share four bits, spill the
 * thirteenth; 0 for none.
 */
import type { Yard } from "./yard.ts";

/** The most a share may be. */
export const SHARE_MOST = 12;
/** The bit of a packed number that says spill. */
const SPILL = 1 << 12;

/** A splitter's shares as a yard holds them: packed (`packShares`), the order its rounds deal in, and its place in it. */
export interface Shares {
  readonly packed: number;
  readonly order: Uint8Array;
  dealt: number;
}

/** Shares packed into one number: ahead, left and right four bits each, and spill; 0 for none. */
export const packShares = (each: readonly [number, number, number], spill: boolean): number =>
  each[0] | (each[1] << 4) | (each[2] << 8) | (spill ? SPILL : 0);

/** The share of way `w` (0 ahead, 1 left, 2 right) in packed shares. */
export const wayShare = (packed: number, w: number): number => (packed >> (4 * w)) & 15;

/** Whether packed shares spill. */
export const spills = (packed: number): boolean => (packed & SPILL) !== 0;

/** Whether a number is shares a splitter may have: each a whole number to `SHARE_MOST`, at least one above 0, and nothing else set. */
export function isShares(packed: unknown): packed is number {
  if (typeof packed !== "number" || !Number.isInteger(packed) || packed <= 0 || packed >= SPILL * 2) return false;
  const [a, b, c] = [wayShare(packed, 0), wayShare(packed, 1), wayShare(packed, 2)];
  return a <= SHARE_MOST && b <= SHARE_MOST && c <= SHARE_MOST && a + b + c > 0;
}

/**
 * The order a round of packed shares deals its things in, a way each: every thing goes to the way
 * furthest behind its share so far, the first of them where two are as far (ahead, then left, then
 * right). Each way gets exactly its share of a round.
 */
export function dealOrder(packed: number): Uint8Array {
  const each = Int32Array.of(wayShare(packed, 0), wayShare(packed, 1), wayShare(packed, 2));
  const round = (each[0] ?? 0) + (each[1] ?? 0) + (each[2] ?? 0);
  const order = new Uint8Array(round);
  const behind = new Int32Array(3);
  for (let n = 0; n < round; n++) {
    let best = 0;
    for (let w = 0; w < 3; w++) {
      behind[w] = (behind[w] ?? 0) + (each[w] ?? 0);
      if ((behind[w] ?? 0) > (behind[best] ?? 0)) best = w;
    }
    behind[best] = (behind[best] ?? 0) - round;
    order[n] = best;
  }
  return order;
}

/** Shares from packed, at place `dealt` in their order. */
export const sharesOf = (packed: number, dealt = 0): Shares => {
  const order = dealOrder(packed);
  return { packed, order, dealt: order.length === 0 ? 0 : dealt % order.length };
};

/** The way a splitter with shares sends its next thing to, or -1 where it has none. */
export const dueWay = (s: Shares): number => s.order[s.dealt] ?? -1;

/** A splitter's shares go on to its next thing. */
export function dealOn(s: Shares): void {
  s.dealt = (s.dealt + 1) % Math.max(1, s.order.length);
}

/** The packed shares of the splitter on tile `i`, or 0. */
export const sharesAt = (y: Pick<Yard, "shares">, i: number): number => y.shares.get(i)?.packed ?? 0;
