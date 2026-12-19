import type { Plan } from "@sequoia-leaf/country/city/plan.ts";
import { CREAM, GOLD, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { noise, tone, within } from "@sequoia-leaf/kit/sound.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { arch } from "../art/machines.ts";
import { HULL, IRON, STEEL, TEAL } from "../art/pal.ts";
import type { Age } from "./ages.ts";
import { bar, line, pool, type Ramp, WOOD } from "./woodwork.ts";

const treads = 9;

export function onFlight(up: boolean, loose: number | undefined) {
  within("kit.steps", () => {
    for (let i = 0; i < 3; i++) {
      const n = up ? i : 2 - i;
      const at = 0.093 * i;
      tone(126 + n * 23, 0.086, { type: "sine", vol: 0.015, slide: 0.64, at });
      noise(0.049, 710 + n * 109, { vol: 0.012, q: 1.55, at });
    }
    if (!loose) return;
    const at = 0.25 * (up ? loose / treads : 1 - loose / treads);
    tone(270, 0.096, { vol: 0.018, slide: 1.49, type: "triangle", at, attack: 0.011 });
    tone(409, 0.114, { vol: 0.013, slide: 0.65, type: "sine", at: at + 0.076 });
    noise(0.116, 1510, { vol: 0.011, slide: 0.48, q: 2.9, at });
  });
}
export function stair(g: Ctx, p: Plan, up: boolean, down: boolean, r: Ramp, age: Age, loose: number | undefined) {
  const x = p.stairs;
  const rail = age === 3 ? HULL : age === 2 ? STEEL : WOOD;
  const trim = age === 3 ? TEAL : age === 2 ? HULL[4] : GOLD[0];
  const wide = (v: number) => 11 + Math.floor(v / 17);
  R(g, x - 18, 30, 36, 47, "#190f2459");
  arch(g, x - 16, -5, 32, 49, INK);
  arch(g, x - 15, -4, 30, 47, rail[2]);
  arch(g, x - 13, -1, 26, 44, rail[0]);
  arch(g, x - 11, 1, 22, 43, INK);
  if (up) {
    arch(g, x - 9, 3, 18, 14, WOOD[1]);
    arch(g, x - 8, 4, 16, 14, age === 3 ? HULL[1] : WOOD[3]);
    for (let u = -7; u < 8; u += 3) R(g, x + u, 6, 2, 9, age === 3 ? TEAL : GOLD[0]);
    R(g, x - 8, 10, 16, 1, rail[1]);
    pool(g, x, 10, 15);
  } else {
    for (let i = 0; i < 5; i++) {
      const u = x - 10 + i * 4;
      R(g, u, 3, 2, 20, rail[1]);
      R(g, u, 4, 1, 16, rail[2]);
    }
    bar(g, x - 12, 3, 24, 4);
  }
  const shade = up ? "#140f2661" : "#110d2495";
  for (let n = 0; n < treads; n++) {
    const y = 11 + n * 7;
    const h = wide(y),
      a = Math.floor(h * 0.55);
    const step = up ? rail : IRON;
    const lip = n === treads - 1 ? trim : step[3];
    R(g, x - h, y, h * 2, 7, step[0]);
    R(g, x - h, y, h * 2, 5, step[2]);
    R(g, x - h, y + 3, h * 2, 1, lip);
    R(g, x - h + 2, y + 4, 3, 1, step[1]);
    R(g, x + h - 5, y + 5, 3, 1, step[1]);
    R(g, x - a, y, 2 * a, 7, r[0]);
    R(g, x - a, y, 2 * a, 5, r[1]);
    R(g, x - a + 1, y + 1, 2 * a - 2, 3, r[2]);
    R(g, x - a + 1, y + 3, 2 * a - 2, 1, r[3]);
    for (const d of [-a + 1, a - 2]) {
      R(g, x + d, y, 1, 6, trim);
      R(g, x + d, y + 1, 1, 2, PAPER[1]);
    }
    if (loose === treads - n) {
      line(g, x - h + 1, y + 1, x - h + 3, y + 3, INK);
      R(g, x - h + 3, y + 3, 3, 1, rail[1]);
      R(g, x - h + 4, y + 2, 1, 1, PAPER[0]);
    }
    if (n < 5 || !up) {
      g.globalAlpha = up ? (5 - n) * 0.16 : (treads - n) / treads;
      R(g, x - h, y, h * 2, 7, shade);
      g.globalAlpha = 1;
    }
  }
  for (const dir of [-1, 1]) {
    if (dir === 1 ? !down : !up) continue;
    const y = dir === 1 ? 66 : 21;
    for (const side of [-1, 1]) {
      line(g, x, y + dir * 2 + 1, x + side * 4, y - dir + 1, INK);
      line(g, x, y + dir * 2, x + side * 4, y - dir, age === 3 ? TEAL : GOLD[2]);
    }
    R(g, x, y - 1, 1, 2, CREAM);
  }
  R(g, x - 13, 74, 26, 1, rail[0]);
  R(g, x - 12, 75, 24, 1, rail[3]);
}

export function bannisters(g: Ctx, x: number, age: Age) {
  const rail = age === 3 ? HULL : age === 2 ? STEEL : WOOD;
  const trim = age === 3 ? TEAL : age === 2 ? HULL[4] : GOLD[0];
  const wide = (v: number) => 11 + Math.floor(v / 17);
  for (const s of [-1, 1]) {
    for (let y = 8; y <= 67; y++) {
      const px = x + s * (wide(y) + 1);
      R(g, px - 2, y, 5, 1, INK);
      R(g, px - 1, y, 3, 1, rail[1]);
      R(g, px - 1, y, 1, 1, rail[3]);
      R(g, px, y, 1, 1, age >= 1 ? trim : rail[2]);
    }
    for (const y of [6, 33, 61]) {
      const u = x + s * (wide(y) + 1);
      R(g, u - 3, y + 3, 7, 11, INK);
      R(g, u - 2, y + 2, 5, 11, rail[1]);
      R(g, u - 1, y + 4, 2, 8, rail[2]);
      R(g, u - 2, y + 11, 5, 1, rail[3]);
      R(g, u - 3, y + 2, 7, 2, trim);
      R(g, u - 3, y, 7, 3, rail[0]);
      R(g, u - 2, y, 5, 2, rail[3]);
      if (y === 61) {
        ell(g, u, y - 3, 3, 3, rail[0]);
        ell(g, u, y - 3, 2, 2, trim);
        R(g, u - 1, y - 4, 2, 1, CREAM);
      }
    }
  }
}
