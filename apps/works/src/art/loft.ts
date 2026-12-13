/** The high windows of a Factory. Everything from the roofs across the river to the
 * books on the ledge is painted into the backdrop once on entering. */
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, pick, rng } from "@sequoia-leaf/kit/util.ts";

import { glow, pendant } from "./clockwork.ts";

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

function leaves(g: Ctx, x: number, y: number, length: number, seed: number): void {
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
function shelf(g: Ctx, x: number, y: number, w: number, seed: number): void {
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

/** One bay on either side of the wheel, then as many bays as the larger floors need. */
export function loft(g: Ctx, width: number, seed: number): void {
  const mid = width / 2;
  const random = rng(seed);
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
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const x = mid + side * (64 + i * 128);
      if (x > width - 28 || x < 28) continue;
      windowBay(g, x, seed + 49 * side + i, side < 0 && i === 0);
      for (const a of [-32, 32]) rafter(g, x + a, -80, 80);
      leaves(g, x + side * 22, -74, 34, seed + x);
      pendant(g, x + side * 30, -30 - i * 8);
    }
    const a = mid + side * 121;
    if (side > 0) stove(g, a);
    else {
      R(g, a - 17, -63, 34, 58, INK);
      for (const y of [-49, -34, -19, -4]) shelf(g, a - 18, y, 36, seed + y);
      leaves(g, a - 7, -65, 24, seed);
    }
    if (mid > 159) {
      rafter(g, mid + side * 147, -81, 81);
      if (mid > 234) {
        const far = mid + side * 243;
        for (const y of [-54, -36, -18, -3]) shelf(g, far - 15, y, 30, seed + y + side);
        leaves(g, far, -74, 36, seed - side);
      }
    }
  }
  // The wheel sits in a lit, copper-lined well.
  ell(g, mid, -40, 32, 32, INK);
  ell(g, mid, -40, 30, 30, bark[3]);
  ell(g, mid, -40, 29, 29, brass);
  ell(g, mid, -40, 27, 27, "#251d30");
  ell(g, mid, -40, 23, 23, "#4a2838");
  glow(g, mid, -40, 23, "#ff6d2fb0");
  for (const side of [-1, 1]) {
    const x = mid + side * 30;
    ell(g, x, -18, 15, 15, INK);
    ell(g, x, -18, 14, 14, "#393247");
    // Tensioned brass cables.
    for (let i = 0; i < 45; i++) {
      const y = -75 + Math.floor(12 * Math.sin((i * Math.PI) / 45));
      R(g, mid + side * (35 + i), y, 1, 2, INK);
      if (i % 7 === 0) {
        const a = mid + side * (35 + i);
        R(g, a - 1, y + 1, 3, 4, "#cb8038");
        R(g, a, y + 2, 1, 2, CREAM);
        glow(g, a, y + 3, 8, "#ffbb427f");
      }
    }
  }
  R(g, -8, -89, width + 16, 14, INK);
  R(g, -8, -84, width + 16, 6, bark[1]);
  R(g, -8, -79, width + 16, 2, bark[3]);
  R(g, -8, -78, width + 16, 1, "#cc7243");
  R(g, mid - 46, -5, 92, 6, INK);
  R(g, mid - 47, -6, 94, 2, "#ce7942");
  R(g, mid - 46, -4, 92, 2, bark[2]);
  for (const x of [mid - 96, mid + 96]) glow(g, x, -29, 42, "#ffb43f49");
}
