/** The same assembler with the hall cut away. Its upper ram and the two
 * jaws move over the work, leaving the belt ports in their usual places. */
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { glow } from "./clockwork.ts";
import { gear } from "./machines.ts";
import { copper, hazard, plate, steel } from "./steel.ts";

const cache = new Map<number, HTMLCanvasElement>();
export function jig(grade: number, step: number) {
  const key = grade * 10 + step;
  const cached = cache.get(key);
  if (cached) return cached;
  const { c, g } = makeCanvas(48, 48);
  const ram = [0, 0, 1, 3, 7, 10, 7, 3, 1][step] ?? 0;
  const working = step !== 0;
  R(g, 3, 6, 42, 38, INK);
  R(g, 1, 10, 46, 26, INK);
  for (const sign of [-1, 1]) {
    g.save();
    g.translate(24, 0);
    g.scale(sign, 1);
    plate(g, 12, 4, 10, 39, copper);
    R(g, 14, 9, 5, 28, steel[0]);
    R(g, 15, 9, 3, 28, steel[4]);
    R(g, 16, 9, 1, 28, steel[5]);
    plate(g, 12, 27, 9, 9);
    gear(g, 13, 12, 7, 10, (sign * step) / 8, GOLD[1], copper[3]);
    ell(g, 13, 12, 3, 3, copper[1]);
    R(g, 12, 11, 2, 2, CREAM);
    const jaw = 9 - Math.round(ram / 3);
    plate(g, jaw, 25, 11, 8, copper);
    R(g, jaw, 25, 2, 7, GOLD[2]);
    g.restore();
  }
  plate(g, 10, 1, 28, 7);
  hazard(g, 16, 3, 2);
  R(g, 19, 7, 10, 6 + ram, steel[1]);
  R(g, 21, 7, 6, 6 + ram, steel[4]);
  R(g, 22, 7, 2, 6 + ram, steel[5]);
  plate(g, 15, 11 + ram, 18, 8, copper);
  R(g, 19, 17 + ram, 10, 2, steel[5]);
  R(g, 21, 19 + ram, 6, 2, working ? GOLD[2] : steel[3]);
  plate(g, 8, 32, 32, 7);
  R(g, 16, 32, 16, 2, working ? "#ffac52" : steel[4]);
  plate(g, 1, 37, 46, 10, copper);
  R(g, 10, 39, 28, 5, steel[0]);
  for (let i = 0; i < 7; i++) R(g, 11 + i * 4, 40, 2, 3, i < grade ? (working ? "#92ffe4" : GOLD[1]) : steel[2]);
  if (working) glow(g, 24, 29, 15, ram > 6 ? "#ffae309a" : "#ff8b3344");
  if (ram > 6)
    for (let i = 0; i < 8; i++) {
      const a = step + i * 2.7;
      R(g, 24 + Math.round(Math.cos(a) * 11), 30 - Math.abs(Math.round(Math.sin(a) * 8)), 2, 1, CREAM);
    }
  cache.set(key, c);
  return c;
}
