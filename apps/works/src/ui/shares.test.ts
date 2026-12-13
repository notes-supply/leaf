/**
 * A splitter's shares on the page's cards (`prints.ts`, `ways.ts`, the guide), on a small yard of the
 * rules' building (`test/shares-yard.ts`): what the splitter's card says of them and of each way,
 * their own card, what a press on a way sends once shares are set, and the cat's question.
 */
import { expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";

import { sharesYard, sharing, SPLITTER } from "../../test/shares-yard.ts";
import { asked } from "../guide/asks.ts";
import { SHARES_BUTTON, SHARES_ID } from "../shares/names.ts";
import { sharesOpenedBy } from "../shares/shares.ts";
import { S } from "../state.ts";
import { stepWay } from "../ways.ts";
import { printOf } from "./prints.ts";
import { nodeRef, sharesRef, tileRef } from "./refs.ts";

/** The page's yard, and the splitter's own tile. */
function yard(): number {
  S.world = sharesYard();
  S.visiting = null;
  return F.at(S.world, ...SPLITTER);
}
/** The splitter's card, as printed. */
function splitter(i: number): Extract<ReturnType<typeof printOf>, { card: "standing" }> {
  const p = printOf(tileRef(i));
  if (p?.card !== "standing") throw new Error("no splitter's card");
  return p;
}

test("a splitter's card opens its shares' own card, and says them once set: each way's on its way, and all three on the button", () => {
  const i = yard();
  expect(splitter(i).shares).toEqual({ ref: sharesRef(i), says: null });
  expect(splitter(i).ways?.shares).toBeNull();
  expect(printOf(sharesRef(i))).toMatchObject({ card: "shares", ref: sharesRef(i) });
  expect(F.setSharesAt(S.world, ...SPLITTER, F.packShares([1, 5, 0], true))).toBeNull();
  expect(splitter(i).shares).toEqual({ ref: sharesRef(i), says: "1:5:0" });
  expect(splitter(i).ways?.shares).toEqual([1, 5, 0]);
  // A way that sends nothing has a dash for its place.
  expect(F.setWay(S.world, ...SPLITTER, 2, false)).toBe(true);
  expect(splitter(i).shares?.says).toBe("1:5:–");
  // Only a splitter has shares, and its own tile's card alone.
  expect(splitter(F.at(S.world, 5, 8)).shares).toBeNull();
  expect(printOf(sharesRef(F.at(S.world, 5, 8)))).toBeNull();
});

test("locked, the card has no shares to open and names the goal that opens them", () => {
  const i = yard();
  sharing(S.world, false);
  const by = sharesOpenedBy();
  if (by === null) throw new Error("no goal opens shares");
  expect(splitter(i)).toMatchObject({ shares: null, sharesLocked: nodeRef(by) });
  expect(printOf(sharesRef(i))).toBeNull();
});

test("a press on a way of a splitter with shares never puts it first, which would take its shares from it", () => {
  const i = yard();
  const [x, y] = SPLITTER;
  expect(stepWay(S.world, i, x, y, 0)).toEqual({ do: "first", x, y, way: 0 });
  expect(F.setSharesAt(S.world, x, y, F.packShares([1, 5, 0], true))).toBeNull();
  expect(stepWay(S.world, i, x, y, 0)).toEqual({ do: "way", x, y, way: 0, open: false });
});

test("the cat is asked how to send a share of a line each way once shares are unlocked, and shows the Shares button on a splitter's card", () => {
  const i = yard();
  const open = { picked: -1, panel: null, lists: true } as const;
  const ask = asked(open).find((a) => a.id === "shares");
  expect(ask?.ask).toBe("send a share of a line each way?");
  expect(ask?.answer(open).show).toEqual({ card: i, button: null, lit: [`.${SHARES_BUTTON}`, `#${SHARES_ID}`] });
  // About the splitter whose card is open, it is asked first.
  expect(asked({ ...open, picked: i })[0]?.id).toBe("shares");
  sharing(S.world, false);
  expect(asked(open).some((a) => a.id === "shares")).toBe(false);
});
