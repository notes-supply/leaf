/** Seen from inside, the frame is also the mask for sunlight on the floor.
 * The lamps and the hands of the clock are the only moving parts up here. */
import { CREAM, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import type { Hall } from "../era.ts";
import { glow } from "./glow.ts";
import { strut } from "./skyline.ts";
import { beacon, copper, hazard, plate, steel, trim, truss } from "./steel.ts";

const high = 85;
const bay = 128;
export const SUN_SLOPE = 0.32;
const reach = 154;
const clockY = -51;

function arch(g: Ctx, x: number) {
  // Brick spandrels above a segmental arch. The inner course follows
  // the curve while the courses above it stay horizontal.
  for (let i = -54; i <= 54; i++) {
    const bottom = -73 + Math.floor(88 - Math.sqrt(88 * 88 - i * i));
    for (let y = -76; y < bottom; y++) {
      const row = Math.floor((y + 76) / 5);
      const mortar = (y + 76) % 5 === 0 || (i + 64 + row * 6) % 12 === 0;
      R(g, x + i, y, 1, 1, mortar ? "#351e32" : row % 2 ? "#7a3a42" : "#85454e");
    }
    R(g, x + i, bottom, 1, 6, (i + 60) % 7 === 0 ? "#472338" : "#a55b50");
    R(g, x + i, bottom + 5, 1, 3, INK);
    R(g, x + i, bottom + 7, 1, 1, "#e49474");
    R(g, x + i, bottom + 8, 1, 3, "#281c398d");
  }
}

function bayFrame(g: Ctx, x: number, hall: Hall) {
  const { pipe } = trim[hall];
  const lead = hall === "brick" ? 14 : hall === "glass" ? 42 : 28;
  for (let dx = 0; dx < 54; dx += lead) {
    for (const a of dx === 0 ? [0] : [-dx, dx]) {
      R(g, x + a, -75, 2, 60, steel[1]);
      R(g, x + a + 1, -75, 1, 56, pipe + "91");
    }
  }
  if (hall !== "glass") {
    R(g, x - 55, -38, 112, 2, steel[1]);
    R(g, x - 55, -37, 112, 1, "#f7d8ac6a");
  }
  if (hall === "brick") arch(g, x);
  else if (hall === "brass") {
    for (const sign of [-1, 1]) {
      strut(g, x + sign * 52, -42, -sign * 32, -32, 3, INK);
      strut(g, x + sign * 52, -42, -sign * 32, -32, 1, copper[4]);
      for (let i = 0; i < 4; i++) R(g, x + sign * (31 + 6 * i), -73, 2, 7 + i * 6, copper[2]);
    }
    plate(g, x - 54, -67, 109, 6, copper);
  } else if (hall === "riveted") {
    for (const z of [-75, -65]) {
      R(g, x - 56, z, 112, 8, INK);
      R(g, x - 56, z + 1, 112, 5, copper[2]);
      R(g, x - 56, z + 2, 112, 1, copper[4]);
      for (let xx = -52; xx < 56; xx += 26) plate(g, x + xx, z, 6, 8);
    }
  } else {
    for (const s of [-1, 1]) {
      strut(g, x + s * 53, -53, -s * 45, -23, 3, steel[1]);
      strut(g, x + s * 53, -53, -s * 45, -23, 1, pipe);
    }
    R(g, x - 55, -64, 110, 2, steel[1]);
  }
}

function pier(g: Ctx, x: number, hall: Hall) {
  const heavy = hall === "riveted";
  const metal = heavy || hall === "brass" ? copper : steel;
  const wide = hall === "glass" ? 5 : heavy ? 15 : 10;
  for (const s of [-1, 1]) {
    strut(g, x, -46, 27 * s, -29, 5, INK);
    strut(g, x + 1, -46, 27 * s, -29, 2, metal[3]);
    strut(g, x + 1, -46, 27 * s, -29, 1, metal[4]);
  }
  R(g, x - wide, -76, wide * 2, 66, INK);
  if (hall === "brick") {
    for (let i = 0; i < 12; i++) {
      R(g, x - 9, -74 + i * 5, 18, 4, i % 2 ? "#80414c" : "#6b3542");
      R(g, x - 8, -74 + i * 5, 14, 1, "#985550");
      R(g, x + (i % 2 ? 4 : -3), -74 + i * 5, 1, 4, INK);
    }
  } else truss(g, x, -76, 61, heavy);
  if (heavy) {
    for (const xx of [x - 13, x + 7]) {
      R(g, xx, -76, 6, 62, copper[2]);
      R(g, xx + 1, -76, 2, 61, copper[4]);
    }
  }
  for (const z of [-75, -35, -23]) plate(g, x - wide - 2, z, wide * 2 + 4, 7, metal);
}

function dial(g: Ctx, x: number, hall: Hall) {
  const y = clockY;
  for (const s of [-1, 1]) {
    plate(g, x + s * 16 - 4, y - 3, 8, 7);
    R(g, x + 23 * s - 2, y - 2, 5, 5, INK);
    R(g, x + 23 * s - 1, y - 1, 3, 3, steel[2]);
  }
  ell(g, x, y, 16, 16, INK);
  ell(g, x, y, 14, 14, hall === "glass" ? steel[4] : copper[3]);
  ell(g, x, y, 12, 12, steel[0]);
  ell(g, x, y, 10, 10, "#e9c6a0");
  for (let n = 0; n < 12; n++) {
    const a = (n * Math.PI) / 6;
    R(g, x + Math.round(Math.cos(a) * 8), y + Math.round(Math.sin(a) * 8), 1, 1, INK);
  }
  strut(g, x - 1, y - 1, -3, -3, 2, steel[1]);
  R(g, x - 1, y - 1, 3, 3, steel[1]);
}

function hanging(g: Ctx, x: number, hall: Hall, on: boolean) {
  const { lamp } = trim[hall];
  const long = hall === "glass",
    b = long ? 23 : 12,
    y = hall === "brick" ? -44 : long ? -61 : -47;
  if (!on) {
    for (const k of [-1, 1]) {
      R(g, x + k * (b - 4), -75, 2, y + 71, INK);
      R(g, x + k * (b - 4), -75, 1, y + 71, steel[3]);
    }
    plate(g, x - b - 1, y - 7, b * 2 + 2, 8);
    R(g, x - b + 2, y, 2 * b - 4, 2, steel[4]);
    return;
  }
  R(g, x - b + 2, y, 2 * b - 4, 3, lamp);
  R(g, x - b + 4, y, 2 * b - 8, 2, CREAM);
  glow(g, x, y, 28, lamp + "90");
  const pool = g.createLinearGradient(0, y, 0, 66);
  pool.addColorStop(0, lamp + "32");
  pool.addColorStop(0.7, lamp + "10");
  pool.addColorStop(1, lamp + "00");
  g.fillStyle = pool;
  for (let v = y + 3; v < 66; v++) {
    const half = b - 3 + Math.floor((v - y) * 0.32);
    g.fillRect(x - half, v, half * 2, 1);
  }
  glow(g, x, 31, 53, lamp + "26");
}

/** Make a negative of the real windows, then lay the light from each
 * scanline on the deck. A post, the clock and a cable all cast their own
 * shadows. The afternoon sun is always at the left of the yard. */
function sunlight(g: Ctx, frame: HTMLCanvasElement) {
  const { c, g: mask } = makeCanvas(frame.width, high);
  const gold = mask.createLinearGradient(0, 5, 0, high - 10);
  gold.addColorStop(0, "#ffd98900");
  gold.addColorStop(0.5, "#ffc17430");
  gold.addColorStop(1, "#ffdf9740");
  mask.fillStyle = gold;
  mask.fillRect(0, 0, c.width, high);
  mask.globalCompositeOperation = "destination-out";
  mask.drawImage(frame, 0, 0);
  g.save();
  g.beginPath();
  g.rect(0, 0, c.width, reach);
  g.clip();
  for (let z = 0; z < reach; z++)
    g.drawImage(c, 0, high - 1 - Math.floor(z * 0.55), c.width, 1, Math.round(z * SUN_SLOPE), z, c.width, 1);
  g.restore();
}

export function gantry(g: Ctx, width: number, hall: Hall) {
  const mid = width / 2;
  const { c: frame, g: wall } = makeCanvas(width, high);
  const { c: light, g: lit } = makeCanvas(width, high + 92);
  for (const brush of [wall, lit]) brush.translate(0, high);
  const { stripe } = trim[hall];
  const metal = hall === "riveted" || hall === "brass" ? copper : steel;
  for (let x = mid - 320; x < width + 64; x += bay) if (x >= -64) bayFrame(wall, x, hall);
  for (let x = mid - 256; x <= width; x += bay) {
    if (x < 0) continue;
    pier(wall, x, hall);
    if (x === mid) dial(wall, x, hall);
    else {
      hanging(wall, x, hall, false);
      hanging(lit, x, hall, true);
    }
  }
  R(wall, 0, -85, width, 10, INK);
  for (let x = mid - 352; x < width; x += 64) plate(wall, x, -84, 64, 8, metal);
  R(wall, 0, -20, width, 2, INK);
  R(wall, 0, -20, width, 1, stripe);
  R(wall, 0, -14, width, 1, INK);
  for (let x = 3; x < width; x += 12) R(wall, x, -20, 2, 12, steel[1]);
  R(wall, 0, -10, width, 10, INK);
  for (let x = 0; x < width; x += 32) {
    plate(wall, x, -9, 32, 8);
    if (x % 64 === 0) hazard(wall, x + 8, -7, 2, stripe);
  }
  R(wall, 0, -11, width, 2, metal[4]);
  g.drawImage(frame, 0, -high);
  const sun = makeCanvas(width, reach);
  sunlight(sun.g, frame);
  const overhead = (ctx: Ctx, t: number, flash: number, powered: boolean) => {
    if (powered) ctx.drawImage(light, 0, -high);
    const a = (Math.floor(t * 2) * Math.PI) / 30;
    strut(ctx, mid, clockY, Math.round(7 * Math.sin(a)), -Math.round(7 * Math.cos(a)), 1, "#8d342b");
    const lamp = powered ? trim[hall].lamp : "#fe664b";
    for (const s of [-1, 1]) {
      R(ctx, mid + 23 * s - 1, clockY - 1, 3, 3, lamp);
      if (flash > 0 && powered) {
        ctx.globalAlpha = flash;
        beacon(ctx, mid + s * 23, clockY + 1, lamp);
        ctx.globalAlpha = 1;
      }
    }
  };
  return { sunlight: sun.c, overhead, lights: light };
}
