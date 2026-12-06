/** Place icons for the town's dock buttons and panel headers. */

import { INK } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { PlaceId } from "@sequoia-leaf/town/map/rows.ts";

const ICON_ROWS: Readonly<Record<PlaceId, readonly string[]>> = {
  treasury: [
    ".....yy.....",
    ".y...yy...y.",
    "..y......y..",
    "....yyyy....",
    "...yYYYYy...",
    "yy.yYwwYy.yy",
    "yy.yYwwYy.yy",
    "...yYYYYy...",
    "....yyyy....",
    "..y......y..",
    ".y...yy...y.",
    ".....yy.....",
  ],
  grove: [
    "......w.....",
    ".....wYw....",
    "......w.....",
    "............",
    ".ll......ll.",
    "lGGl....lGGl",
    "lGGGl..lGGGl",
    ".lGGGllGGGl.",
    "...lGGGGl...",
    ".....GG.....",
    ".....bb.....",
    "....ssss....",
  ],
  quests: [
    ".oooooooooo.",
    "owwwwwwwwwwo",
    ".owwwrrwwwo.",
    "..wwwrrwww..",
    "..wwwrrwww..",
    "..wwwrrwww..",
    "..wwwrrwww..",
    "..wwwwwwww..",
    "..wwwrrwww..",
    ".owwwwwwwwo.",
    "owwwwwwwwwwo",
    ".oooooooooo.",
  ],
  // Four strokes and one across them: the old way of counting.
  tally: [
    "............",
    "..w.w.w.w.y.",
    "..w.w.w.wy..",
    "..w.w.w.y...",
    "..w.w.wyw...",
    "..w.w.y.w...",
    "..w.wyw.w...",
    "..w.y.w.w...",
    "..wyw.w.w...",
    "..y.w.w.w...",
    ".yw.w.w.w...",
    "............",
  ],
  market: [
    ".nnnnnnnnnn.",
    "rrwwrrwwrrww",
    "rrwwrrwwrrww",
    "rrwwrrwwrrww",
    ".r.ww.rr.ww.",
    ".n........n.",
    ".n..y.p...n.",
    ".nNNNNNNNNn.",
    ".nBBBBBBBBn.",
    ".nBBBBBBBBn.",
    ".nBBBBBBBBn.",
    ".n........n.",
  ],
  works: [
    "....yyyy....",
    ".yy.yyyy.yy.",
    ".yyyyyyyyyy.",
    "..yyyooyyy..",
    "yyyyo..oyyyy",
    "yyyo....oyyy",
    "yyyo....oyyy",
    "yyyyo..oyyyy",
    "..yyyooyyy..",
    ".yyyyyyyyyy.",
    ".yy.yyyy.yy.",
    "....yyyy....",
  ],
  table: [
    "...nnnnnn...",
    "..nccccccn..",
    ".ncccrrcccn.",
    "ncccrrrrcccn",
    "ncccrwwrcccn",
    "ncccrrrrcccn",
    "nccCRRRRCccn",
    "ncccccccyycn",
    ".ncGGccyyYn.",
    "..nGGccyyn..",
    "...nnnnnn...",
    "....bbbb....",
  ],
  fire: [
    ".....r......",
    "....rr......",
    "....rrr..r..",
    "...rrrr.rr..",
    "..rryrrrrr..",
    "..ryyyrrrr..",
    ".rryyyyyrr..",
    ".rryywyyrrr.",
    ".rryywwyyrr.",
    "..rywwwyyr..",
    ".bbbbbbbbbb.",
    "bbnnbbbnnbbb",
  ],
  pond: [
    "............",
    "rr........rr",
    "r.r......r.r",
    ".rr.w..w.rr.",
    "..rrrrrrrr..",
    ".rrrrrrrrrr.",
    ".rrrrrrrrrr.",
    "..RrrrrrrR..",
    ".R.R....R.R.",
    "R..R....R..R",
    "............",
    ".uuUuu.uuUu.",
  ],
  country: [
    ".nnnnnnnnnn.",
    "nNNNNNNNNNNn",
    ".bb......bb.",
    ".bb.y..y.bb.",
    ".bb..yy..bb.",
    ".bb......bb.",
    ".bb..cc..bb.",
    ".bb.cccc.bb.",
    ".bbccccccbb.",
    "GbbccccccbbG",
    "GssccccccssG",
    ".GGccccccGG.",
  ],
  camp: [
    ".....nn.....",
    "....nccn....",
    "....cccc....",
    "...cccccc...",
    "...ccbbcc...",
    "..cccbbccc..",
    "..ccbbbbcc..",
    ".cccbbbbccc.",
    ".ccbbbbbbcc.",
    "cccbbbbbbccc",
    "GGGGGGGGGGGG",
    ".GG.GGGG.GG.",
  ],
};

const icons = new Map<PlaceId, HTMLCanvasElement>();

/** A place's own picture, for its dock button and the head of its panel. Each call gives a new copy. */
export function placeIcon(name: PlaceId, pal: Readonly<Record<string, string>>): HTMLCanvasElement {
  let c = icons.get(name);
  if (!c) {
    c = outlined(bitmap(ICON_ROWS[name], pal), INK);
    icons.set(name, c);
  }
  const copy = makeCanvas(c.width, c.height);
  copy.g.drawImage(c, 0, 0);
  return copy.c;
}
