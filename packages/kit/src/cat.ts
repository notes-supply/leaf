/**
 * The town's cats, as one drawing for every page: the camp's pets and Sootpaw in the town
 * (`apps/town/src/campart.ts`), and Sootpaw sitting on the Works' toolbar (`apps/works/src/guide/`).
 * Rows of letters, one a pixel (`bitmap`): `a` fur, `A` its stripe, `B` an eye, `M` the nose, `c` the
 * belly; a coat is a cat's colours (`catColours`), numbered as the town's folk name them (`COAT`).
 */
import { INK, STONE } from "./palette.ts";

/** Sitting, facing out. */
export const CAT_SIT = ["a.....a", "aa...aa", "aaaaaaa", "aBaaaBa", "aaaMaaa", ".acccA.", ".acccA.", "aaaaaaA"];
/** Sitting with its eyes shut: a blink. */
export const CAT_BLINK = CAT_SIT.map((row) => row.replaceAll("B", "A"));
/** Walking, facing right, two steps. */
export const CAT_WALK = [
  ["........a.a", "A.......aaa", "A.......aBa", ".AaaaaaaaaM", "..aaAaaAaa.", "..aaaaaaa..", "..a.a..a.a."],
  ["........a.a", ".A......aaa", ".A......aBa", ".AaaaaaaaaM", "..aaAaaAaa.", "..aaaaaaa..", "...aa...aa."],
] as const;
/** Curled up asleep. */
export const CAT_SLEEP = [".a.a.....", "aaaaaaa..", "aaAaAaaa.", "aMaaaaaaA", ".caaaaAA."];

/** Each coat's fur and stripe: ginger, black, grey, white. */
const COATS: readonly (readonly [string, string])[] = [
  ["#ef9a3c", "#c76e2a"],
  ["#3a3340", "#2b2530"],
  [STONE[3], STONE[1]],
  ["#f3ede0", "#cfc6d6"],
];

/** A cat's colours by its coat, for `bitmap` with the rows above: a black cat's belly is dark too. */
export function catColours(coat: number): Readonly<Record<string, string>> {
  const n = coat % COATS.length;
  const [fur, stripe] = COATS[n] ?? COATS[0] ?? ["", ""];
  return { a: fur, A: stripe, B: INK, M: "#e88fb4", c: n === 1 ? "#55495c" : "#fff3cf" };
}
