import { CORAL, CREAM, GOLD, INK } from "./palette.ts";
import { bitmap, outlined } from "./pix.ts";

export const EMOTES = ["wave", "cheer", "laugh", "heart"] as const;
export type Emote = (typeof EMOTES)[number];

export const isEmote = (v: string): v is Emote => EMOTES.some((e) => e === v);

export const EMOTE_ART: Readonly<Record<Emote, readonly string[]>> = {
  wave: [
    "....w.w.w...",
    "....w.w.w.w.",
    "....w.w.w.w.",
    "....wwwwwww.",
    "ww..wwwwwww.",
    ".ww.wwwwwww.",
    "..wwwwwwwww.",
    "...wwwwwwww.",
    "....wwwwww..",
    ".....wwww...",
  ],
  cheer: [
    ".....y.....",
    "..y..y..y..",
    "...y.Y.y...",
    "....YYY....",
    "yyyYYwYYyyy",
    "....YYY....",
    "...y.Y.y...",
    "..y..y..y..",
    ".....y.....",
  ],
  laugh: [
    "...yyyyy...",
    ".yyYYYYYyy.",
    ".yYYYYYYYy.",
    "yYYkYYYkYYy",
    "yYkYkYkYkYy",
    "yYYYYYYYYYy",
    "yYkkkkkkkYy",
    "yYYkwrwkYYy",
    ".yYYkkkYYy.",
    ".yyYYYYYyy.",
    "...yyyyy...",
  ],
  heart: [
    ".rr...rr..",
    "rwrr.rrrr.",
    "rwrrrrrrr.",
    "rrrrrrrrr.",
    "rrrrrrrrr.",
    ".rrrrrrr..",
    "..rrrrr...",
    "...rrr....",
    "....r.....",
  ],
};

export const EMOTE_PAL: Readonly<Record<string, string>> = {
  k: INK,
  w: CREAM,
  y: GOLD[1],
  Y: GOLD[2],
  r: CORAL,
};

const pictures = new Map<Emote, HTMLCanvasElement>();
export function emotePicture(e: Emote): HTMLCanvasElement {
  let p = pictures.get(e);
  if (!p) {
    p = outlined(bitmap(EMOTE_ART[e], EMOTE_PAL), INK);
    pictures.set(e, p);
  }
  return p;
}
