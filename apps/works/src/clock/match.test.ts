/**
 * Match's arithmetic (`match.ts`): the share of its ticks a piece worked, over whole turns of work
 * and waiting, and the clock that share of its own comes to.
 */
import { expect, test } from "bun:test";

import { matchOf, OUT, shareOf, type Stood, WAITED, WORKED } from "./match.ts";
import { ratio } from "./ratio.ts";

/** So many turns of working `on` ticks and waiting `off`, begun `skip` ticks into a turn. */
function turns(on: number, off: number, ticks: number, skip = 0): Stood[] {
  const turn: Stood[] = [...Array<Stood>(on).fill(WORKED), ...Array<Stood>(off).fill(WAITED)];
  return Array.from({ length: ticks }, (_, t) => turn[(t + skip) % turn.length] ?? OUT);
}

test("a piece fed every 15 ticks that works 12 of them is 12 of 15, whatever tick the count began on", () => {
  for (let skip = 0; skip < 15; skip++) {
    // Whole turns only: 38 or 39 of them, never the odd ticks at either end of the minute.
    const share = shareOf(turns(12, 3, 600, skip), true);
    expect(typeof share === "string" ? share : [share.of % 15, share.worked * 15]).toEqual([
      0,
      typeof share === "string" ? 0 : share.of * 12,
    ]);
    expect(matchOf(ratio(100), turns(12, 3, 600, skip), true)).toEqual({ is: "to", clock: ratio(80) });
    // Two turns are enough: a card up for three seconds can match.
    expect(matchOf(ratio(100), turns(12, 3, 40, skip), false)).toEqual({ is: "to", clock: ratio(80) });
  }
  // A turn that does not go into the minute: 12 of 18 is two thirds, to the fraction.
  for (let skip = 0; skip < 18; skip++)
    expect(matchOf(ratio(100), turns(12, 6, 600, skip), true)).toEqual({ is: "to", clock: ratio(200, 3) });
});

test("the match is a share of the clock the piece was counted at, an exact fraction", () => {
  expect(matchOf(ratio(150), turns(12, 3, 600), true)).toEqual({ is: "to", clock: ratio(120) });
  expect(matchOf(ratio(75, 2), turns(5, 3, 600), true)).toEqual({ is: "to", clock: ratio(375, 16) });
  // Never below the least the rules keep.
  expect(matchOf(ratio(2), turns(1, 9, 600), true)).toEqual({ is: "to", clock: ratio(1) });
});

test("ticks with no power or nothing to make are not counted, on either side", () => {
  const dark: Stood[] = Array<Stood>(40).fill(OUT);
  expect(matchOf(ratio(100), [...turns(12, 3, 300), ...dark, ...turns(12, 3, 260)], true)).toEqual({
    is: "to",
    clock: ratio(80),
  });
});

test("with nothing to set it says why: counting still, never waited, or nothing done at all", () => {
  expect(matchOf(ratio(100), [], false)).toEqual({ is: "counting" });
  // One turn begun is not a turn seen whole.
  expect(matchOf(ratio(100), turns(12, 3, 14), false)).toEqual({ is: "counting" });
  expect(matchOf(ratio(100), turns(12, 0, 300), false)).toEqual({ is: "counting" });
  expect(matchOf(ratio(100), turns(12, 0, 600), true)).toEqual({ is: "even" });
  expect(matchOf(ratio(100), turns(0, 5, 600), true)).toEqual({ is: "none" });
  expect(matchOf(ratio(100), Array<Stood>(600).fill(OUT), true)).toEqual({ is: "none" });
  // A turn longer than the minute, once a whole minute is counted: the minute as it stands.
  const long: Stood[] = [...Array<Stood>(200).fill(WAITED), ...Array<Stood>(400).fill(WORKED)];
  expect(matchOf(ratio(100), long, true)).toEqual({ is: "to", clock: ratio(200, 3) });
  expect(matchOf(ratio(100), long.slice(0, 300), false)).toEqual({ is: "counting" });
});
