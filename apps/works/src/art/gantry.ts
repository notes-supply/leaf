/** The machinery above the catwalk. It turns with the workshop clock and
 * the two pilot lights answer each delivery. Frames are shared between visits. */
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import type { Hall } from "../era.ts";
import { glow } from "./clockwork.ts";
import { strut } from "./skyline.ts";
import { beacon, copper, hazard, plate, steel, trim, truss } from "./steel.ts";

const amber = "#ff8335",
  hot = "#fff7ab";
const frames = 36;
const angle = (i: number) => (i * Math.PI * 2) / frames;
const mirror = (g: Ctx, draw: () => void) => {
  g.save();
  draw();
  g.scale(-1, 1);
  draw();
  g.restore();
};

/** A glowing seam on a bank of cylinders. */
function tank(g: Ctx, x: number, y: number, h: number, c: string, n: number) {
  R(g, x - 6, y, 12, h, INK);
  R(g, x - 5, y + 1, 10, h - 2, steel[2]);
  R(g, x - 3, y + 1, 1, h - 2, steel[4]);
  R(g, x - 1, y + 1, 4, h - 2, INK);
  R(g, x, y + 1, 2, h - 2, c);
  R(g, x, y + h - 5 - n, 2, 2, CREAM);
  for (const z of [y - 4, y + h - 3]) plate(g, x - 7, z, 14, 7);
}

/** Sparks on a ballistic arc, falling back into the trough. */
function shower(g: Ctx, n: number, x: number, y: number, c: string) {
  for (let i = 0; i < 18; i++) {
    const f = ((n * 2 + i * 11) % frames) / frames;
    const dx = Math.round((i % 2 ? 1 : -1) * f * (10 + i));
    const dy = Math.round(4 * f * (1 - f) * (5 + (i % 8)));
    R(g, x + dx, y - dy, 1, 1 + (i % 2), f < 0.3 ? CREAM : c);
  }
}

function foundry(g: Ctx, n: number) {
  mirror(g, () => {
    truss(g, 33, -75, 65);
    for (const x of [18, 27]) {
      R(g, x, -66, 8, 50, INK);
      R(g, x + 1, -65, 5, 45, copper[2]);
      R(g, x + 2, -65, 2, 45, copper[4]);
      for (const y of [-66, -43, -27]) plate(g, x - 2, y, 12, 6);
      plate(g, x - 14, -66, 18, 8, copper);
    }
    tank(g, 38, -47, 33, amber, n % 24);
  });
  // A refractory jacket with iron hoops. The tap opens into a V-shaped trough.
  plate(g, -14, -83, 28, 30);
  R(g, -11, -78, 22, 17, steel[1]);
  for (let x = -8; x <= 8; x += 4) R(g, x, -78, 2, 17, copper[3]);
  for (let i = 0; i < 12; i++) {
    const r = 11 + i;
    R(g, -r, -69 + i * 3, r * 2, 4, INK);
    R(g, -r + 2, -68 + i * 3, r * 2 - 4, 3, copper[1]);
    R(g, -r + 2, -68 + i * 3, r - 1, 2, copper[2]);
  }
  for (const y of [-69, -56, -39]) plate(g, y === -69 ? -16 : -24, y, y === -69 ? 32 : 48, 8);
  R(g, -19, -31, 38, 21, INK);
  R(g, -17, -32, 34, 21, copper[1]);
  for (const x of [-15, -10, 8, 13]) R(g, x, -30, 3, 14, copper[3]);
  ell(g, 0, -48, 11, 11, INK);
  ell(g, 0, -48, 9, 9, copper[3]);
  ell(g, 0, -48, 7, 7, copper[0]);
  ell(g, 0, -48, 6, 6, amber);
  for (let x = -4; x < 4; x += 2) R(g, x, -46, 2, -(3 + Math.round(2 * Math.sin(x + n * 1.1))), hot);
  for (const x of [-4, 0, 4]) R(g, x, -54, 1, 13, copper[1]);
  plate(g, -8, -34, 16, 8, copper);
  plate(g, -28, -14, 56, 10);
  hazard(g, -24, -10, 6);
  R(g, -23, -16, 46, 3, "#fb5431");
  R(g, -21, -16, 42, 1, "#ffdd61");
  for (let y = -30; y < -15; y++) {
    const r = 3 + Math.round(Math.sin(n * 2 + y * 1.35));
    R(g, -r, y, r * 2, 1, "#ff7634");
    R(g, -r + 1, y, r, 1, hot);
  }
  glow(g, 0, -48, 26, "#ff8b3599");
  glow(g, 0, -16, 38, "#ff6a167f");
  glow(g, 0, -16, 17, "#ffcc497f");
  shower(g, n, 0, -16, "#ffba3b");
  for (const x of [-23, 23]) beacon(g, x, -29, "#ffaa32");
}

function signal(g: Ctx, n: number) {
  const pulse = angle(n);
  const c = "#bf99ff";
  // A brass, glass-fronted resonator, the crystal floating between its coils.
  ell(g, 0, -43, 34, 34, INK);
  ell(g, 0, -43, 32, 32, steel[4]);
  ell(g, 0, -42, 30, 30, "#2b2347");
  ell(g, 0, -43, 27, 27, "#624b99");
  ell(g, 0, -43, 26, 26, "#231b42");
  for (let i = 0; i < 24; i++) {
    const a = angle(i * 1.5);
    const x = Math.round(Math.cos(a) * 29),
      y = Math.round(Math.sin(a) * 29);
    R(g, x - 1, y - 44, 2, 2, (i + n) % 6 < 2 ? CREAM : c);
  }
  for (const sign of [-1, 1]) {
    tank(g, sign * 36, -52, 36, c, n % 24);
    for (let i = 0; i < 5; i++) plate(g, sign * 26 - 5, -39 + i * 5, 10, 6, copper);
  }
  glow(g, 0, -43, 32, "#9673ffad");
  const y = -43 + Math.round(Math.sin(pulse) * 3);
  for (let k = -15; k <= 15; k++) {
    const r = Math.max(1, Math.round((15 - Math.abs(k)) * 0.6));
    R(g, -r, y + k, r * 2, 1, k < 0 ? "#ae7ef4" : "#704bb8");
    R(g, -r, y + k, r, 1, k < 0 ? "#ecdfff" : "#b98fff");
    R(g, -r, y + k, 1, 1, CREAM);
    R(g, r - 1, y + k, 1, 1, "#f9c5ff");
  }
  for (let i = 0; i < 4; i++) {
    const a = pulse + (i * Math.PI) / 2;
    const u = Math.round(Math.cos(a) * 19),
      v = Math.round(Math.sin(a) * 6) - Math.round(u * 0.4);
    R(g, u - 2, y + v, 5, 1, "#89f9e6");
    R(g, u, y + v - 2, 1, 5, CREAM);
    glow(g, u, y + v, 7, "#7dfce6a0");
  }
  plate(g, -27, -16, 54, 10);
  for (let i = 0; i < 9; i++) R(g, -21 + i * 5, -13, 3, 3, (n + i) % 9 < 3 ? "#8afbea" : steel[1]);
}

function launch(g: Ctx, n: number) {
  mirror(g, () => {
    truss(g, 28, -76, 67, true);
    for (const y of [-61, -38]) {
      plate(g, 5, y, 28, 8);
      hazard(g, 10, y + 2, 2);
    }
    tank(g, 38, -42, 29, "#77efc5", Math.floor(n / 2));
    beacon(g, 28, -72, GOLD[1]);
  });
  // An engine on its test stand, with the same cream shell and three fins as the pad.
  plate(g, -26, -13, 52, 10);
  hazard(g, -24, -10, 6);
  R(g, -9, -50, 18, 32, INK);
  for (let i = 0; i < 17; i++) {
    const r = 1 + Math.floor(i / 2);
    R(g, -r, -70 + i, 2 * r, 5, INK);
  }
  for (let i = 2; i < 19; i++) {
    const r = Math.min(8, Math.floor(i / 2));
    R(g, -r, -70 + i, 2 * r, 1, copper[2]);
    R(g, -r, -70 + i, r, 1, "#f37041");
    if (r > 2) R(g, -r + 1, -70 + i, 1, 1, "#ffb25f");
  }
  R(g, -8, -51, 16, 30, "#a9aec9");
  R(g, -7, -51, 12, 30, CREAM);
  R(g, -8, -51, 16, 3, steel[2]);
  R(g, -8, -32, 16, 3, "#b64f35");
  R(g, -1, -50, 2, 23, "#d1b894");
  ell(g, 0, -41, 6, 6, INK);
  ell(g, 0, -41, 5, 5, "#5a7088");
  ell(g, 0, -41, 4, 4, "#2b4757");
  R(g, -3, -43, 5, 2, "#8dede4");
  R(g, -2, -44, 3, 1, CREAM);
  mirror(g, () => {
    for (let i = 0; i < 10; i++) {
      const left = 8 + Math.floor(i / 2);
      R(g, left, -31 + i, 4, 10, INK);
      R(g, left, -30 + i, 3, 7, "#da533e");
    }
    R(g, 8, -25, 4, 6, copper[1]);
    for (let i = 0; i < 6; i++) {
      const j = (i * 6 + n) % frames;
      ell(g, 9 + Math.round(j * 0.71), -15 - Math.round(j * j * 0.007), 2 + j / 8, 2 + j / 9, "#d7f0e660");
    }
  });
  plate(g, -8, -23, 16, 7);
  for (let i = 0; i < 4; i++) {
    const x = -5 + i * 3;
    R(g, x, -16, 2, 5 + ((i + n) % 3), "#62f1ef");
    R(g, x, -16, 2, 3, CREAM);
  }
  glow(g, 0, -14, 21, "#a6ffe8aa");
  R(g, -1, -74, 2, 4, INK);
  R(g, -1, -75, 2, 2, CREAM);
  glow(g, 0, -74, 7, "#ffdf85aa");
}

function assembly(g: Ctx, n: number) {
  const x = Math.round(Math.sin(angle(n)) * 13);
  const y = -36 + Math.round(Math.cos(angle(n) * 2) * 3);
  plate(g, -53, -78, 106, 10);
  hazard(g, -48, -75, 12);
  for (const a of [-37, 37]) truss(g, a, -68, 58);
  plate(g, -43, -20, 86, 12);
  for (const u of [-15, 15]) {
    R(g, x + u, -68, 2, 33, INK);
    R(g, x + u + 1, -68, 1, 33, steel[5]);
  }
  plate(g, x - 23, -70, 46, 11, copper);
  for (const u of [-18, 18]) beacon(g, x + u, -62, "#ffb858");
  // A riveted hull section in the overhead travelling crane.
  g.save();
  g.translate(x, y);
  ell(g, 0, 0, 26, 13, INK);
  ell(g, 0, 0, 24, 11, steel[3]);
  ell(g, 0, -2, 23, 9, steel[5]);
  R(g, -21, -5, 42, 3, "#cfd9d2");
  R(g, -24, 2, 48, 3, "#3d6480");
  for (const u of [-17, -6, 5, 16]) {
    const h = Math.abs(u) > 10 ? 9 : 12;
    R(g, u, -h, 3, h * 2, steel[2]);
    R(g, u, -h, 1, h * 2 - 2, copper[4]);
    R(g, u + 1, -h + 2, 1, 1, CREAM);
  }
  for (const u of [-11, 0, 11]) {
    ell(g, u, 0, 4, 4, INK);
    ell(g, u, 0, 3, 3, "#367b94");
    R(g, u - 2, -1, 4, 1, "#a1f9f1");
  }
  g.restore();
  mirror(g, () => {
    plate(g, 22, -24, 14, 14);
    strut(g, 28, -21, -9, -9, 4, INK);
    strut(g, 29, -20, -9, -9, 2, steel[4]);
    strut(g, 19, -29, -6, 4, 2, copper[4]);
  });
  const a = n < frames / 2 ? 13 : -13;
  glow(g, a, -24, 15, "#75dfffaa");
  R(g, a - 4, -24, 9, 1, "#eeffff");
  R(g, a, -27, 1, 7, "#caffff");
  shower(g, n, a, -23, "#9feaed");
}

const painters = { foundry, signal, launch, assembly };
const cycles = new Map<Hall, HTMLCanvasElement[]>();
export function plant(hall: Hall) {
  let cycle = cycles.get(hall);
  if (!cycle) {
    cycle = Array.from({ length: frames }, (_, n) => {
      const { c, g } = makeCanvas(110, 92);
      g.translate(55, 84);
      painters[hall](g, n);
      return c;
    });
    cycles.set(hall, cycle);
  }
  const pictures = cycle;
  return (g: Ctx, x: number, t: number, flash: number) => {
    const image = pictures[Math.floor(t * 9) % frames];
    if (image) g.drawImage(image, x - 55, -84);
    if (flash > 0) {
      g.globalAlpha = flash;
      for (const sign of [-1, 1]) beacon(g, x + sign * 49, -13, trim[hall].lamp);
      g.globalAlpha = 1;
    }
  };
}
