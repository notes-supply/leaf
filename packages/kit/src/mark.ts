import { el, icon } from "./dom.ts";
import { BARK, CREAM, GOLD, GREEN, INK, LEAF } from "./palette.ts";
import { bitmap, outlined } from "./pix.ts";

export const ACORN: readonly string[] = [
  ".....bb.....",
  ".....b......",
  "..BBBBBBBB..",
  ".BnBnBnBnBB.",
  ".BBnBnBnBnB.",
  "..oyyyyyyo..",
  "..oyYyyyyo..",
  "..oyYyyyyo..",
  "..oyyyyyyo..",
  "...oyyyyo...",
  "....oyyo....",
  ".....oo.....",
];
const ACORN_PAL = { b: BARK[1], B: BARK[2], n: BARK[3], o: GOLD[0], y: GOLD[1], Y: GOLD[2] } as const;

/** Leaf's own mark: the leaf beside every amount of Leaf (`tools/frames.ts` makes the icon from these rows). */
export const LEAF_MARK: readonly string[] = [
  "........GG..",
  "......GGllG.",
  "....GGlllwG.",
  "...GllllwlG.",
  "..GlllllwlG.",
  "..GllllwllG.",
  ".GllllwlllG.",
  ".GlllwlllG..",
  ".GllwlllG...",
  ".GlwlGGG....",
  ".Gw.........",
  "Gd..........",
];
const LEAF_PAL = { G: GREEN[3], l: GREEN[4], w: CREAM, d: GREEN[0] } as const;

export const FOLK_COLOUR = LEAF;

export function folkName(name: string, classes = ""): HTMLElement {
  return el("span", classes ? `k-folk ${classes}` : "k-folk", {}, icon("acorn"), name);
}

let acorn: HTMLCanvasElement | null = null;
export function acornPicture(): HTMLCanvasElement {
  acorn ??= outlined(bitmap(ACORN, ACORN_PAL), INK);
  return acorn;
}

export const leafPicture = (): HTMLCanvasElement => outlined(bitmap(LEAF_MARK, LEAF_PAL), INK);

export const acornScale = (px: number): number => Math.max(1, Math.round(px * 0.6));
