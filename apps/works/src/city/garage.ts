/** The smith's open bay on the ridge road. The tools and yellow pit edges stay as the street grows. */
import { BARK, CREAM, GOLD, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { CLAY, HULL, IRON, spr, type Sprite, STEEL, TEAL } from "../art/pal.ts";
import { bar, boards, lamp, line, planter, pool, roof, windowPane } from "./woodwork.ts";

export function garageFront(age: number): Sprite {
  const { c, g } = makeCanvas(108, 96);
  const late = age >= 2;
  const edge = late ? HULL[2] : BARK[3],
    metal = age === 3 ? TEAL : GOLD[0];
  R(g, 6, 34, 96, 50, INK);
  if (late) {
    R(g, 7, 33, 94, 49, HULL[1]);
    for (let i = 8; i < 100; i += 6) R(g, i, 37, 2, 44, HULL[0]);
  } else boards(g, 7, 33, 94, 48);
  R(g, 6, 79, 96, 5, IRON[1]);
  R(g, 7, 79, 94, 1, STEEL[1]);
  // Raised back roof and clerestory behind the rolling door.
  R(g, 17, 7, 70, 25, INK);
  R(g, 19, 9, 66, 21, HULL[0]);
  for (let i = 21; i < 83; i += 8) {
    R(g, i, 11, 6, 10, late ? TEAL : PAPER[0]);
    R(g, i, 11, 5, 6, late ? HULL[2] : STEEL[1]);
  }
  R(g, 15, 5, 74, 5, INK);
  R(g, 16, 6, 72, 2, STEEL[1]);
  if (late) {
    R(g, 2, 19, 104, 19, INK);
    R(g, 4, 20, 100, 14, HULL[1]);
    for (let i = 5; i < 104; i += 7) R(g, i, 20, 1, 14, STEEL[1]);
    R(g, 3, 33, 102, 2, TEAL);
  } else roof(g, 1, 18, 106, 17, STEEL, 344);
  bar(g, 3, 36, 102, 5);
  R(g, 5, 40, 98, 2, INK);
  windowPane(g, 12, 48, 23, 21, true);
  R(g, 10, 69, 27, 3, INK);
  R(g, 10, 69, 27, 1, edge);
  R(g, 41, 43, 54, 41, INK);
  R(g, 43, 45, 50, 35, "#34222c");
  R(g, 46, 49, 44, 22, "#4d3031");
  R(g, 43, 71, 50, 10, "#6b4c43");
  R(g, 43, 71, 50, 2, "#39262b");
  // A folded door, chain, hanging work light and racks of sockets.
  for (let j = 0; j < 3; j++) {
    R(g, 42, 42 + j * 3, 52, 3, IRON[1]);
    R(g, 43, 42 + j * 3, 50, 2, STEEL[1]);
    R(g, 44, 42 + j * 3, 48, 1, STEEL[2]);
  }
  for (let y = 52; y < 65; y += 3) R(g, 46, y, 2, 2, PAPER[0]);
  R(g, 65, 51, 2, 5, INK);
  R(g, 61, 55, 10, 4, IRON[1]);
  R(g, 61, 58, 10, 2, CREAM);
  R(g, 50, 63, 33, 2, BARK[0]);
  for (let i = 0; i < 5; i++) {
    R(g, 51 + i * 3, 58 + (i % 3), 2, 5 - (i % 3), STEEL[2]);
    R(g, 51 + i * 3, 58 + (i % 3), 2, 1, CREAM);
  }
  R(g, 51, 67, 16, 8, INK);
  R(g, 52, 66, 14, 8, CLAY[1]);
  R(g, 52, 65, 14, 2, CLAY[2]);
  for (let i = 68; i < 74; i += 2) R(g, 56, i, 6, 1, HULL[3]);
  for (let y = 70; y >= 61; y -= 4) {
    ell(g, 83, y, 8, 4, INK);
    ell(g, 83, y - 1, 8, 3, IRON[2]);
    ell(g, 83, y - 2, 5, 2, IRON[4]);
    ell(g, 83, y - 2, 4, 1, INK);
  }
  pool(g, 66, 62, 20);
  for (const x of [39, 95]) {
    R(g, x - 2, 42, 5, 42, INK);
    R(g, x - 1, 42, 3, 41, edge);
    for (let j = 68; j < 81; j += 6) line(g, x - 1, j + 2, x + 1, j, metal, 2);
  }
  for (const x of [54, 79]) {
    R(g, x, 77, 5, 11, IRON[0]);
    R(g, x + 1, 77, 3, 10, STEEL[1]);
  }
  // Painted steel badge. A spanner reads from across the junction.
  ell(g, 24, 30, 15, 14, INK);
  ell(g, 24, 30, 14, 13, metal);
  ell(g, 24, 30, 12, 11, late ? HULL[0] : "#653230");
  line(g, 17, 36, 27, 26, PAPER[1], 3);
  ell(g, 18, 37, 2, 2, CREAM);
  R(g, 18, 37, 1, 1, BARK[1]);
  ell(g, 28, 26, 4, 4, CREAM);
  R(g, 28, 22, 5, 5, late ? HULL[0] : "#653230");
  line(g, 18, 35, 27, 26, CREAM);
  lamp(g, 40, 48);
  lamp(g, 96, 48);
  planter(g, 5, 78, 14);
  return spr(c, 54, 84);
}
