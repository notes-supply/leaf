/** Cut the two building sites out of the same rock a visitor sees before a delivery. */
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, pick, rng } from "@sequoia-leaf/kit/util.ts";

import { glow } from "./glow.ts";
import { type Grove, GROVES, plant } from "./island-groves.ts";
import type { Bank, Fall, IslandShape, Islet } from "./island-shape.ts";

type Draw = () => number;

function islet(g: Ctx, { x, y, radius: r }: Islet, grove: Grove, rand: Draw) {
  const { rock, grass } = grove;
  for (let dx = -r; dx < r; dx += 2) {
    const h = Math.ceil(1 + (r - Math.abs(dx)) * (0.6 + rand() * 0.43));
    R(g, x + dx, y, 2, h + 1, INK);
    R(g, x + dx, y, 2, h, dx > 0 ? rock[0] : rock[1]);
    R(g, x + dx, y, 1, Math.ceil(h * 0.68), dx > 0 ? rock[1] : rock[2]);
  }
  ell(g, x, y, r + 1, 2, grass[0]);
  ell(g, x, y - 1, r, 2, grass[2]);
  R(g, x - r + 2, y - 2, r, 1, grass[3]);
  if (r > 8) plant(g, grove, x + 4, y - 1, 7, rand);
  if (r > 6 || rand() < 0.5) plant(g, grove, x - 1, y - 1, r + 3, rand);
  else R(g, x - 1, y - 4, 2, 3, grove.leaf[3]);
  // The fragments drifting off the base catch the sunset.
  if (r > 7) {
    R(g, x - 6, y + r, 3, 2, rock[1]);
    R(g, x - 6, y + r, 2, 1, rock[3]);
    R(g, x + 3, y + r + 2, 1, 1, GOLD[2]);
  }
}

function ledge(g: Ctx, b: Bank, grove: Grove, rand: Draw) {
  const { rock, grass } = grove;
  for (const [i, rim] of b.edge.entries()) R(g, b.left + i - 1, rim - 1, 3, (b.foot[i] ?? rim) - rim + 3, INK);
  let joint = 0;
  let face: string = rock[1];
  for (const [i, rim] of b.edge.entries()) {
    const x = b.left + i;
    const floor = b.foot[i] ?? rim;
    const top = b.lawn[i] ?? rim;
    const h = rim - top;
    if (i >= joint) {
      joint = i + 3 + Math.floor(rand() * 6);
      face = rand() < 0.6 ? rock[1] : rock[0];
    }
    const cut = joint - i;
    const light = cut === 2 ? rock[2] : cut === 1 ? rock[0] : face;
    const cliff = floor - rim;
    R(g, x, rim, 1, cliff, light);
    if (cut === 2) R(g, x, rim, 1, Math.ceil(cliff * 0.48), rock[3]);
    if (cliff > 13) {
      const vein = rim + 5 + Math.round(2 * Math.cos(i / 6));
      R(g, x, vein, 1, 2, rock[0]);
      R(g, x, vein + 2, 1, 1, cut < 3 ? rock[3] : rock[2]);
    }
    R(g, x, rim + Math.floor(cliff * 0.76), 1, Math.ceil(cliff * 0.2), rock[0]);
    if (cliff > 10 && rand() < 0.18)
      R(g, x, rim + Math.floor(rand() * (cliff - 5)) + 2, 1, 2, rand() < 0.6 ? rock[3] : GOLD[2]);
    // Light across the top and a darker root layer under the grass.
    R(g, x, top - h, 1, 2 * h + 3, grass[0]);
    R(g, x, top - h, 1, 2 * h, grass[1]);
    R(g, x, top - h, 1, Math.max(1, 2 * h - 3), grass[2]);
    R(g, x, top - h, 1, 1, grass[3]);
    if (h > 4) {
      R(g, x, top + Math.floor((rand() * 2 - 1) * (h - 3)), 1, 1, rand() < 0.55 ? grass[3] : grass[1]);
      if (rand() < 0.4) R(g, x, rim, 1, Math.floor(rand() * 6) + 1, grass[0]);
    }
  }
  for (let x = b.left + 3; x < b.right - 3; x += 4) {
    if (rand() > 0.29) continue;
    const y = b.edge[x - b.left] ?? 0;
    const h = Math.floor(rand() * Math.min(126 - y, 16)) + 2;
    R(g, x, y - 2, 1, h, grass[0]);
    for (let i = 0; i < h - 2; i += 3) R(g, x + (i % 2 ? -1 : 1), y + i, 1, 2, i % 2 ? grass[2] : grass[1]);
    R(g, x, y + h - 2, 1, 1, grove.leaf[3]);
  }
}

function stream(g: Ctx, b: Bank, fall: Fall, rand: Draw) {
  const { x, y, width, length } = fall;
  for (let i = 0; i < width; i++) {
    const p = x + i;
    const top = (b.lawn[p - b.left] ?? y) + 1;
    const mist = length - Math.floor(rand() * 8);
    const col = pick(["#90fae9", "#5acddd", "#339ebb", "#427cb0"], rand());
    R(g, p, top, 1, y - top + 1, i < width / 2 ? "#7ce4da" : "#2fa5c0");
    R(g, p, y, 1, mist, col);
    R(g, p, y, 1, 2 + Math.floor(rand() * 4), "#d5fff9");
    R(g, p, y + Math.floor(mist * 0.6), 1, Math.ceil(mist * 0.4), "#635baf90");
    R(g, p, y + mist, 1, Math.floor(rand() * 8) + 1, col + "66");
  }
}

function trail(g: Ctx, shape: IslandShape) {
  const a = shape.west;
  const b = shape.east;
  const [bank, other] = shape.banks;
  if (!bank) return;
  for (let x = a.x; x <= b.x; x++) {
    const bridge = other && x > bank.right - 4 && x < other.left + 4;
    const s = other ? (x - bank.right + 4) / (other.left - bank.right + 8) : 0;
    const ground = other && x >= other.left ? other : bank;
    const y = bridge ? Math.round(a.y + (b.y - a.y) * s + 10 * s * (1 - s)) : (ground.lawn[x - ground.left] ?? a.y);
    if (!bridge) {
      R(g, x, y, 1, 4, "#bc7848");
      R(g, x, y, 1, 3, "#f9ce79");
      if (x % 4 === 0) R(g, x, y + 1, 1, 1, "#d39350");
    } else {
      R(g, x, y - 4, 1, 1, INK);
      if (x % 5 === 0) R(g, x, y - 4, 1, 7, INK);
      R(g, x, y, 1, 5, INK);
      R(g, x, y, 1, 3, x % 3 ? "#ebac5c" : "#915039");
      R(g, x, y, 1, 1, GOLD[2]);
    }
    if (x === a.x + 20 || x === b.x - 20) {
      R(g, x, y - 5, 1, 8, INK);
      R(g, x - 1, y - 7, 3, 4, "#713f40");
      R(g, x, y - 6, 1, 2, CREAM);
      glow(g, x, y - 5, 6, "#ffbf4499");
    }
  }
}

/** Strung below the wooden span, or from the crown of the stone arch. */
function lantern(g: Ctx, x: number, y: number, drop: number) {
  const foot = y + drop;
  R(g, x, y, 1, drop, INK);
  R(g, x - 2, foot - 2, 5, 6, INK);
  R(g, x - 1, foot - 3, 3, 8, INK);
  R(g, x - 1, foot - 1, 3, 4, "#ec6d43");
  R(g, x, foot - 1, 1, 3, CREAM);
  R(g, x - 1, foot - 2, 3, 1, GOLD[1]);
  glow(g, x, foot, 8, "#ffaf4299");
}

function under(g: Ctx, shape: IslandShape, grove: Grove) {
  const [b] = shape.banks;
  if (!b) return;
  if (shape.rock === "twins") {
    const x = Math.floor((shape.west.x + shape.east.x) / 2);
    const y = Math.round((shape.west.y + shape.east.y) / 2);
    lantern(g, x, y + 5, 9);
  } else if (shape.rock === "arch") {
    const mid = Math.floor(b.foot.length / 2);
    const crown = Math.min(...b.foot.slice(mid - 12, mid + 13));
    const x = b.foot.indexOf(crown, mid - 12);
    if (crown < 111) lantern(g, b.left + x, crown, 10);
  } else if (shape.rock === "reef") {
    // This shallow island sheds a necklace of small, faceted fragments.
    for (let i = 8; i < b.foot.length - 5; i += 11) {
      const x = b.left + i;
      const y = (b.foot[i] ?? 100) + 10;
      if (shape.falls.some((f) => x >= f.x - 3 && x <= f.x + f.width + 3)) continue;
      for (let j = 0; j < 7; j++) {
        const w = Math.min(j, 6 - j);
        R(g, x - w, y + j, 2 * w + 1, 1, grove.rock[0]);
        R(g, x - w, y + j, w + 1, 1, grove.rock[2]);
      }
      R(g, x - 2, y + 2, 2, 2, grove.rock[3]);
    }
  }
}

export function paintLand(g: Ctx, shape: IslandShape) {
  const rand = rng(shape.seed ^ 0x6bb2a743);
  const grove = pick(GROVES, rand());
  for (const s of shape.islets) islet(g, s, grove, rand);
  for (const b of shape.banks) {
    ledge(g, b, grove, rand);
    for (const fall of shape.falls) if (fall.x >= b.left && fall.x <= b.right) stream(g, b, fall, rand);
    // Keep the large growth clear of the cargo, even before either site is occupied.
    for (let x = b.left + 3; x < b.right - 2; x += Math.floor(rand() * 6) + 4) {
      const room = Math.min(Math.abs(shape.east.x - x), Math.abs(shape.west.x - x));
      const y = b.lawn[x - b.left] ?? 0;
      if (x > shape.west.x && x < shape.east.x) continue;
      if (room > 20) plant(g, grove, x, y - 1, 7 + Math.floor(rand() * Math.min(17, room - 14)), rand);
      else {
        const base = y + 5;
        R(g, x, base - 1, 1, 2, grove.grass[0]);
        R(g, x - 1, base - 2, 2, 1, rand() < 0.5 ? grove.leaf[3] : GOLD[2]);
      }
    }
  }
  trail(g, shape);
  under(g, shape, grove);
}
