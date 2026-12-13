/** Portal positions drive drawing, walking, pointer hits and the room picker. */
import {
  type Building,
  type Door,
  doorsOf,
  type Room,
  SHELLS,
  threshold,
  through,
  type Tile,
} from "@sequoia-leaf/core/interiors.ts";
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { glow } from "../art/glow.ts";
import { leaves, shelf } from "./loft.ts";

export function doorAt(building: Building, at: number, p: Tile): Door | "out" | undefined {
  const room = building.rooms[at];
  if (!room) return;
  const { h, w } = SHELLS[room.kind];
  if (p.y >= h - 1 && p.y < h + 2 && Math.abs(p.x - w / 2) <= 1) return "out";
  if (p.y < -3 || p.y > 0) return;
  return doorsOf(building, at).find((d) => Math.abs(p.x - threshold(room.kind, d).x) <= 1);
}

function latch(g: Ctx, x: number) {
  ell(g, x, -24, 5, 6, INK);
  ell(g, x, -24, 4, 5, GOLD[1]);
  R(g, x - 2, -26, 5, 6, "#672f30");
  R(g, x - 7, -23, 15, 12, INK);
  R(g, x - 6, -22, 13, 9, GOLD[0]);
  R(g, x - 6, -22, 13, 6, GOLD[1]);
  R(g, x - 6, -22, 13, 1, GOLD[2]);
  R(g, x - 1, -20, 3, 3, INK);
  R(g, x, -19, 1, 4, INK);
  R(g, x - 2, -28, 3, 1, CREAM);
}

function glimpse(g: Ctx, x: number, dest: Room) {
  const green = dest.kind === "glasshouse";
  const warm = dest.kind === "kitchen" || dest.kind === "lounge";
  const col = green ? "#8ae6b9" : warm ? "#ffab52" : "#ffc56d";
  R(g, x - 13, -32, 26, 32, green ? "#173542" : "#352136");
  for (let i = 0; i < 5; i++) {
    R(g, x - 12 + i * 4, -30, 3, 23, green ? "#2d5654" : "#673140");
  }
  if (green) {
    R(g, x - 7, -32, 16, 19, dest.damage.length ? "#578490" : "#c7ee9b");
    R(g, x - 1, -32, 2, 19, "#31545b");
    R(g, x - 7, -24, 16, 2, "#31545b");
    leaves(g, x + 8, -35, 25, 391);
    leaves(g, x - 8, -21, 14, 592);
  } else {
    shelf(g, x - 6, -16, 18, x);
    R(g, x - 7, -33, 1, 11, INK);
    R(g, x - 9, -23, 5, 4, CREAM);
  }
  for (let i = 0; i < 4; i++) {
    R(g, x - 8 - i, -8 + i * 2, 16 + i * 2, 2, i % 2 ? "#693740" : "#ae6843");
    R(g, x - 4 - i, -8 + i * 2, 8 + i * 2, 2, col + "70");
  }
  glow(g, x, -13, 27, col + (dest.damage.length ? "36" : "68"));
  for (let j = 0; j < 20; j++) R(g, x - 12 + Math.floor(j * 0.23), j, 24, 1, col + (j < 8 ? "2a" : "14"));
}

function portal(g: Ctx, x: number, dest: Room | undefined) {
  // For an unbuilt wing leave the brick visible behind the architect's drawing.
  if (!dest) {
    for (const a of [-14, 12]) R(g, x + a, -36, 2, 36, "#f2af6070");
    for (let i = 0; i < 6; i++) R(g, x - 14 + 5 * i, -36, 3, 2, GOLD[0]);
    R(g, x - 10, -30, 21, 24, INK);
    R(g, x - 9, -29, 19, 21, "#315570");
    R(g, x - 7, -27, 15, 17, "#77b6bf");
    R(g, x - 6, -26, 13, 15, "#346178");
    for (const a of [-5, 5]) R(g, x + a, -25, 1, 11, "#afe1d1");
    for (const y of [-25, -15]) R(g, x - 5, y, 11, 1, "#afe1d1");
    R(g, x - 1, -24, 1, 7, "#afe1d1");
    R(g, x - 4, -20, 6, 1, "#afe1d1");
    R(g, x + 3, -18, 8, 7, "#16394d");
    R(g, x + 6, -18, 2, 7, "#cbffef");
    R(g, x + 4, -16, 6, 2, "#cbffef");
    for (const y of [-30, -9]) {
      R(g, x - 12, y, 25, 4, INK);
      R(g, x - 11, y + 1, 23, 2, "#dea45c");
      R(g, x - 11, y + 1, 23, 1, "#ffe4a8");
    }
    return;
  }
  for (const [radius, colour] of [
    [19, INK],
    [17, "#9f4f33"],
    [15, "#d68a43"],
    [14, INK],
  ] as const) {
    ell(g, x, -28, radius, radius, colour);
    R(g, x - radius, -29, 2 * radius + 1, 29, colour);
  }
  if (dest.shut) {
    for (let i = -12; i <= 12; i++) {
      const top = -27 - Math.round(Math.sqrt(156 - i * i));
      R(g, x + i, top, 1, -top, i % 4 === 0 ? "#552436" : i % 4 === 1 ? "#ba5936" : "#934238");
    }
    for (const a of [-12, 4])
      for (const y of [-29, -7]) {
        R(g, x + a, y, 9, 4, INK);
        R(g, x + a, y, 8, 2, "#946759");
        R(g, x + a + 2, y, 1, 1, GOLD[1]);
      }
    latch(g, x);
  } else glimpse(g, x, dest);
  for (const a of [-18, 14]) {
    R(g, x + a, -29, 5, 29, "#6e3433");
    R(g, x + a + 1, -28, 2, 26, "#aa5431");
    R(g, x + a, -29, 1, 28, "#d68a43");
    for (const y of [-31, -6]) {
      R(g, x + a - 1, y, 7, 5, INK);
      R(g, x + a, y + 1, 5, 2, GOLD[0]);
      R(g, x + a, y + 1, 5, 1, GOLD[1]);
    }
  }
  R(g, x - 4, -47, 9, 9, INK);
  R(g, x - 3, -46, 7, 7, GOLD[0]);
  R(g, x - 2, -45, 5, 4, GOLD[2]);
  R(g, x - 14, -2, 28, 2, GOLD[0]);
  R(g, x - 14, -2, 28, 1, GOLD[1]);
  if (dest.damage.length) {
    leaves(g, x - 16, -38, 22, 17);
    leaves(g, x + 16, -39, 12, 93);
  }
}

export function doors(g: Ctx, building: Building, at: number, room: Room) {
  for (const d of doorsOf(building, at)) {
    const x = (threshold(room.kind, d).x + 0.5) * TILE;
    portal(g, x, building.rooms[through(building, at, d)]);
  }
}
