import type { Joined } from "@sequoia-leaf/factory";
import { BARK, CREAM, GOLD, INK, STONE } from "@sequoia-leaf/kit/palette.ts";
import { R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import type { KindPage } from "../kinds/kind.ts";
import { TILE } from "./belts.ts";
import { planks } from "./machines.ts";

const roofs = new WeakMap<KindPage, Map<number, HTMLCanvasElement>>();
const square = () => 0;

export function joinedRoof(page: KindPage, group: Joined, x: number, y: number): HTMLCanvasElement {
  let tiles = roofs.get(page);
  if (!tiles) roofs.set(page, (tiles = new Map()));
  const left = x === 0;
  const right = x === group.w - 1;
  const back = y === 0;
  const front = y === group.h - 1;
  const vertical = group.h > group.w;
  const offset = vertical ? group.w * 8 - x * TILE : group.h * 8 - y * TILE - 3;
  const ridge = Math.max(-2, Math.min(18, offset));
  const phase = x % 3;
  const key =
    (ridge + 2) * 128 +
    (vertical ? 64 : 0) +
    phase * 16 +
    (left ? 1 : 0) +
    (right ? 2 : 0) +
    (back ? 4 : 0) +
    (front ? 8 : 0);
  const known = tiles.get(key);
  if (known) return known;
  const { c, g } = makeCanvas(TILE, TILE);
  const [tile, shade] = page.map ?? [STONE[2], STONE[0]];
  const trim = page.dot ?? GOLD[1];
  const eave = front ? 10 : TILE;
  shingles(g, -6 - phase * TILE, 0, 60, TILE, square, [shade, STONE[1], tile, STONE[3]], 16);
  g.fillStyle = INK;
  g.globalAlpha = 0.3;
  if (vertical) g.fillRect(ridge, 0, TILE - ridge, TILE);
  else g.fillRect(0, 0, TILE, ridge);
  g.globalAlpha = 1;
  if (vertical) {
    R(g, ridge - 2, 0, 4, TILE, INK);
    R(g, ridge - 1, 0, 2, TILE, BARK[2]);
    R(g, ridge - 1, 0, 1, TILE, trim);
  } else {
    R(g, 0, ridge - 1, TILE, 4, INK);
    R(g, 0, ridge, TILE, 2, BARK[2]);
    R(g, 0, ridge, TILE, 1, trim);
  }
  if (front) {
    R(g, 0, eave - 1, TILE, 7, INK);
    R(g, 0, eave - 1, TILE, 1, BARK[3]);
    planks(g, 0, eave + 1, TILE, 4, phase);
    for (const start of [2, 10]) {
      R(g, start, 11, 5, 4, BARK[0]);
      R(g, start + 1, 11, 3, 3, trim);
      R(g, start + 1, 12, 3, 1, CREAM);
      R(g, start + 2, 11, 1, 3, BARK[1]);
    }
  }
  if (back) {
    R(g, 0, 0, TILE, 1, INK);
    R(g, 0, 1, TILE, 1, STONE[3]);
  }
  if (left) {
    R(g, 0, 0, 1, TILE, INK);
    R(g, 1, Number(back), 1, eave - Number(back), BARK[3]);
  }
  if (right) {
    R(g, 15, 0, 1, TILE, INK);
    R(g, 14, Number(back), 1, eave - Number(back), BARK[1]);
  }
  tiles.set(key, c);
  return c;
}
