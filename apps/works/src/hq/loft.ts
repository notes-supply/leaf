import type { RoomKind } from "@sequoia-leaf/core/interiors.ts";
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, pick, rng } from "@sequoia-leaf/kit/util.ts";

import { glow } from "../art/glow.ts";
import { pendant } from "./lamp.ts";

const bark = ["#2a1929", "#4b2230", "#723235", "#a14b36", "#cd7542"] as const;
const glass = ["#5d6992", "#8782ae", "#d490a0", "#ffae85", "#ffcf87", "#ffe4a3"] as const;
const brass = "#df964c";

function valley(seed: number, sun: boolean) {
  const { c, g } = makeCanvas(50, 56);
  const random = rng(seed);
  for (let y = 0; y < 56; y++) R(g, 0, y, 50, 1, glass[Math.min(5, Math.floor(y / 6))] ?? CREAM);
  for (let n = 0; n < 18; n++) {
    const x = Math.floor(random() * 50);
    const y = 4 + Math.floor(random() * 22);
    const l = Math.floor(random() * 12);
    R(g, x - 5, y, l + 3, 1, "#ffe6b983");
    R(g, x - 2, y - 1, l, 1, "#ffe2b057");
  }
  if (sun) {
    glow(g, 18, 24, 21, "#fff39bcc");
    ell(g, 18, 24, 6, 6, "#fffcd6");
    R(g, 8, 24, 9, 1, "#ffeda7");
  } else {
    for (const [x, y] of [
      [11, 17],
      [17, 15],
      [20, 19],
    ] as const) {
      R(g, x - 1, y - 1, 1, 1, "#764459");
      R(g, x, y, 1, 1, "#764459");
      R(g, x + 1, y - 1, 1, 1, "#764459");
    }
  }
  for (const [rise, colour] of [
    [22, "#ce8392"],
    [27, "#8d6286"],
    [32, "#5e5476"],
  ] as const) {
    const offset = random() * 8;
    for (let x = 0; x < 50; x++) {
      const y = Math.floor(rise + 4 * Math.sin(x * 0.19 + offset) + Math.sin(x * 0.45) + random() * 2);
      R(g, x, y, 1, 40 - y, colour);
    }
  }
  R(g, 0, 40, 50, 16, "#75869a");
  for (let i = 0; i < 36; i++) {
    const x = Math.floor(random() * 50);
    R(
      g,
      x,
      40 + Math.floor(random() * 9),
      Math.floor(random() * 7),
      1,
      Math.abs(x - 18) < 6 && sun ? GOLD[2] : "#b5b2b0",
    );
  }
  for (let x = -6; x <= 50; x += 8) {
    const y = 30 + Math.floor(random() * 7);
    R(g, x, y, 7, 40 - y, "#463a57");
    R(g, x + 4, y - 6, 2, 6, "#523b59");
    for (let i = 0; i < 4; i++) R(g, x - 1 + i, y - i, 9 - i * 2, 1, i > 0 ? "#93485b" : "#462d4a");
    R(g, x + 1, y + 2, 1, 2, GOLD[1]);
    R(g, x + 3, y + 2, 1, 2, GOLD[2]);
  }
  for (let x = -3; x < 53; x += 4) {
    const height = 5 + Math.floor(Math.abs(25 - x) * random() * 1.1);
    for (let i = 0; i < height; i++) {
      const half = Math.floor(i * 0.18 + (i % 5) * 0.4);
      R(g, x - half, 56 - height + i, 2 * half + 1, 1, x % 8 === 1 ? "#28344e" : "#33485c");
    }
  }
  return c;
}

/** A barrel arch with a cut stone reveal, small panes at the top and a deep oak sill. */
function windowBay(g: Ctx, x: number, seed: number, sun: boolean): void {
  for (const [r, colour] of [
    [28, INK],
    [26, "#9d513c"],
    [25, "#ca7847"],
    [24, "#3a2030"],
  ] as const) {
    ell(g, x, -42, r, r, colour);
    R(g, x - r, -42, 2 * r, 34, colour);
  }
  const sky = valley(seed, sun);
  for (let y = -64; y < -9; y++) {
    const reach = 22 - Math.floor(22 - Math.sqrt(484 - Math.min(0, y + 42) ** 2));
    if (reach > 0) g.drawImage(sky, 25 - reach, y + 64, reach * 2, 1, x - reach, y, reach * 2, 1);
  }
  for (const a of [-14, 0, 14]) {
    const top = a === 0 ? -65 : -60;
    R(g, x + a - 1, top, 2, -top - 9, "#422738");
    R(g, x + a + 1, top + 1, 1, -top - 10, "#ffd28796");
  }
  for (const y of [-49, -32, -20]) {
    R(g, x - 22, y, 44, 2, "#45263a");
    R(g, x - 22, y + 2, 44, 1, "#ffc176a0");
  }
  for (const side of [-1, 1]) {
    for (let a = 0; a < 13; a++) R(g, x + a * side - 1, -49 - a, 2, 2, "#422738");
    for (let a = 0; a < 14; a++) {
      const dx = a * 2 - 13;
      R(g, x + dx, -29 - Math.floor(dx * 1.4) + side * 4, 2, 2, "#fffadb29");
    }
  }
  R(g, x - 4, -71, 8, 6, INK);
  R(g, x - 3, -70, 6, 4, brass);
  R(g, x - 2, -69, 4, 4, GOLD[1]);
  R(g, x - 28, -10, 56, 6, INK);
  R(g, x - 28, -10, 56, 2, "#f29b55");
  R(g, x - 26, -8, 52, 2, "#944338");
  glow(g, x, -32, 46, "#ffd87433");
}

export function leaves(g: Ctx, x: number, y: number, length: number, seed: number): void {
  const random = rng(seed);
  for (let n = -2; n <= 2; n++) {
    let a = x + n * 4;
    const size = length * (random() * 0.7 + 0.3);
    for (let i = 0; i < size; i += 3) {
      a += Math.floor(random() * 3) - 1;
      const b = y + i;
      const side = i % 2 ? 1 : -1;
      R(g, a, b, 1, 4, "#40603b");
      R(g, a + side - 2, b, 5, 3, "#22392f");
      R(g, a + side - 1, b + 2, 3, 2, "#22392f");
      R(g, a + side - 1, b, 3, 2, i % 3 || random() < 0.6 ? "#638242" : "#4e743b");
      R(g, a + side - 1, b, 2, 1, random() > 0.7 ? "#bbbf5e" : "#86a641");
    }
  }
}

/** Books, pots, little bottles and the things left on the shelves. */
export function shelf(g: Ctx, x: number, y: number, w: number, seed: number): void {
  const random = rng(seed);
  R(g, x, y, w, 4, INK);
  R(g, x, y, w, 1, brass);
  R(g, x + 1, y + 1, w - 2, 1, bark[3]);
  for (let i = 2; i < w - 3;) {
    const h = Math.floor(random() * 6) + 5;
    const c = pick(["#b64e45", "#877493", "#336269", "#747c40", "#bf7b49", "#457977"], random());
    if (random() > 0.72 && i < w - 6) {
      R(g, x + i, y - 5, 5, 5, c);
      R(g, x + i + 1, y - 8, 3, 3, c);
      R(g, x + i + 1, y - 8, 3, 1, brass);
      R(g, x + i + 1, y - 4, 1, 2, CREAM);
      i += 7;
    } else {
      R(g, x + i, y - h, 3, h, c);
      R(g, x + i, y - h + 1, 2, 1, "#f4c783");
      R(g, x + i, y - 2, 3, 1, "#38243877");
      i += 4;
    }
  }
}

function stove(g: Ctx, x: number): void {
  R(g, x - 7, -78, 14, 56, INK);
  R(g, x - 5, -78, 10, 56, "#423546");
  R(g, x - 4, -78, 2, 56, "#766074");
  for (const y of [-66, -45]) {
    R(g, x - 8, y, 16, 5, INK);
    R(g, x - 7, y, 14, 3, "#927068");
    R(g, x - 7, y, 14, 1, brass);
  }
  ell(g, x, -22, 16, 15, INK);
  ell(g, x, -22, 14, 13, "#b85234");
  ell(g, x, -21, 12, 12, "#65323b");
  R(g, x - 16, -24, 32, 22, INK);
  R(g, x - 14, -24, 28, 19, "#593140");
  for (const y of [-25, -6]) R(g, x - 17, y, 34, 3, "#be6b3b");
  R(g, x - 10, -21, 20, 14, INK);
  for (let i = -7; i <= 7; i++) {
    const h = 2 + (((i + 11) * 5) % 9);
    R(g, x + i, -9 - h, 1, h, "#e94821");
    R(g, x + i, -10 - (h >> 1), 1, (h >> 1) + 1, "#ffdd62");
  }
  for (let i = -6; i <= 6; i += 4) R(g, x + i, -21, 1, 14, "#662735");
  glow(g, x, -12, 34, "#ff802894");
}

export function rafter(g: Ctx, x: number, top: number, h: number): void {
  R(g, x - 6, top, 12, h, INK);
  R(g, x - 5, top, 9, h, bark[2]);
  R(g, x - 4, top, 4, h, bark[3]);
  R(g, x - 5, top, 1, h, bark[4]);
  for (let y = top + 6; y < top + h - 4; y += 52) {
    R(g, x - 7, y, 14, 7, INK);
    R(g, x - 6, y + 1, 12, 4, "#5b4a57");
    R(g, x - 6, y + 1, 12, 1, "#928086");
    for (const a of [-4, 2]) R(g, x + a, y + 2, 2, 2, brass);
  }
}

/** One continuous wall, with the same window positions used by the light
 * falling on the boards. Doors fit between the bays. */
export function windows(kind: RoomKind, width: number) {
  const mid = width / 2;
  if (kind === "archive") return [mid];
  if (kind === "kitchen" || kind === "lounge") return [];
  const span = Math.floor((mid - 14) / 2);
  return [mid - span, mid + span];
}

function garland(g: Ctx, mid: number, width: number) {
  for (let u = -width; u <= width; u++) {
    const y = -76 + Math.floor(10 * Math.cos((u * Math.PI) / (width * 2)));
    R(g, mid + u, y, 1, 2, INK);
    if (u % 8 === 0) {
      R(g, mid + u - 1, y + 1, 3, 4, "#bf7332");
      R(g, mid + u, y + 2, 1, 2, CREAM);
      glow(g, mid + u, y + 3, 8, "#ffbb427f");
    }
  }
}

function larder(g: Ctx, mid: number, kind: RoomKind) {
  R(g, mid - 38, -63, 76, 59, INK);
  R(g, mid - 36, -61, 72, 57, "#6e3640");
  if (kind === "kitchen") {
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 4; j++) {
        const col = (i + j) % 2 ? "#84aaa1" : "#f2cfa0";
        R(g, mid - 35 + i * 9, -60 + j * 9, 8, 8, col);
        R(g, mid - 34 + i * 9, -59 + j * 9, 5, 1, "#fff9ca83");
      }
  }
  for (const s of [-1, 1]) {
    for (const z of [-38, -20]) shelf(g, mid + 24 * s - 11, z, 22, z + s);
    leaves(g, mid + 32 * s, -67, 22, s + 17);
    pendant(g, mid + s * 47, -39);
  }
  stove(g, mid);
  R(g, mid - 40, -6, 80, 6, INK);
  R(g, mid - 39, -5, 78, 2, "#ce8342");
  glow(g, mid, -14, 54, "#f86a2f72");
}

export function loft(g: Ctx, width: number, kind: RoomKind, seed: number) {
  const mid = width / 2,
    random = rng(seed);
  const study = kind === "archive";
  R(g, -8, -84, width + 16, 84, bark[0]);
  for (let y = -79; y < -4; y += 6) {
    for (let x = (y % 4) * 4; x < width; x += 14) {
      R(g, x, y, 13, 5, random() > 0.6 ? "#6b3035" : "#562937");
      R(g, x, y, 12, 1, "#803934");
    }
  }
  for (const y of [-76, -24, -4]) {
    R(g, 0, y - 2, width, 7, INK);
    R(g, 0, y - 1, width, 4, bark[2]);
    R(g, 0, y - 1, width, 1, brass);
  }

  if (study || kind === "studio" || kind === "hall") {
    for (const sign of [-1, 1]) {
      const x = sign < 0 ? 4 : width - (study ? 92 : 55);
      const n = study ? 88 : 51;
      R(g, x, -72, n, 70, INK);
      R(g, x + 1, -70, n - 2, 66, "#392134");
      for (let j = 0; j < 4; j++) shelf(g, x + 1, -56 + j * 16, n - 2, seed + 7 * j + sign);
      for (const dx of [0, n - 3]) {
        R(g, x + dx, -72, 3, 70, bark[3]);
        R(g, x + dx, -72, 1, 70, bark[4]);
      }
    }
  }
  for (const x of windows(kind, width)) {
    windowBay(g, x, seed + x, x <= mid);
    for (const a of [-30, 30]) rafter(g, x + a, -81, 79);
    for (const s of [-1, 1]) leaves(g, x + s * 24, -73, 12 + Math.floor(random() * 15), seed + s * x);
  }
  if (kind === "lounge" || kind === "kitchen") larder(g, mid, kind);
  for (const s of [-1, 1]) {
    const x = mid + s * (study ? 37 : 30);
    if (kind !== "lounge" && kind !== "kitchen") pendant(g, x, -33);
    garland(g, mid + s * 48, 44);
  }
  R(g, -9, -87, width + 18, 11, INK);
  R(g, -8, -84, width + 16, 6, bark[1]);
  R(g, -8, -79, width + 16, 2, bark[3]);
  R(g, -8, -78, width + 16, 1, "#cc7243");
  R(g, 0, -6, width, 6, INK);
  R(g, 0, -5, width, 2, "#b57140");
}
