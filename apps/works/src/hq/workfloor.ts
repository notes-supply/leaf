/** A furnished room rests on one static layer of boards, stone and windows. */
import { type Building, FITTINGS, SHELLS } from "@sequoia-leaf/core/interiors.ts";
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, pick, rng } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { glow } from "../art/glow.ts";
import { backdrop, FOOT, SIDE, TOP } from "../interiors/floor.ts";
import { doors } from "./doors.ts";
import { centre, paint } from "./furniture.ts";
import { canopy, flagstones } from "./glass.ts";
import { pendant } from "./lamp.ts";
import { loft, rafter, windows } from "./loft.ts";

const oak = ["#975038", "#a0573c", "#ad6142", "#995035", "#b0623a", "#a95c3d"] as const;

function boards(g: Ctx, width: number, height: number, random: () => number) {
  R(g, 0, 0, width, height, "#6b3533");
  for (let y = 0; y < height; y += 8) {
    for (let x = -Math.floor(random() * 40); x < width;) {
      const w = Math.floor(random() * 32) + 32;
      R(g, x, y, w - 1, 7, pick(oak, random()));
      R(g, x, y, w - 1, 1, "#f7a05665");
      R(g, x, y + 6, w - 1, 1, "#7439346b");
      for (let i = 0; i < 4; i++) {
        const a = x + Math.floor(random() * (w - 14));
        const b = y + 1 + Math.floor(random() * 5);
        R(g, a, b, 3 + Math.floor(random() * 10), 1, i % 2 ? "#73333042" : "#df925a66");
      }
      if (random() > 0.75) {
        R(g, x + 12, y + 3, 10, 2, "#7b3b334e");
        R(g, x + 15, y + 3, 4, 1, "#7036339c");
      }
      for (const a of [2, w - 3]) R(g, x + a, y + 4, 1, 1, "#743532");
      x += w;
    }
  }
}

function diamond(g: Ctx, x: number, y: number, r: number, colour: string) {
  for (let i = -r; i <= r; i++) {
    const half = r - Math.abs(i);
    R(g, x - half, y + i, 2 * half + 1, 1, colour);
  }
}

/** A worn woven rug with brass-thread trim. The pattern falls away towards the work. */
function rug(g: Ctx, mid: number, height: number, random: () => number) {
  const x = mid - 96,
    y = 19,
    w = 192,
    h = Math.min(196, height - 38);
  R(g, x - 1, y + 2, w + 3, h + 1, "#612a2e8c");
  for (const side of [x - 3, x + w - 1])
    for (let j = y + 2; j < y + h; j += 3) R(g, side, j, 4, 2, random() < 0.2 ? "#955c3e" : "#d89c5f");
  for (const [a, col] of [
    [0, "#3d2334"],
    [1, "#c78748"],
    [2, "#203347"],
    [4, "#754044"],
    [5, "#a85c49"],
    [10, "#263240"],
    [11, "#ce8951"],
    [12, "#1c343e"],
    [14, "#25434d"],
    [16, "#31525b"],
  ] as const)
    R(g, x + a, y + a, w - 2 * a, h - 2 * a, col);
  for (const side of [x + 7, x + w - 8]) {
    for (let j = y + 15; j < y + h - 10; j += 8) diamond(g, side, j, 2, "#dd9e5d");
    for (const edge of [y + 7, y + h - 8]) {
      diamond(g, side, edge, 6, "#472533");
      diamond(g, side, edge, 5, "#e29c5d");
      diamond(g, side, edge, 3, "#224149");
      diamond(g, side, edge, 1, GOLD[1]);
    }
  }
  for (const edge of [y + 7, y + h - 8]) for (let i = x + 15; i < x + w - 13; i += 8) diamond(g, i, edge, 2, "#dd9e5d");
  for (const side of [-1, 1])
    for (const edge of [y + 18, y + h - 19]) {
      const inward = edge < y + h / 2 ? 1 : -1;
      for (let j = 0; j < 20; j++) {
        const a = mid + (77 - j) * side;
        const b = edge + inward * (19 - j);
        R(g, a, b, 2, 2, "#56807b");
        if (j % 5 === 0) diamond(g, a, b, 2, "#d29a5b");
      }
      diamond(g, mid + 71 * side, edge + 6 * inward, 6, "#203442");
      diamond(g, mid + 71 * side, edge + 6 * inward, 4, "#bd8250");
      diamond(g, mid + 71 * side, edge + 6 * inward, 3, "#97463c");
      diamond(g, mid + 71 * side, edge + 6 * inward, 1, GOLD[1]);
    }
  for (let i = 0; i < 850; i++)
    R(
      g,
      x + 16 + Math.floor(random() * (w - 35)),
      y + 16 + Math.floor(random() * (h - 32)),
      1 + (i % 3),
      1,
      i % 2 ? "#f8d2810c" : "#18193617",
    );
}

function wing(g: Ctx, width: number, h: number, left: boolean) {
  g.save();
  if (left) g.scale(-1, 1);
  else g.translate(width, 0);
  R(g, 0, -86, SIDE, h + 96, "#1b1423");
  for (let y = -62; y < h; y += 80) {
    for (let i = 0; i < 8; i++) {
      R(g, 8 + i * 7, y + 6, 5, 39, "#291727");
      R(g, 9 + i * 7, y + 6, 3, 38, "#362033");
    }
    R(g, 7, y + 35, 79, 3, "#4c2b36");
  }
  for (const x of [18, 30, 75]) {
    R(g, x, -84, 9, h + 92, "#281629");
    R(g, x + 1, -84, 6, h + 92, "#7d3b39");
    R(g, x + 2, -84, 2, h + 92, "#b3603e");
    for (let y = -57; y < h; y += 55) {
      R(g, x - 1, y, 11, 7, INK);
      R(g, x, y + 1, 9, 4, "#5d4c57");
      R(g, x + 2, y + 1, 3, 4, "#857279");
    }
  }
  const shade = g.createLinearGradient(0, 0, SIDE, 0);
  shade.addColorStop(0, "#100e1d20");
  shade.addColorStop(0.9, "#120e1c");
  g.fillStyle = shade;
  g.fillRect(0, -TOP, SIDE, h + TOP + FOOT);
  rafter(g, 4, -84, h + 94);
  for (let y = 25; y < h; y += 96) {
    R(g, 9, y, 23, 8, INK);
    R(g, 9, y, 22, 5, "#8d4133");
    R(g, 9, y, 22, 1, "#bd703e");
    R(g, 9, y + 2, 15, 2, "#793634");
    g.save();
    g.beginPath();
    g.rect(-20, y + 3, 78, 60);
    g.clip();
    pendant(g, 25, y + 25);
    g.restore();
  }
  g.restore();
}

function stair(g: Ctx, mid: number, h: number) {
  R(g, mid - 19, h - 41, 38, 42, "#792d38");
  for (const x of [mid - 18, mid + 15]) {
    R(g, x, h - 41, 3, 42, "#c7783e");
    R(g, x + 1, h - 40, 1, 41, GOLD[2]);
    R(g, x - 3, h, 9, 16, INK);
    R(g, x - 2, h + 1, 7, 9, "#914b35");
    R(g, x - 2, h + 1, 7, 3, GOLD[1]);
  }
  R(g, mid - 16, h, 32, 24, INK);
  for (let i = 0; i < 5; i++) {
    R(g, mid - 14, h + i * 4, 28, 4, i < 2 ? GOLD[0] : "#864236");
    R(g, mid - 14, h + i * 4, 28, 1, i === 0 ? CREAM : GOLD[1]);
    R(g, mid - i, h - 17 - i, i * 2 + 1, 1, GOLD[2]);
  }
  glow(g, mid, h + 8, 36, "#ffbd4c8c");
}

/** Afternoon light through the same arches and crosspieces drawn in the wall. */
function sunshine(g: Ctx, mid: number) {
  for (let y = 16; y < 112; y++) {
    const x = mid + Math.round(0.32 * y);
    const v = Math.floor(y / 1.75);
    if ([19, 31, 48].some((k) => v === k || v === k + 1)) continue;
    const edge = Math.round(Math.sqrt(484 - Math.max(0, v - 42) ** 2));
    for (const a of [-28, -14, 0, 14]) {
      const left = Math.max(a + 1, -edge),
        right = Math.min(a + 13, edge);
      if (right > left) R(g, x + left, y, right - left, 1, "#ffd06530");
    }
  }
  glow(g, mid + 14, 38, 78, "#ffc0653b");
}

export function workfloor(building: Building, at: number, seed: number) {
  const room = building.rooms[at];
  if (!room) throw new Error("Missing floor");
  const { kind } = room;
  const { w, h } = SHELLS[kind];
  const width = w * TILE,
    height = h * TILE,
    mid = width / 2;
  const { c, g } = backdrop(w, h),
    random = rng(seed);
  R(g, -6, height, width + 12, 9, INK);
  R(g, 0, height, width, 6, "#683133");
  R(g, 0, height, width, 2, "#b0623a");
  for (let x = 6; x < width; x += 16) R(g, x, height + 1, 2, 2, GOLD[0]);
  g.save();
  g.beginPath();
  g.rect(0, 0, width, height);
  g.clip();
  if (kind === "glasshouse") flagstones(g, width, height, seed);
  else {
    boards(g, width, height, random);
    if (kind === "hall" || kind === "archive" || kind === "lounge") rug(g, mid, height, random);
    if (kind === "archive") R(g, 0, 0, width, height, "#28133236");
    if (kind === "studio") R(g, 0, 0, width, height, "#ffca7c1f");
  }
  for (const piece of room.items)
    if (FITTINGS[piece.kind].flat) {
      const { x, y } = centre(piece);
      paint(g, piece, x, y, 0);
    }
  const shade = g.createLinearGradient(0, 0, width, 0);
  shade.addColorStop(0, "#140e1da0");
  shade.addColorStop(0.13, "#16091d0a");
  shade.addColorStop(0.82, "#16091d05");
  shade.addColorStop(1, "#140e1da0");
  g.fillStyle = shade;
  g.fillRect(0, 0, width, height);
  for (let j = 0; j < 12; j++) R(g, 0, j, width, 1, j < 4 ? "#1b0c206c" : "#210f1c29");
  if (kind === "kitchen" || kind === "lounge") glow(g, mid, -10, 86, "#ff7b3286");
  if (kind !== "glasshouse") for (const x of windows(kind, width)) sunshine(g, x);
  g.restore();
  if (kind === "glasshouse") canopy(g, width, height, room, seed);
  else loft(g, width, kind, seed);
  doors(g, building, at, room);
  wing(g, width, height, true);
  wing(g, width, height, false);
  stair(g, mid + TILE / 2, height);
  return c;
}
