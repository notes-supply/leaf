import { type Fixture, RAIL, type Wall } from "@sequoia-leaf/core/interiors.ts";
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, pick, rng } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { glow } from "../art/glow.ts";
import { pendant } from "./lamp.ts";
import { atlas } from "./stars.ts";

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
function windowBay(g: Ctx, x: number, seed: number, outside: boolean): void {
  for (const [r, colour] of [
    [28, INK],
    [26, "#9d513c"],
    [25, "#ca7847"],
    [24, "#3a2030"],
  ] as const) {
    ell(g, x, -42, r, r, colour);
    R(g, x - r, -42, 2 * r, 34, colour);
  }
  const sky = outside ? valley(seed, true) : null;
  for (let y = -64; y < -9; y++) {
    const reach = 22 - Math.floor(22 - Math.sqrt(484 - Math.min(0, y + 42) ** 2));
    if (!sky) R(g, x - reach, y, reach * 2, 1, y < -29 ? "#344554" : "#423042");
    else if (reach > 0) g.drawImage(sky, 25 - reach, y + 64, reach * 2, 1, x - reach, y, reach * 2, 1);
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
  if (outside) glow(g, x, -32, 46, "#ffd87433");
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

export function pump(g: Ctx, x: number, y: number, broken: boolean) {
  ell(g, x, y + 7, 15, 6, "#2c3b4e");
  ell(g, x, y + 6, 13, 5, "#cd8546");
  ell(g, x, y + 5, 12, 4, "#36586b");
  ell(g, x, y + 5, 9, 3, "#55babe");
  R(g, x - 4, y - 15, 9, 20, INK);
  R(g, x - 2, y - 14, 6, 18, "#347769");
  R(g, x - 2, y - 14, 2, 18, "#7da67f");
  for (const v of [-15, -10, 0]) {
    R(g, x - 5, y + v, 11, 4, INK);
    R(g, x - 4, y + v + 1, 9, 2, GOLD[0]);
    R(g, x - 4, y + v, 9, 1, GOLD[1]);
  }
  R(g, x - 10, y - 9, 8, 4, INK);
  R(g, x - 10, y - 8, 8, 2, "#cd8546");
  R(g, x - 10, y - 7, 3, 4, "#cd8546");
  for (let i = 0; i < 10; i++) {
    const dx = broken ? -2 : 4;
    R(g, x + i + dx, y + (broken ? -i + 6 : -17 + Math.floor(i / 2)), 2, 3, INK);
    R(g, x + i + dx, y + (broken ? -i + 6 : -17 + Math.floor(i / 2)), 1, 1, broken ? "#ee6648" : GOLD[1]);
  }
  if (broken) {
    for (let i = 0; i < 3; i++) R(g, x - 9 + i * 4, y + 9 + i, 3, 1, "#88e0d9");
  }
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

const plaster = {
  timber: ["#542637", "#733539", "#964435"],
  sage: ["#254449", "#376259", "#4a7c65"],
  tile: ["#375166", "#779997", "#90ada3"],
  brick: ["#532132", "#9d4442", "#bc5c42"],
  paper: ["#3d2943", "#704052", "#8e5364"],
  plaster: ["#744b43", "#ae7859", "#c7926a"],
  glass: ["#224049", "#376259", "#498479"],
  atlas: ["#2a2449", "#203054", "#384574"],
} as const;

function panels(g: Ctx, width: number, wall: Wall, random: () => number) {
  const [base, face, light] = plaster[wall];
  R(g, -8, -84, width + 16, 84, base);
  if (wall === "plaster") {
    R(g, 0, -80, width, 76, face);
    for (let i = 0; i < width; i++) {
      const a = Math.floor(random() * width),
        b = Math.floor(random() * 50) - 76;
      R(g, a, b, 1 + Math.floor(random() * 4), 1, i % 3 ? "#ebba801b" : "#70383b1c");
    }
  } else if (wall === "paper" || wall === "sage" || wall === "timber") {
    const step = wall === "timber" ? 9 : 12;
    for (let x = 0; x < width; x += step) {
      R(g, x, -79, step - 1, 74, face);
      R(g, x, -79, 1, 69, light);
      R(g, x + 1, -79, 1, 69, "#ffe39911");
      if (wall === "paper")
        for (let y = -72 + (x % 24 ? 5 : 0); y < -24; y += 10) {
          R(g, x + 5, y, 3, 3, light);
          R(g, x + 6, y - 2, 1, 7, "#da915b");
          R(g, x + 4, y, 5, 1, "#faad6b");
          R(g, x + 5, y + 2, 1, 1, "#f7b176");
        }
      if (wall === "timber")
        for (let j = 0; j < 4; j++)
          R(g, x + 3 + Math.floor(random() * 4), -72 + Math.floor(random() * 48), 1, 5, "#38172c69");
    }
  } else {
    const step = wall === "tile" ? 8 : 14;
    for (let y = -79; y < -4; y += wall === "tile" ? 8 : 6)
      for (let x = wall === "tile" ? 0 : (y % 4) * 4; x < width; x += step) {
        R(g, x, y, step - 1, wall === "tile" ? 7 : 5, random() > 0.84 ? light : face);
        R(g, x, y, step - 2, 1, light);
        R(g, x, y, step - 1, 6, "#21152b30");
      }
  }
  const shade = g.createLinearGradient(0, -80, 0, -23);
  shade.addColorStop(0, "#24132468");
  shade.addColorStop(0.65, "#3419240a");
  shade.addColorStop(1, "#30172820");
  g.fillStyle = shade;
  g.fillRect(0, -80, width, 56);
  for (const x of [0, width - 6]) R(g, x, -82, 6, 82, "#180e2464");
  for (const y of [-76, -24, -4]) {
    R(g, 0, y - 2, width, 7, INK);
    R(g, 0, y - 1, width, 4, bark[2]);
    R(g, 0, y - 1, width, 1, brass);
  }
  for (let x = 6; x < width - 9; x += 14) {
    R(g, x, -19, 12, 14, bark[1]);
    R(g, x + 1, -18, 10, 12, bark[2]);
    R(g, x + 2, -17, 8, 1, bark[3]);
  }
}

function library(g: Ctx, x: number, n: number, seed: number) {
  R(g, x, -72, n, 70, INK);
  R(g, x + 1, -70, n - 2, 66, "#392134");
  for (let j = 0; j < 4; j++) shelf(g, x + 1, -56 + j * 16, n - 2, seed + 7 * j);
  for (const dx of [0, n - 3]) {
    R(g, x + dx, -72, 3, 70, bark[3]);
    R(g, x + dx, -72, 1, 70, bark[4]);
  }
}

/** A close look at the clue keeps the hidden room out of the catalogue. */
export function looseBook(g: Ctx, mid: number, foot: number) {
  g.save();
  g.translate(mid, foot);
  library(g, -43, 86, 17);
  R(g, -40, -70, 80, 66, "#15133163");
  glow(g, 4, -33, 32, "#faad4169");
  for (let i = 0; i < 16; i++) {
    const x = Math.floor(i / 4);
    R(g, x, -39 + i, 8, 2, INK);
    R(g, x + 1, -39 + i, 6, 1, "#a93237");
    R(g, x + 2, -39 + i, 2, 1, i === 2 || i === 12 ? CREAM : "#ff6747");
  }
  for (const [x, y] of [
    [-5, -31],
    [14, -42],
    [0, -49],
    [17, -27],
  ] as const) {
    R(g, x - 1, y, 3, 1, GOLD[1]);
    R(g, x, y - 1, 1, 3, CREAM);
  }
  g.restore();
}

export function fixture(g: Ctx, kind: Fixture, mid: number, seed: number, rise: number, outside: boolean) {
  const width = RAIL[kind].w * TILE;
  switch (kind) {
    case "window":
      return windowBay(g, mid, seed, outside);
    case "shelves":
      return library(g, mid - width / 2, width, seed);
    case "hearth":
      return stove(g, mid);
    case "ivy":
      return leaves(g, mid, -rise + 10, Math.min(49, rise - 15), seed);
    case "pendant":
      return pendant(g, mid, -Math.floor(rise * 0.42));
    case "garland":
      g.save();
      g.translate(0, 88 - rise);
      garland(g, mid, width / 2);
      g.restore();
      return;
    case "basin":
      return pump(g, mid, -15, false);
  }
}

export function loft(g: Ctx, width: number, wall: Wall, seed: number) {
  panels(g, width, wall, rng(seed));
  if (wall === "atlas") atlas(g, width, seed);
  R(g, -9, -87, width + 18, 11, INK);
  R(g, -8, -84, width + 16, 6, bark[1]);
  R(g, -8, -79, width + 16, 2, bark[3]);
  R(g, -8, -78, width + 16, 1, "#cc7243");
  R(g, 0, -6, width, 6, INK);
  R(g, 0, -5, width, 2, "#b57140");
}
