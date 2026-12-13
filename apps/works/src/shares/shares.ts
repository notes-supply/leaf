/**
 * A splitter's shares as its card says and sets them (the rules' `shares.ts`): a whole number for
 * each way that sends things out, of a round of as many things as they add up to. Worked out from the
 * yard alone; `section.ts` shows it and `ui/shares.ts` sends what it asks.
 *
 * A splitter with none sends its things in turn, a thing each way that something takes from: said
 * and stepped from as a share of 1 for each of those, which is what turns come to while every way
 * takes its thing. A way nothing takes from (no belt) is skipped by turns, and starts from no share.
 */
import {
  ALL_GOALS,
  carried,
  type Goal,
  GOALS,
  LEFT,
  RIGHT,
  RULES,
  SHARE_MOST,
  sharesAt,
  spills,
  takes,
  toward,
  wayShare,
  type Yard,
} from "@sequoia-leaf/factory";

/** A splitter's ways out, as a card names them: ahead, left and right of the way it faces. */
export const WAYS = ["Ahead", "Left", "Right"] as const;

/** A share for each way: ahead, left, right. */
export type Each = readonly [number, number, number];

/** One way of a splitter: whether it sends things out (neither shut nor turned to take things in), whether something takes from it, and its share. */
export interface Way {
  readonly sends: boolean;
  readonly led: boolean;
  /** Why it has no share, for a way that sends nothing. */
  readonly state: "sends" | "shut" | "in";
  readonly share: number;
}

/** What the page does for the section: asks the yard for shares, or with none for turns, and says why something was refused. */
export interface SharesHands {
  ask(i: number, each: Each | null, spill: boolean): void;
  refuse(why: string): void;
}

export interface SharesView {
  /** The splitter's own tile. */
  readonly tile: number;
  readonly ways: readonly [Way, Way, Way];
  /** Whether it has shares; with none it sends its things in turn. */
  readonly set: boolean;
  /** Whether a way that cannot take its thing passes it on to the next; turns always do. */
  readonly spill: boolean;
  /** What a full line of its grade carries a minute. */
  readonly carries: number;
  /** Asks the yard for shares, or with none for turns; null where nothing may be set (a visit). */
  readonly ask: ((each: Each | null, spill: boolean) => void) | null;
  readonly refuse: (why: string) => void;
}

/** Whether a kind's shares may be set (its rules' `set.shares`: a splitter). */
export const hasShares = (k: number): boolean => RULES[k]?.set.shares !== undefined;

/** The goal that opens shares (with a way put first), for a card to name it: null while none does. */
export const sharesOpenedBy = (): Goal | null => ALL_GOALS.find((g) => GOALS[g]?.unlocks.first === true) ?? null;

/** The shares of the splitter on its own tile `i`, as its card shows them; null for anything else. */
export function sharesView(y: Yard, i: number, hands: SharesHands | null): SharesView | null {
  if (!hasShares(y.kind[i] ?? -1)) return null;
  const packed = sharesAt(y, i);
  const d = (y.dir[i] ?? 0) & 3;
  const sides = [d, LEFT[d] ?? d, RIGHT[d] ?? d];
  const way = (w: number): Way => {
    const state = ((y.ins[i] ?? 0) >> w) & 1 ? "in" : ((y.shut[i] ?? 0) >> w) & 1 ? "shut" : "sends";
    const sends = state === "sends";
    return {
      sends,
      led: sends && takes(y, toward(y.land, i, sides[w] ?? d), i),
      state,
      share: sends ? wayShare(packed, w) : 0,
    };
  };
  return {
    tile: i,
    ways: [way(0), way(1), way(2)],
    set: packed > 0,
    spill: packed > 0 ? spills(packed) : true,
    carries: carried(y.grade[i] ?? 1),
    ask: hands ? (each, spill) => hands.ask(i, each, spill) : null,
    refuse: (why) => hands?.refuse(why),
  };
}

/** The share each way has: its own, or sending in turn, 1 for each way something takes from. */
export const eachOf = (v: SharesView): Each => {
  const of = (w: Way): number => (v.set ? w.share : w.led ? 1 : 0);
  return [of(v.ways[0]), of(v.ways[1]), of(v.ways[2])];
};

/** How many things a round of shares is. */
export const roundOf = (each: Each): number => each[0] + each[1] + each[2];

/** The shares with one way's set to `share`. */
export const withShare = (each: Each, way: number, share: number): Each => [
  way === 0 ? share : each[0],
  way === 1 ? share : each[1],
  way === 2 ? share : each[2],
];

/** What is said of text that is no share. */
export const NOT_A_SHARE = `A share is a whole number from 0 to ${SHARE_MOST}`;

/** Why shares may not be asked for, or nothing: a whole number to `SHARE_MOST` each, and a thing a round at least. */
export function refusal(each: Each): string | null {
  if (each.some((n) => !Number.isInteger(n) || n < 0 || n > SHARE_MOST)) return NOT_A_SHARE;
  return roundOf(each) === 0 ? "One way at least needs a share" : null;
}

/** A way's share of a round, as data: "1 of 6". */
export const ofRound = (share: number, each: Each): string => `${share} of ${roundOf(each)}`;

/** What a way with a share gets a minute of a full line. */
export const aMinute = (v: SharesView, share: number, each: Each): number =>
  roundOf(each) === 0 ? 0 : (v.carries * share) / roundOf(each);
