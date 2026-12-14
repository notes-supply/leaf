/** The view from the kite reel. The last row of stars can reach down to y=85.
 * Keep the lights below it and the high points between columns. */
import { BARK, EARTH, GOLD, GREEN, INK, PAPER, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, flipped, R, rgb } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Town } from "@sequoia-leaf/world";

import { PAL } from "./pal.ts";
import { landmark } from "./stamps.ts";

export const W = 160;
export const H = 104;
// The puzzle looks slightly higher than the print to clear the last row of stars.
export const LIFT = 5;

// One set of inks for every print. Water blue in the shadows, a little more
// of the paper through each layer of mist between the town and the hills.
function wash(a: string, b: string, part: number) {
  const [r, g, blue] = rgb(a);
  const [r2, g2, blue2] = rgb(b);
  const tint = (i: number, j: number) => Math.round(i + (j - i) * part);
  return `rgb(${tint(r, r2)},${tint(g, g2)},${tint(blue, blue2)})`;
}

const blue = wash(WATER[0], SKY[0], 0.32);
const cloud = wash(WATER[0], PAPER[1], 0.12);
const mist = wash(WATER[1], PAPER[1], 0.31);
const sun = wash(WATER[1], PAPER[0], 0.75);
const hill = wash(WATER[1], GREEN[0], 0.38);
const wood = wash(WATER[0], GREEN[0], 0.52);
const pine = wash(INK, GREEN[0], 0.52);
const slate = wash(INK, WATER[0], 0.55);

/** A cut paper edge, one height every 10 pixels. */
function ridge(g: Ctx, colour: string, heights: number[]) {
  heights.forEach((y, i) => {
    const next = heights[i + 1];
    if (next === undefined) return;
    for (let x = 0; x < 10; x++) {
      const top = y + Math.round(((next - y) * x) / 10);
      R(g, 10 * i + x, top, 1, H - top, colour);
    }
  });
}

function dusk(g: Ctx, town: Town) {
  const high = town.kind === "hills";
  const water = town.kind === "harbour" || town.kind === "crossing";
  // Long banks slide in from the sea. Inland, a strip of light along
  // the top of the ridge. The puzzle's stars are the only ones in the sky.
  ridge(
    g,
    cloud,
    water
      ? [29, 29, 30, 30, 32, 31, 34, 36, 37, 37, 36, 36, 35, 34, 31, 30, 30]
      : [39, 38, 38, 36, 32, 32, 32, 34, 35, 35, 38, 39, 39, 39, 40, 41, 41],
  );
  ridge(
    g,
    mist,
    high
      ? [44, 44, 46, 46, 48, 50, 51, 51, 50, 50, 47, 45, 43, 43, 42, 42, 41]
      : [47, 46, 46, 46, 47, 47, 47, 48, 47, 47, 49, 51, 52, 52, 49, 48, 48],
  );
  // Use the same wind for the low cloud and its shadow.
  const wind = 7 * (town.id % 5) - 16;
  for (const [x, y, w] of [
    [-18, 58, 38],
    [6, 55, 24],
    [14, 53, 10],
    [21, 57, 48],
    [45, 59, 37],
    [89, 58, 39],
    [102, 57, 26],
    [116, 55, 40],
    [129, 54, 51],
    [140, 58, 55],
  ] as const) {
    R(g, x + wind, y, w, 2, cloud);
    R(g, x + wind + 3, y + 2, w - 3, 1, sun);
  }
  R(g, 0, 66, W, 20, sun);
  R(g, 21 + wind, 65, 50, 1, sun);
  R(g, 69 + wind, 64, 42, 2, sun);
  R(g, 108 + wind, 63, 24, 1, sun);
  R(g, 53 + wind, 70, 53, 1, PAPER[0]);
  R(g, 105 + wind, 69, 23, 1, PAPER[0]);
  ridge(
    g,
    hill,
    high
      ? [70, 69, 66, 64, 62, 63, 69, 76, 77, 74, 71, 69, 67, 65, 66, 69, 71]
      : water
        ? [67, 68, 72, 76, 79, 80, 81, 82, 82, 80, 77, 71, 70, 72, 70, 66, 66]
        : [74, 73, 71, 72, 71, 69, 68, 70, 74, 76, 74, 73, 72, 73, 71, 69, 68],
  );
  ridge(
    g,
    wood,
    water
      ? [77, 78, 81, 82, 84, 86, 87, 87, 86, 85, 84, 82, 81, 79, 78, 76, 76]
      : [77, 79, 81, 82, 82, 80, 79, 80, 82, 83, 83, 82, 81, 80, 79, 77, 76],
  );
  for (const [x, y, size] of [
    [0, 80, 18],
    [6, 81, 12],
    [11, 82, 9],
    [22, 83, 6],
    [27, 84, 9],
    [31, 84, 16],
    [37, 84, 10],
    [44, 85, 6],
    [98, 87, 5],
    [102, 86, 7],
    [119, 82, 6],
    [132, 80, 9],
    [137, 80, 8],
    [150, 78, 9],
    [156, 78, 14],
    [160, 78, 10],
  ] as const) {
    for (let j = 0; j < size; j++) {
      const half = Math.floor((j + (j % 4)) / 4);
      R(g, x - half, y - size + j, half * 2 + 1, 1, wood);
    }
  }
}

function cottage(g: Ctx, x: number, y: number, roof: string, light: boolean) {
  R(g, x, y - 6, 14, 7, INK);
  R(g, x + 1, y - 5, 6, 6, BARK[1]);
  R(g, x + 10, y - 12, 2, 6, INK);
  R(g, x + 9, y - 12, 4, 1, INK);
  for (let i = 0; i < 5; i++) {
    R(g, x - 1 + i, y - 6 - i, 16 - i * 2, 1, INK);
    R(g, x + 7 - i, y - 7 - i, 7, 1, roof);
  }
  R(g, x + 3, y - 11, 8, 1, EARTH[2]);
  R(g, x + 2, y - 4, 1, 3, light ? GOLD[2] : PAPER[0]);
  R(g, x + 4, y - 4, 1, 3, GOLD[0]);
  R(g, x + 8, y - 6, 5, 1, BARK[2]);
  R(g, x + 7, y, 7, 1, slate);
  if (light) R(g, x + 10, y - 4, 2, 2, GOLD[1]);
}

function reflections(g: Ctx, port: boolean) {
  R(g, 0, 88, W, 16, WATER[0]);
  R(g, 0, 88, W, 2, hill);
  for (const [y, bay] of [57, 51, 55, 47, 38, 53, 43, 32, 31, 37, 44, 37, 23, 30, 15, 12].entries()) {
    R(g, 0, 88 + y, bay, 1, slate);
    R(g, W - bay, 88 + y, bay, 1, slate);
  }
  for (const [x, y, w] of [
    [45, 90, 15],
    [61, 91, 9],
    [8, 94, 12],
    [25, 98, 9],
    [58, 96, 23],
    [79, 89, 13],
    [83, 93, 15],
    [66, 101, 28],
    [40, 102, 12],
    [107, 92, 8],
    [126, 94, 22],
    [143, 101, 9],
  ] as const)
    R(g, x, y, w, 1, hill);
  for (const x of [19, 36, port ? 128 : 96]) {
    R(g, x - 3, 89, 6, 1, GOLD[0]);
    R(g, x - 1, 91, 4, 1, PAPER[1]);
    R(g, x - 2, 94, 2, 1, GOLD[0]);
    R(g, x, 96, 3, 1, EARTH[2]);
  }
}

function harbour(g: Ctx) {
  // The headland and one boat still coming in.
  R(g, 103, 85, 52, 3, INK);
  R(g, 108, 84, 36, 1, pine);
  R(g, 113, 82, 24, 2, pine);
  g.drawImage(
    bitmap(
      [
        "......k",
        "......b",
        ".....kRk",
        "....krRRk",
        "...krRRRRk",
        "..kkkkkkkkk",
        "...koYwYok",
        "...koYwYok",
        "...koYwYok",
        "..kbbBbbbbk",
        ".kkkkkkkkkkk",
        "...kwccaCk",
        "...kwccaCk",
        "...kwccaCk",
        "..krRRRRQQk",
        "..krRRRRQQk",
        "..krRRRRQQk",
        "..kwcccaaCk",
        "..kwcccaaCk",
        "..kwcccaaCk",
        ".krRRRkkbQQk",
        ".krRRRkkbQQk",
        ".krRRRkkbQQk",
        ".krRRRkkbQQk",
        "kkkkkkkkkkkkk",
      ],
      PAL,
    ),
    122,
    62,
  );
  g.drawImage(
    bitmap(
      [
        "........b",
        ".......ab",
        "......wab",
        ".....wwab",
        "....wwaab",
        "...wwaaab.ww",
        "..wwaaaab.wwa",
        ".wwaaaaab.wwaa",
        "........b",
        "kkkkkkkkkkkkkkkk",
        ".kBBBBBBBBBBBBk",
        "..kkkkkkkkkkkk",
      ],
      PAL,
    ),
    56,
    80,
  );
  R(g, 58, 93, 12, 1, slate);
  R(g, 63, 95, 4, 1, sun);
}

function bridge(g: Ctx) {
  // The parapet and lamp from the postmark. Keep the lamp off Star 13.
  for (const x of [36, 66, 96]) {
    [0, 0, 0, 0, 1, 1, 1, 2, 2, 3, 4, 5, 6, 8, 11].forEach((rise, j) => {
      for (const at of [x + 14 - j, x + 15 + j]) {
        R(g, at, 83, 1, 4 + rise, INK);
        R(g, at, 83, 1, 2 + rise, mist);
        R(g, at, 85 + rise, 1, 1, slate);
      }
    });
    R(g, x, 81, 30, 2, slate);
    R(g, x, 81, 30, 1, PAPER[0]);
    for (let post = x; post < x + 30; post += 6) R(g, post, 81, 1, 2, wood);
  }
  for (const x of [36, 66, 96, 126]) {
    R(g, x - 2, 80, 5, 16, slate);
    R(g, x - 2, 80, 5, 1, PAPER[0]);
    R(g, x - 2, 83, 2, 11, hill);
    R(g, x - 4, 95, 9, 2, INK);
    R(g, x - 4, 98, 11, 1, hill);
  }
  R(g, 96, 75, 1, 5, INK);
  R(g, 94, 71, 5, 5, INK);
  R(g, 95, 72, 3, 3, GOLD[1]);
  R(g, 96, 72, 1, 3, GOLD[3]);
  R(g, 95, 70, 3, 1, BARK[1]);
  R(g, 96, 69, 1, 1, INK);
}

function river(g: Ctx, port: boolean) {
  reflections(g, port);
  R(g, 0, 84, port ? 50 : 36, 4, INK);
  R(g, 127, 83, 33, 5, INK);
  cottage(g, -2, 85, slate, false);
  cottage(g, 15, 86, BARK[2], true);
  if (port) cottage(g, 32, 86, slate, false);
  cottage(g, 147, 86, BARK[2], true);
  if (port) harbour(g);
  else bridge(g);
}

function grove(g: Ctx, capital: boolean) {
  if (capital) {
    // The redwood over the hall. Deep shade under each tier of branches.
    g.drawImage(
      bitmap(
        [
          "............k",
          "...........kGk",
          "..........kGggk",
          ".........kGgggdk",
          ".........kggggdk",
          "........kGggdgddk",
          "......kGGggddgdddk",
          ".....kGgggdggggdddk",
          "....kkkkgggggggddddkk",
          ".......kkGggddddkkk",
          ".......kggggdgdddk",
          ".....kGGgggdgggdddk",
          "....kGggggdgGgggdddk",
          "...kggddgggggggdddddk",
          ".kkdddGGgggggddddddddkk",
          "kkkddggggggdddddddkkkkkk",
          "....kkkkGGggdddddkk",
          "......kggggggggdddk",
          "....kGggdgggggggdddk",
          "...kggdGggggggddddddkk",
          ".kkdgGgggddddggddddddkk",
          "kkddddddddkddddddddkkkkk",
          "....kkkdkknBBbkkddk",
          ".........knBBbxk",
          ".........knBBbxk",
          ".........knBBbbk",
          "........knBBbBbxk",
          ".......kBnBBbBBbxk",
          ".....kkBBbBBbbbbbkk",
          "....kkkkkkkkkkkkkkkk",
        ],
        PAL,
      ),
      116,
      59,
    );
    cottage(g, -4, 88, BARK[1], false);
    cottage(g, 45, 88, slate, true);
    cottage(g, 143, 88, BARK[2], true);
  } else {
    const birch = bitmap(
      [
        ".......g",
        "......Ggg",
        "....GGgggd",
        "....Gggggdd",
        "...GGggdggdd",
        "..kGgggdggddk",
        ".kGgggggggddk",
        "kGggggdddddddk",
        "kggddgggdggdddk",
        "kdddggdgddddddk",
        "kddgdggdddkkdk",
        ".kkddkdwdk..k",
        "...kkkwCk",
        ".....kCwk",
        ".....kwck",
        ".....kack",
        ".....kwCk",
        ".....kwbk",
        "....kwcCk",
        "....kwCk",
        "....khCk",
        "....kwck",
        "....kwck",
        "....kwbk",
        "...kwcCk",
        "....kkkk",
      ],
      PAL,
    );
    // A close pair and a sapling further down the lane.
    const bent = flipped(birch);
    g.drawImage(birch, 142, 69);
    g.drawImage(bent, 123, 66);
    g.drawImage(birch, 129, 61);
    g.drawImage(bent, -6, 66);
    R(g, 131, 87, 11, 2, pine);
    R(g, 126, 90, 8, 1, GREEN[0]);
    R(g, 141, 91, 11, 2, GREEN[0]);
  }
  ridge(g, wood, [91, 91, 92, 93, 93, 94, 94, 94, 94, 94, 93, 92, 92, 91, 91, 90, 90]);
  R(g, 0, 95, W, 9, pine);
  // A turn in the lane, with the stones catching the last light.
  for (let y = 0; y < 14; y++) {
    const x = 74 + Math.round(7 * Math.sin(y / 3));
    R(g, x - y, y + 90, 6 + y * 2, 1, EARTH[1]);
    R(g, x - y + 1, y + 90, 2 + y, 1, EARTH[2]);
  }
  for (const [x, y] of [
    [77, 93],
    [83, 95],
    [71, 97],
    [74, 100],
    [64, 102],
  ] as const)
    R(g, x, y, 3, 1, EARTH[1]);
}

function fields(g: Ctx, town: Town) {
  const grain = town.kind === "open";
  const corn = grain && town.id % 2 === 1;
  // Stubble on the slope, each furrow coming down to the stile.
  R(g, 0, 90, W, 14, grain ? EARTH[1] : GREEN[0]);
  for (let x = 0; x < W; x += 16) {
    for (let j = 0; j < 14; j++) {
      const d = Math.round(((x - 76) * j) / 20);
      R(g, x + d, 90 + j, 4 + j, 1, grain ? PAPER[0] : GREEN[1]);
    }
  }
  R(g, 0, 89, W, 1, grain ? EARTH[2] : GREEN[0]);
  R(g, 0, 98, 75, 6, pine);
  R(g, 94, 96, 66, 8, pine);
  for (const x of [0, 93]) {
    R(g, x, 95, 65, 1, EARTH[2]);
    R(g, x, 96, 65, 2, BARK[0]);
    for (let i = 0; i <= 4; i++) {
      R(g, x + 16 * i, 93, 3, 8, INK);
      R(g, x + 16 * i, 93, 3, 1, PAPER[0]);
    }
  }
  if (grain) {
    const crop = landmark(town);
    g.drawImage(crop, 126, 84);
    g.drawImage(crop, 139, 87);
    if (corn) {
      // The crib has slatted sides and a high roof.
      R(g, 118, 76, 19, 10, INK);
      for (let x = 119; x <= 135; x += 2) R(g, x, 77, 1, 8, EARTH[1]);
      for (let j = 0; j < 5; j++) R(g, 116 + j, 76 - j, 23 - j * 2, 1, BARK[1]);
      R(g, 120, 71, 15, 1, EARTH[2]);
      R(g, 126, 80, 4, 6, INK);
      R(g, 120, 79, 3, 2, GOLD[1]);
    } else {
      cottage(g, 121, 82, BARK[2], true);
      for (const x of [38, 49, 64]) {
        R(g, x, 85, 8, 4, EARTH[1]);
        R(g, x + 1, 84, 6, 2, PAPER[0]);
        R(g, x + 4, 84, 1, 5, EARTH[0]);
      }
    }
  } else {
    R(g, 122, 74, 12, 9, BARK[1]);
    R(g, 123, 74, 2, 9, EARTH[2]);
    R(g, 126, 78, 4, 5, INK);
    g.drawImage(landmark(town), 120, 62);
  }
}

export function skyline(town: Town) {
  const { c, g } = makeCanvas(W, H + LIFT);
  R(g, 0, 0, W, c.height, blue);
  g.translate(0, LIFT);
  dusk(g, town);
  if (town.kind === "harbour" || town.kind === "crossing") river(g, town.kind === "harbour");
  else {
    ridge(g, pine, [87, 87, 86, 86, 87, 86, 88, 89, 89, 88, 87, 85, 81, 81, 83, 84, 86]);
    cottage(g, 11, 87, slate, true);
    cottage(g, 28, 85, BARK[2], false);
    if (town.kind === "capital" || town.kind === "wood-edge") grove(g, town.kind === "capital");
    else fields(g, town);
  }
  return c;
}
