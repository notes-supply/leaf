/**
 * All of the yard's art, made once when the page opens. Pictures are looked up by name here, once,
 * into lists indexed by the number of the thing or kind of piece (`icon`, and `item` in `items.ts`).
 */

import {
  type Dir,
  isItem,
  type Item,
  item as thing,
  ITEM_COUNT,
  type Kind,
  type Land,
  LEFT,
  NONE,
  RIGHT,
  SPLITTER,
} from "@sequoia-leaf/factory";
import { BARK, CORAL, CREAM, GOLD, INK, SKY } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { hash, makeCanvas, must, vnoise } from "@sequoia-leaf/kit/util.ts";

import { pageOf } from "../kinds/index.ts";
import type { Parts } from "../kinds/kind.ts";
import { shapeSteps } from "../shapes.ts";
import { atOnce, inSteps } from "../steps.ts";
import { arms, TILE } from "./belts.ts";
import { BOARD, SIGN_POST, SIGN_WORDS_AT, signBoard, signPostUnder } from "./gate-sign.ts";
import { type Ground, makeGround } from "./ground.ts";
import { type ItemArt, makeItems, makePlain } from "./items.ts";
import { type Machines, makeMachines } from "./machines.ts";
import { headsOn, meeting } from "./meeting.ts";
import { growthAt, trunk, undergrowthPictures } from "./nature.ts";
import { bm, spr, type Sprite } from "./pal.ts";

/**
 * A plot's undergrowth over land the yard does not own, packed (a land's is held as long as the land,
 * for every neighbour's yard and free site in reach): each piece's place in the land's pixels and its
 * picture, north to south.
 */
export interface Under {
  readonly x: Uint16Array;
  readonly y: Uint16Array;
  readonly pic: Uint8Array;
}

export interface Art {
  /** The ground the yard is drawn on: its own alone, the forest round it; and on its site, the country drawn round it, its land alone (`sited`). */
  ground: Ground;
  sited: Ground;
  item: ItemArt;
  m: Machines;
  /** Each of the land's redwoods, by its place in the land's `trees`, with where its foot goes. */
  trunks: { s: Sprite; x: number; y: number; tree: number }[];
  /** The shade a standing redwood throws at its own foot, its corner `SHADE` from the foot. */
  shade: HTMLCanvasElement;
  /** Bushes and ferns for uncleared land, and where they grow on each plot (by the plot's place in the land's list). */
  growth: Sprite[];
  under: Under[];
  /** The "!" over a machine in trouble, the bolt over one with no power, and the "z" over a sleeper. */
  bang: Sprite;
  bolt: Sprite;
  zed: Sprite;
  /** A crate as it is carried out of the gate. */
  parcel: Sprite;
  sign: (price: number) => Sprite;
  /** A note pinned on the depot's board for an order, and one for an order filled. */
  notes: readonly [HTMLCanvasElement, HTMLCanvasElement];
  /**
   * What lies over a sorter's tile, facing a way: its gate, the arrowhead on the side it sends to
   * (its right with `right`, else its left), and the board that shows the thing it sends there;
   * with no thing (`NONE`), the board is bare. With `but`, the thing is struck through: it sends
   * everything but that thing there.
   */
  sorter: (dir: Dir, item: number, right?: boolean, but?: boolean) => HTMLCanvasElement;
  /** A splitter taking things in from behind and from its left, for the card of what lets it. */
  waysIn: HTMLCanvasElement;
  /** A machine's picture for a button or a card, as it stands at a grade (the first, unless said). */
  icon: (kind: Kind, grade?: number, carrying?: Item, d?: Dir) => HTMLCanvasElement;
}

/** Where the undergrowth grows on each plot, on its own tiles alone (`shapes.ts`), by the plot's place in the land's list. */
function* undergrowth(land: Land): Generator<void, Under[]> {
  const under: Under[] = [];
  for (const [n, shape] of (yield* shapeSteps(land)).entries()) {
    const out: { x: number; y: number; pic: number }[] = [];
    for (const i of shape.tiles) {
      const tx = i % land.w;
      const ty = (i - tx) / land.w;
      if (land.water[i] === 1 || (land.tree[i] ?? -1) >= 0) continue;
      // What lies in the ground shows through here and there, so a plot says what it holds.
      const thick = vnoise(tx / 5.2, ty / 3.8, 130 + n);
      const keep = (land.deposit[i] === NONE ? 0.58 : 0.19) + (thick - 0.5) * 0.96;
      if (hash(tx, ty, 120 + n) > keep) continue;
      out.push({
        x: tx * TILE + 3 + Math.floor(hash(tx, ty, 121) * 10),
        y: ty * TILE + 8 + Math.floor(hash(tx, ty, 122) * 8),
        pic: growthAt(tx, ty, thick),
      });
    }
    const sorted = out.toSorted((a, b) => a.y - b.y);
    under.push({
      x: Uint16Array.from(sorted, (u) => u.x),
      y: Uint16Array.from(sorted, (u) => u.y),
      pic: Uint8Array.from(sorted, (u) => u.pic),
    });
    yield;
  }
  return under;
}

/** Each redwood's trunk, drawn from its north-west tile, its foot at the bottom of its second row: a step a tree. */
function* redwoods(land: Land): Generator<void, Art["trunks"]> {
  const out: Art["trunks"] = [];
  for (const [tree, tiles] of land.trees.entries()) {
    const first = tiles[0];
    if (first === undefined) continue;
    const tx = first % land.w;
    const ty = Math.floor(first / land.w);
    const s = trunk(12, 70, 3 + tx * 1.3 + ty * 0.7, 58, 30);
    out.push({ s, x: (tx + 1) * TILE, y: (ty + 2) * TILE - 1, tree });
    yield;
  }
  return out;
}

/** Where the corner of a redwood's shade is, from its foot. */
export const SHADE = { x: -TILE - 6, y: -4 } as const;

/** The shade at a redwood's foot: rows narrowing downward, each a third dark. */
function rootShade(): HTMLCanvasElement {
  const { c, g } = makeCanvas(44, 7);
  g.fillStyle = "rgba(20,10,28,0.3)";
  for (let k = 0; k < 7; k++) g.fillRect(k, k, 44 - k * 2, 1);
  return c;
}

function signMaker(): (price: number) => Sprite {
  const made = new Map<number, Sprite>();
  return (price) => {
    const had = made.get(price);
    if (had) return had;
    const text = whole(price);
    const probe = makeCanvas(4, 4).g;
    const tw = widthOf(probe, text, 1);
    const w = tw + 13;
    // The board every sign has (`gate-sign.ts`): a price's comma has its tail on the paper too.
    const { c, g } = makeCanvas(w, BOARD + SIGN_POST);
    const post = Math.floor(w / 2) - 1;
    signPostUnder(g, post);
    signBoard(g, w);
    R(g, 3, 3, 3, 5, GOLD[1]);
    R(g, 2, 4, 5, 3, GOLD[1]);
    R(g, 3, 4, 1, 1, CREAM);
    R(g, 5, 6, 1, 1, GOLD[0]);
    write(g, text, 9, SIGN_WORDS_AT, { px: 1, colour: INK, shadow: false });
    const s = spr(c, post + 1, BOARD + SIGN_POST);
    made.set(price, s);
    return s;
  };
}

/**
 * A bar struck from corner to corner of a sorter's board, over its thing: coral, two pixels wide, with
 * ink along its left edge so that it shows over pale things and dark.
 */
function strike(g: CanvasRenderingContext2D): void {
  for (let k = 0; k < 8; k++) {
    R(g, 3 + k, 11 - k, 1, 1, INK);
    R(g, 4 + k, 11 - k, 2, 1, CORAL);
  }
}

/**
 * What lies over a sorter pointing east: a framed board across the belt, things passing under it,
 * and an arrowhead on the way out to its side (left, or right), in brass once it is set to a thing.
 * Turned for the other ways, with the thing on the board the right way up whichever way it points;
 * the thing struck through where it sends everything but that thing to its side.
 */
function sorterTops(plain: ItemArt): Art["sorter"] {
  const made = new Map<number, HTMLCanvasElement>();
  return (dir, item, right = false, but = false) => {
    const key = ((but ? 8 : 0) + (right ? 4 : 0) + dir) * (ITEM_COUNT + 1) + (isItem(item) ? item : ITEM_COUNT);
    const had = made.get(key);
    if (had) return had;
    const set = isItem(item);
    const { c, g } = makeCanvas(TILE, TILE);
    // The arrowhead, on the edge things leave by to its side: drawn pointing north, and turned.
    g.save();
    g.translate(8, 8);
    g.rotate((((right ? RIGHT : LEFT)[dir] + 1) * Math.PI) / 2);
    g.translate(-8, -8);
    const [dark, body] = set ? [GOLD[0], GOLD[1]] : [BARK[1], BARK[2]];
    R(g, 4, 2, 8, 1, INK);
    R(g, 5, 1, 6, 1, INK);
    R(g, 6, 0, 4, 1, INK);
    R(g, 5, 2, 6, 1, dark);
    R(g, 6, 1, 4, 1, body);
    R(g, 7, 0, 2, 1, body);
    g.restore();
    // The board: a slate in a wooden frame, dark so that pale things and dark both show on it.
    R(g, 3, 3, 10, 10, BARK[2]);
    R(g, 3, 3, 10, 1, BARK[4]);
    R(g, 3, 12, 10, 1, BARK[1]);
    R(g, 4, 4, 8, 8, SKY[0]);
    if (set) {
      const pic = plain(item);
      const w = Math.min(8, pic.width);
      const h = Math.min(8, pic.height);
      g.drawImage(pic, (pic.width - w) >> 1, (pic.height - h) >> 1, w, h, 4 + ((8 - w) >> 1), 4 + ((8 - h) >> 1), w, h);
      if (but) strike(g);
    }
    made.set(key, c);
    return c;
  };
}

/**
 * The depot typed out for a slot, 22 pixels square with its edge: the whole building as the yard has
 * it (the purple roof with the Works' wheel, the chimney, the lit window, the order board, the open
 * door's warm light with a crate in it), small. The yard's picture is 54 pixels by 66, and a slot cut
 * from it showed only some of its roof.
 */
export const DEPOT_PIC = [
  "............SSSSSS..",
  "............hhhhhh..",
  "..nnnnnnnnnnnssshn..",
  "..bbbbbbbbbbbssshb..",
  "..ZvvvoVoVVVVhhhhV..",
  "..ZVVoooooVVVssshV..",
  "..ZVooyYyooVVssshV..",
  "..ZZZoYxYoZZZssshZ..",
  ".zzzooyYyoovvhhhhzz.",
  ".zzzZoooooZzzSSShzz.",
  ".zzzZzozozZzzzzzZzz.",
  "ZZZZZZZZZZZZZZZZZZZZ",
  "nbnnbnnnbnnnbnnnbnnb",
  "nbxxxxnnbSSnbnxxxxnb",
  "nbxYYxnnSSSSbnxNNxnb",
  "nbxyyxnSSDDSSnxNNxnb",
  "nbxxxxSSoooDSSxxxxnb",
  "ssshttSDnnnDDSShtttt",
  "ssshSSSryyyyrSshSSSS",
  "ssshSSSryYYyrSshSSSS",
];

/** The notes on the depot's board: paper with a line written on it, and gold for an order filled. */
function boardNotes(): readonly [HTMLCanvasElement, HTMLCanvasElement] {
  const a = makeCanvas(2, 4);
  R(a.g, 0, 0, 2, 4, CREAM);
  R(a.g, 0, 1, 1, 1, "#a35d3b");
  R(a.g, 0, 3, 2, 1, "#cbb894");
  const b = makeCanvas(2, 4);
  R(b.g, 0, 0, 2, 4, GOLD[2]);
  R(b.g, 0, 3, 2, 1, GOLD[0]);
  return [a.c, b.c];
}

/** A copy of each kind's picture, for a button or a card. */
function icons(parts: Parts): Art["icon"] {
  return (kind, grade = 1, carrying = thing("plank"), d = 0) => {
    const src = must(pageOf(kind), "a kind's page").picture(parts, grade, carrying, d);
    const { c, g } = makeCanvas(src.width, src.height);
    g.drawImage(src, 0, 0);
    return c;
  };
}

/** The only part of the picture that belongs to a particular yard. */
export function yardArt(land: Land, trees: Pick<Art, "trunks" | "under">) {
  return { ...trees, ground: makeGround(land), sited: makeGround(land, true) };
}

/** The art, made in steps (`steps.ts`): the machines a few at a time, the rest of the sprites, and each redwood. */
function* paintArt(land: Land): Generator<void, Art> {
  const m = yield* makeMachines();
  const item = makeItems();
  const sorter = sorterTops(makePlain());
  yield;
  return {
    ...yardArt(land, yield* landArt(land)),
    item,
    m,
    shade: rootShade(),
    growth: undergrowthPictures(),
    bang: bm(["rr", "rr", "rr", "rr", "..", "rr"], 1, 6),
    bolt: bm(["..yy", ".yy.", "yyyy", ".yy.", "yy..", "y..."], 2, 6),
    zed: bm(["www", ".w.", "www"], 1, 3),
    parcel: bm(["NNNNNNN", "NnnynnN", "nnnynnb", "nnnnnnb", "nbbbbbb"], 3, 5),
    sign: signMaker(),
    notes: boardNotes(),
    sorter,
    waysIn: meeting(arms(2, 2, 1, 1), headsOn(m, [0, 2]), 1, SPLITTER),
    icon: icons({ m, item, sorter, depot: bm(DEPOT_PIC, 0, 0).c }),
  };
}

/** A land's own art, one redwood or one plot of undergrowth at a time. */
export function* landArt(land: Land): Generator<void, Pick<Art, "trunks" | "under">> {
  return { trunks: yield* redwoods(land), under: yield* undergrowth(land) };
}

/** All of the art at once: for a sheet of it, or a test. */
export const makeArt = (land: Land): Art => atOnce(paintArt(land));

/** All of the art, a few milliseconds at a time, the browser given a turn between: for the page as it opens. */
export const openArt = (land: Land, sc: Scope): Promise<Art> => inSteps(paintArt(land), sc);
