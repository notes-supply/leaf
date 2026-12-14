/** The latest town kite, painted only when its name or square comes into view.
 * The board keeps that kite through polls and lets it go on the next change of silk. */
import { BARK, CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined, R } from "@sequoia-leaf/kit/pix.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas, must } from "@sequoia-leaf/kit/util.ts";

import type { Kite } from "../country/kites.ts";
import { BOARD, SIGN_WORDS_AT, signBoard } from "./gate-sign.ts";
import { PAL } from "./pal.ts";
import { dye, silk } from "./silk.ts";

const TAILS = {
  Paper: ["YwwwwwY", "wowwwow", "wwrrrww", "wwrRrww", "YaaaaaY"],
  Brass: ["..YY...", "oYYYY.o", "Yy..oyy", ".o..yy.", ".yoyyy.", "y.yyo.y", "...oy.."],
  Glass: ["...w...", "..wWU..", ".wWUUm.", "wWUUuum", ".UUuum.", "..uum..", "...m..."],
};
const spool = [
  "....YY....",
  "..oonnno..",
  ".ynnnnnno.",
  ".BBcccaBB.",
  ".NywwwaNB.",
  ".NnwwwaNB.",
  ".BBcccaBB.",
  "..oooooo..",
  "....BB....",
  "..nnBBnn..",
  ".BBBBBBBB.",
];

export function trinket(kite: Kite) {
  return outlined(bitmap(TAILS[kite.tail], PAL), INK);
}

const signs = new WeakMap<Kite, HTMLCanvasElement>();
export function kiteSign(name: string, kite: Kite) {
  const kept = signs.get(kite);
  if (kept) return kept;
  const sail = silk(kite);
  const w = widthOf(must(sail.getContext("2d")), name) + 32;
  const up = 9;
  const { c, g } = makeCanvas(w, up + BOARD);
  signBoard(g, w, up);
  write(g, name, 28, up + SIGN_WORDS_AT, { px: 1, colour: INK, shadow: false });
  const s = Math.min(24 / sail.width, 19 / sail.height);
  const h = Math.round(s * sail.height);
  R(g, 14, 11, 1, 10, BARK[1]);
  g.drawImage(sail, 14 - Math.round((sail.width * s) / 2), 19 - h, Math.round(sail.width * s), h);
  g.drawImage(trinket(kite), 11, 15, 7, 7);
  const sign = outlined(c, INK);
  signs.set(kite, sign);
  return sign;
}

/** Twin streamers curl away in the breeze. The little ornaments take the wind
 * differently from the line going back to the reel. */
export function streamers(
  g: Ctx,
  kite: Kite,
  pin: HTMLCanvasElement,
  x: number,
  y: number,
  phase: number,
  short = false,
) {
  const { cloth, thread, accent } = dye(kite);
  for (const side of [-1, 1]) {
    const windward = side < 0 ? thread : thread >>> 5;
    const length = short ? 16 + (windward % 3) : 20 + (windward % 7);
    for (let i = 0; i < length; i++) {
      const wind = Math.sin(i / 5 + phase + side) * i * 0.26;
      // On the print the tails spread from the spine, inside every cut of cloth.
      const spread = short ? Math.min(7, i * 0.7) : 7;
      const at = x + Math.round((spread + 0.28 * i) * side + wind);
      R(g, at - 1, y + i, 4, 1, i % 8 < 2 ? GOLD[0] : cloth[0]);
      R(g, at, y + i, 2, 1, i % 8 < 2 ? CREAM : side < 0 ? cloth[3] : accent);
    }
    const tip = length - 1;
    const dx = (7 + 0.28 * tip) * side + Math.sin(tip / 5 + phase + side) * tip * 0.26;
    g.drawImage(pin, x + Math.round(dx) - 4, y + tip - 2);
  }
}

const frames = new WeakMap<Kite, HTMLCanvasElement[]>();
const poses = 8;
export function townFlight(kite: Kite, t: number) {
  let set = frames.get(kite);
  if (!set) {
    set = [];
    frames.set(kite, set);
  }
  const i = Math.floor(t * 4 + kite.town) % poses;
  const kept = set[i];
  if (kept) return kept;
  const phase = i * ((Math.PI * 2) / poses);
  const { c, g } = makeCanvas(58, 108);
  const x = 29 + Math.round(Math.sin(phase) * 3);
  const y = 19 + Math.round(Math.cos(phase) * 2);
  const sail = silk(kite);
  const reel = outlined(bitmap(spool, PAL), INK);
  const end = c.height - 7;
  for (let h = y; h < end; h++) {
    const d = (h - y) / (end - y);
    const at = Math.round(x + (29 - x) * d + Math.sin(Math.PI * d) * (4 + 2 * Math.sin(phase)));
    R(g, at, h, 2, 1, BARK[1]);
    R(g, at, h, 1, 1, GOLD[2]);
  }
  streamers(g, kite, trinket(kite), x, y + 1, phase);
  g.drawImage(sail, x - Math.floor(sail.width / 2), y - Math.floor(sail.height / 2));
  g.drawImage(reel, 23, c.height - reel.height);
  set[i] = c;
  return c;
}
