/**
 * The sorter on the page: a board over its belt that shows what it sends to its side, and an arrowhead
 * on that side; flat with the floor. Set to send everything but that thing, the thing is struck through.
 */
import {
  ALL_BUT,
  BACK,
  type Dir,
  LEFT,
  NONE,
  type Piece,
  RIGHT,
  sortedWay,
  SORTER,
  sortsAllBut,
  sortWay,
  type Yard,
} from "@sequoia-leaf/factory";
import { GOLD } from "@sequoia-leaf/kit/palette.ts";

import { arms, withArm } from "../art/belts.ts";
import { meeting } from "../art/meeting.ts";
import { dirAt } from "../tiles.ts";
import { sorterActions, sorterBlocks, sorterRows, sorterSaid } from "../ui/sorter.ts";
import { carries, straight } from "./carrier.ts";
import type { KindPage } from "./kind.ts";

/** Whether the piece on a tile is a sorter that sends the thing it is set to to its right. */
export const sendsRight = (y: Yard, i: number): boolean => y.kind[i] === SORTER && sortWay(y, i) === 2;
/** Whether a piece, as kept or in hand, is a sorter that sends the thing it is set to to its right. */
export const keepsRight = (p: Piece): boolean => p.kind === SORTER && p.first === 2;
/** Whether the piece on a tile is a sorter that sends everything but the thing it is set to to its side. */
export const sendsAllBut = (y: Yard, i: number): boolean => y.kind[i] === SORTER && sortsAllBut(y, i);
/** Whether a piece, as kept or in hand, is a sorter that sends everything but the thing it is set to to its side. */
const keepsAllBut = (p: Piece): boolean => p.kind === SORTER && ((p.ins ?? 0) & ALL_BUT) !== 0;
/** Whether a kept piece set down on a tile would set the sorter there otherwise: to its other side, or to send the other things. */
export const sortsOtherwise = (y: Yard, i: number, p: Piece): boolean =>
  sendsRight(y, i) !== keepsRight(p) || sendsAllBut(y, i) !== keepsAllBut(p);
/** The side of its tile a sorter sends the thing it is set to out by: its left, or its right. */
export const sortSide = (y: Yard, i: number): Dir => (sendsRight(y, i) ? RIGHT : LEFT)[dirAt(y, i)];
/** The side of its tile a sorter sends the thing `n` out by, as the rules send it: its side, or ahead. */
const sendsBy = (y: Yard, i: number, n: number): Dir => (sortedWay(y, i, n) === 0 ? dirAt(y, i) : sortSide(y, i));

export const sorter: KindPage = {
  picture: ({ sorter: tops }, grade, carrying) => meeting(arms(2, 0, 1, 2), tops(0, carrying), grade, SORTER),
  top: (art, y, i, d, right) =>
    y === null ? art.sorter(d, NONE, right) : art.sorter(d, y.set[i] ?? NONE, sendsRight(y, i), sendsAllBut(y, i)),
  // It takes in from behind and sends ahead, and the one thing it is set to, to its side.
  arms: (y, i) => {
    const d = (y.dir[i] ?? 0) & 3;
    return withArm(withArm(withArm(0, BACK[d] ?? 2, 1), d, 2), sortSide(y, i), 2);
  },
  aimArms: (d, right) => withArm(straight(d), (right ? RIGHT : LEFT)[d], 2),
  sends: sendsBy,
  rides: (y, i, _a, n) => sendsBy(y, i, n),
  mapMark: GOLD[2],
  sorts: true,
  dock: 9,
  pace: carries,
  faces: true,
  flips: true,
  standing: {
    rows: sorterRows,
    setting: (art, p, hands) => ({
      label: "Sort",
      options: sorterActions(art, p, (item) => hands.act({ do: "sort", x: p.x, y: p.y, item })),
    }),
    blocks: (p, hands) => (hands ? sorterBlocks(p, (but) => hands.act({ do: "sortBut", x: p.x, y: p.y, but })) : []),
    // Its rules' line is of every belt; what it does is its own to say.
    said: sorterSaid,
  },
};
