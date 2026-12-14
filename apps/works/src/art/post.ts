import { BARK, CREAM, GOLD, INK, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined, R } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { PASSENGERS } from "../country/passengers.ts";
import { lantern } from "./machines.ts";
import { CLAY, LILAC, PAL } from "./pal.ts";

const SEALS = [
  ["...y...", ".y...y.", "..yYy..", "y.YwY.y", "..yYy..", ".y...y.", "...y..."],
  ["..UUu..", ".UU....", "UwU....", "UwU....", "UUU...u", ".UUUUu.", "..uuu.."],
  ["...w...", "...w...", "wwwwwww", ".cwwwc.", "..www..", ".cw.wc.", ".c...c."],
];

function mailbox(seal: HTMLCanvasElement, i: number): HTMLCanvasElement {
  const colours = [CLAY, WATER, LILAC][i] ?? CLAY;
  const { c, g } = makeCanvas(17, 24);
  R(g, 6, 12, 5, 11, BARK[1]);
  R(g, 7, 16, 2, 6, BARK[3]);
  R(g, 4, 22, 9, 2, BARK[2]);
  R(g, 2, 3, 13, 14, colours[1]);
  R(g, 3, 4, 10, 12, colours[2]);
  R(g, 0, 3, 17, 2, colours[0]);
  R(g, 1, 2, 15, 2, colours[2]);
  R(g, 3, 1, 11, 1, colours[3]);
  R(g, 6, 0, 5, 1, GOLD[1]);
  R(g, 4, 6, 9, 2, INK);
  R(g, 4, 8, 9, 1, GOLD[0]);
  R(g, 4, 9, 9, 8, colours[0]);
  g.drawImage(seal, 5, 9);
  return outlined(c, INK);
}

/** A run's letter. The wax bears the very same mark as its box. */
function letter(seal: HTMLCanvasElement): HTMLCanvasElement {
  const { c, g } = makeCanvas(22, 16);
  R(g, 0, 1, 22, 15, GOLD[0]);
  R(g, 0, 0, 21, 14, CREAM);
  for (let x = 0; x < 21; x++) {
    const d = Math.min(x, 20 - x);
    R(g, x, 12 - Math.round(d * 0.7), 1, 1, GOLD[2]);
    R(g, x, 1 + Math.round(d * 0.7), 1, 2, GOLD[0]);
  }
  R(g, 5, 5, 11, 9, CLAY[0]);
  R(g, 6, 4, 9, 11, CLAY[0]);
  g.drawImage(seal, 7, 6);
  return outlined(c, INK);
}

function garland(lit: boolean): HTMLCanvasElement {
  const { c, g } = makeCanvas(29, 14);
  for (let x = 0; x < 29; x++) {
    const y = Math.round(Math.sin((x * Math.PI) / 28) * 5);
    R(g, x, y, 1, 1, BARK[0]);
    if (x % 9 !== 5) continue;
    if (lit) {
      R(g, x - 2, y + 2, 5, 5, GOLD[0]);
      R(g, x - 1, y + 1, 3, 7, CLAY[1]);
      R(g, x - 1, y + 2, 3, 5, GOLD[2]);
      R(g, x, y + 3, 1, 3, CREAM);
    } else {
      const col = [CLAY[2], WATER[3], GOLD[2]][Math.floor(x / 9) % 3] ?? CREAM;
      for (let d = 0; d < 6; d++) {
        const half = Math.floor((5 - d) / 2);
        R(g, x - half, y + 1 + d, 2 * half + 1, 1, col);
      }
    }
  }
  return outlined(c, INK);
}

function makePostArt() {
  const seals = SEALS.map((s) => bitmap(s, PAL));
  const steps = PASSENGERS.steps.map((s) => outlined(bitmap(s, PAL), INK));

  const letters = seals.map((s) => {
    const { c, g } = makeCanvas(28, 22);
    g.drawImage(letter(s), 0, 0);
    if (steps[0]) g.drawImage(steps[0], 17, 14);
    return c;
  });
  const { c, g } = makeCanvas(5, 8);
  lantern(g, 0, 0, GOLD[2], CREAM);
  return {
    steps,
    letters,
    boxes: seals.map(mailbox),
    lanterns: garland(true),
    flags: garland(false),
    lamp: outlined(c, INK),
    carried: c,
  };
}
const kept: { art?: ReturnType<typeof makePostArt> } = {};
export const postArt = () => (kept.art ??= makePostArt());
