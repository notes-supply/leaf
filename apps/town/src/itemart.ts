// Items' pictures, drawn by code in the town's dusk palette: the gadgets held up in the room, and each item's card picture.

import { BARK, CREAM, GOLD, GREEN, INK, LEAF, PAPER, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined } from "@sequoia-leaf/kit/pix.ts";
import type { BubbleLook } from "@sequoia-leaf/kit/signs.ts";

import type { Ware } from "./wares.ts";

/** How a name plate is painted when a plate is worn: its fill, its border and a fleck of its own. */
export interface PlateLook {
  readonly fill: string;
  readonly edge: string;
  readonly fleck: string;
}

export const PLATES: Readonly<Record<string, PlateLook>> = {
  moss: { fill: GREEN[0], edge: GREEN[3], fleck: LEAF },
  ember: { fill: "#4a1d17", edge: GOLD[0], fleck: SKY[5] },
  frost: { fill: WATER[0], edge: WATER[3], fleck: CREAM },
};

export const BUBBLES: Readonly<Record<string, BubbleLook>> = {
  parchment: { edge: BARK[1], fill: PAPER[1], ink: BARK[0] },
  leaf: { edge: GREEN[0], fill: LEAF, ink: GREEN[0] },
  night: { edge: INK, fill: SKY[1], ink: CREAM },
};

const PAL: Readonly<Record<string, string>> = {
  k: INK,
  b: BARK[1],
  B: BARK[3],
  o: BARK[4],
  y: GOLD[1],
  Y: GOLD[2],
  w: CREAM,
  g: GREEN[1],
  G: GREEN[3],
  l: LEAF,
  e: "#1f7a4a",
  E: "#3fbf7a",
  F: "#9af0c0",
  p: PAPER[1],
  n: SKY[1],
};

const CONE = [
  "...kk...",
  "..kBok..",
  ".kBobBk.",
  ".kobBok.",
  "kBobBobk",
  "kobBobBk",
  "kBobBobk",
  ".kobBok.",
  ".kBobBk.",
  "..kbbk..",
  "...kk...",
];

const EMERALD_FACE = [".kkk.", "kEFEk", "kEEek", "kEeek", ".kkk."];
const EMERALD_EDGE = [".k.", "kEk", "kek", "kek", ".k."];

const SHOWER = [
  "..G.....l.",
  ".Ggk..llk.",
  "..k...lk..",
  "....l.....",
  "...lGk..G.",
  "....k..Ggk",
  ".l......k.",
  "lGk..G....",
  ".k..Ggk...",
  ".....k....",
];

const TRAILS: Readonly<Record<string, readonly string[]>> = {
  leaves: ["......Gl", ".....GGk", "..l...k.", ".lGk....", "..k.....", "l.......", "Gk......"],
  fireflies: ["......y.", ".....yYy", "..y...y.", ".yYy....", "..y.....", "y.......", "........"],
};
const DUST = ["......w.", "........", "...w....", ".....w..", ".w......", "...w....", "w......."];

interface HeldArt {
  readonly cone: HTMLCanvasElement;
  readonly face: HTMLCanvasElement;
  readonly edge: HTMLCanvasElement;
}

const made: { held: HeldArt | null; bag: HTMLCanvasElement | null } = { held: null, bag: null };

/** The pictures a gadget held up in the room is drawn with, made once. */
export const heldArt = (): HeldArt =>
  (made.held ??= { cone: bitmap(CONE, PAL), face: bitmap(EMERALD_FACE, PAL), edge: bitmap(EMERALD_EDGE, PAL) });

function plateCard(look: PlateLook): HTMLCanvasElement {
  const rows = ["eeeeeeeeeeee", "effffffffffe", "efwwfwwfwwfe", "effffffffffe", "eeeeeeeeeeee"];
  return bitmap(rows, { e: look.edge, f: look.fill, w: CREAM });
}

function bubbleCard(look: BubbleLook): HTMLCanvasElement {
  const rows = [
    "..eeeeeeeee..",
    ".effffffffffe.",
    "effiifiiiffffe",
    "efffffffffffe.",
    ".effffffffffe.",
    "..eeeffeeeee..",
    "....eff.......",
    ".....e........",
  ];
  return bitmap(rows, { e: look.edge, f: look.fill, i: look.ink });
}

const cards = new Map<string, HTMLCanvasElement>();

/** An item's picture on its card, by its kind and look; a plain one for a look the page does not know. */
export function wareArt(w: Ware): HTMLCanvasElement {
  const key = `${w.kind}:${w.look ?? w.fx ?? ""}`;
  const had = cards.get(key);
  if (had) return had;
  const art =
    w.kind === "draw"
      ? w.look === "emerald"
        ? bitmap(EMERALD_FACE, PAL)
        : bitmap(CONE, PAL)
      : w.kind === "burst"
        ? bitmap(SHOWER, PAL)
        : w.kind === "plate"
          ? plateCard(PLATES[w.look ?? ""] ?? { fill: INK, edge: INK, fleck: CREAM })
          : w.kind === "bubble"
            ? bubbleCard(BUBBLES[w.look ?? ""] ?? { edge: INK, fill: CREAM, ink: INK })
            : bitmap(TRAILS[w.look ?? ""] ?? DUST, PAL);
  cards.set(key, art);
  return art;
}

const BAG = [
  "....bbbb....",
  "...b....b...",
  "...b....b...",
  "..BBBBBBBB..",
  ".BooooooooB.",
  ".BoBBBBBBoB.",
  ".BooooyoooB.",
  ".BoooyYyooB.",
  ".BooooyoooB.",
  ".BooooooooB.",
  ".BBooooooBB.",
  "..BBBBBBBB..",
];

/** The Bag's icon on the dock, the size of a place's. */
export const bagIcon = (): HTMLCanvasElement => (made.bag ??= outlined(bitmap(BAG, PAL), INK));
