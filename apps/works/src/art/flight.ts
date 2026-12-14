/** Trace the sky at dusk. The finished print keeps the silhouette of the stars
 * the rider flew, above the same stretch of roofs. No screen grab or player text. */
import { mix, whole } from "@sequoia-leaf/core";
import { COLUMNS, type Flight, type fly } from "@sequoia-leaf/core/kites.ts";
import { BARK, CREAM, EARTH, GOLD, INK, PAPER, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, R } from "@sequoia-leaf/kit/pix.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas, must, type Pt } from "@sequoia-leaf/kit/util.ts";
import type { Town } from "@sequoia-leaf/world";

import { type Kite, stowaway } from "../country/kites.ts";
import { H, LIFT, skyline, W } from "./kite-sky.ts";
import { streamers, trinket } from "./kite.ts";
import { PAL } from "./pal.ts";
import { dye, silk } from "./silk.ts";

export const PRINT_SCALE = 6;

// Boots on the boards, the brass reel in both hands.
const keeper = [
  ".........k",
  "........krk",
  ".......krrRk",
  ".......krrRk",
  "......kwrrRRk",
  ".....kRRRRRRRk",
  "......kccCCkk",
  ".....kccqCCk",
  "..kkk.kwwwCk",
  ".koyok.wwWmmk",
  "kywyyckwWummk",
  ".koyocummmmmk",
  "..kkk.kmmbbmk",
  "......kbyybbk",
  "......kmmmmmkk",
  "......kbbkkbbk",
  ".....kBBBkkBBbk",
  ".....kkkkkkkkkk",
];

function reel(g: Ctx) {
  R(g, 96, 81, 60, 6, INK);
  R(g, 96, 81, 60, 1, PAPER[0]);
  R(g, 97, 82, 59, 2, BARK[2]);
  for (const x of [98, 124, 150]) {
    R(g, x, 79, 3, 8, INK);
    R(g, x, 79, 3, 1, EARTH[2]);
  }
  g.drawImage(bitmap(keeper, PAL), 103, 64);
}

// Firefox softens the cloth when it shrinks a canvas, even with smoothing off.
// Take the centre pixel of each patch once when turning the page.
function small(src: HTMLCanvasElement, w: number, h: number) {
  const { c, g } = makeCanvas(w, h);
  const old = must(src.getContext("2d")).getImageData(0, 0, src.width, src.height);
  const next = g.createImageData(w, h);
  const ink = new Uint32Array(old.data.buffer);
  const out = new Uint32Array(next.data.buffer);
  for (let y = 0; y < h; y++) {
    const row = Math.floor(((y + 0.5) * src.height) / h) * src.width;
    for (let x = 0; x < w; x++) out[y * w + x] = ink[row + Math.floor(((x + 0.5) * src.width) / w)] ?? 0;
  }
  g.putImageData(next, 0, 0);
  return c;
}

function thread(g: Ctx, a: Pt, b: Pt, stitch: "dots" | "flown" | "fine" = "fine") {
  // Paint downhill so a dash's shadow can't cover the previous pixel.
  if (a.y > b.y) [a, b] = [b, a];
  const size = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  for (let pass = stitch === "flown" ? 0 : 1; pass < 2; pass++) {
    for (let i = 0; i < size; i++) {
      if (stitch === "dots" && i % 5 > 1) continue;
      const x = Math.round(a.x + ((b.x - a.x) * i) / size);
      const y = Math.round(a.y + ((b.y - a.y) * i) / size);
      if (pass === 0) R(g, x - 1, y - 1, 4, 4, INK);
      else {
        const w = stitch === "flown" ? 2 : 1;
        R(g, x, y + 1, w, 1, stitch === "dots" ? INK : GOLD[0]);
        R(g, x, y, w, 1, stitch === "dots" ? CREAM : GOLD[2]);
      }
    }
  }
}

function star(g: Ctx, p: Pt, size: number, colour: string) {
  const { x, y } = p;
  R(g, x - size, y, size * 2 + 1, 1, colour);
  R(g, x, y - size, 1, size * 2 + 1, colour);
  if (size > 2) R(g, x - 1, y - 1, 3, 3, colour);
  R(g, x, y, 1, 1, CREAM);
}

export function flightArt(town: Town, kite: Kite, path: Flight, sky = skyline(town)) {
  const sail = silk(kite);
  const pin = trinket(kite);
  const s = Math.min(24 / sail.width, 22 / sail.height);
  const w = Math.round(s * sail.width);
  const h = Math.round(s * sail.height);
  const cursor = small(sail, w, h);
  const tail = small(pin, 6, 6);
  const seed = dye(kite).thread;
  const stars = [...new Set(path.lines.flat())].toSorted((a, b) => a - b);
  const at = (p: number) => {
    const j = mix(seed, p);
    return {
      x: 16 + (p % COLUMNS) * 32 + (j % 5) - 2,
      y: 16 + Math.floor(p / COLUMNS) * 30 + ((j >> 8) & 3) - 1,
    };
  };

  function draw(g: Ctx, flight: NonNullable<ReturnType<typeof fly>>, from: number, progress: number) {
    g.drawImage(sky, 0, 0);
    for (const line of path.lines) {
      const open = flight.open.includes(line);
      thread(g, at(line[0]), at(line[1]), open ? "dots" : "flown");
    }
    for (const p of stars) {
      const next = flight.next.includes(p);
      const used = !flight.open.some(([a, b]) => a === p || b === p);
      const { x, y } = at(p);
      // A bright halo marks a star within reach. A sewn star turns gold.
      const size = next ? 6 : used ? 3 : 4;
      R(g, x - size - 1, y - 1, size * 2 + 3, 3, INK);
      R(g, x - 1, y - size - 1, 3, size * 2 + 3, INK);
      R(g, x - 2, y - 2, 5, 5, INK);
      star(g, { x, y }, size, next ? GOLD[2] : used ? GOLD[1] : WATER[3]);
      if (next) star(g, { x, y }, 3, CREAM);
    }
    const a = at(from);
    const b = at(flight.at);
    const x = Math.round(a.x + (b.x - a.x) * progress);
    const y = Math.round(a.y + (b.y - a.y) * progress - Math.sin(Math.PI * progress) * 6);
    thread(g, { x, y: y + 3 }, { x: x - 4, y: y + 15 });
    g.drawImage(tail, x - 7, y + 12);
    g.drawImage(cursor, x - Math.floor(w / 2), y - Math.floor(h / 2));
  }

  const point = (p: number) => ({ x: 86 + Math.round(at(p).x * 0.4), y: 7 + Math.round(at(p).y * 0.4) });
  function print(g: Ctx) {
    R(g, 0, 0, W, H, PAPER[2]);
    R(g, 3, 3, W - 6, H - 19, BARK[1]);
    // Crop the horizon at native size. Scaling down smudges the lights in Firefox.
    g.drawImage(sky, 4, 18 + LIFT, W - 8, H - 21, 4, 4, W - 8, H - 21);
    for (const [a, b] of path.lines) thread(g, point(a), point(b));
    for (const p of stars) star(g, point(p), 2, CREAM);
    // Centre the bridle on the sail itself, below any passenger.
    const seam = stowaway(kite) ? 45 : 37;
    const knot = { x: 87, y: 55 };
    thread(g, { x: 44, y: seam + 5 }, knot);
    thread(g, kite.cut === "Whale" ? { x: 73, y: seam - 2 } : { x: 56, y: seam - 4 }, knot);
    thread(g, knot, { x: 95, y: 65 });
    thread(g, { x: 95, y: 65 }, { x: 106, y: 74 });
    R(g, knot.x - 1, knot.y - 1, 3, 3, BARK[1]);
    R(g, knot.x, knot.y, 1, 1, GOLD[2]);
    reel(g);
    g.save();
    g.translate(50, 37);
    g.scale(2, 2);
    streamers(g, kite, pin, 0, 0, seed % 7, true);
    g.drawImage(sail, -Math.floor(sail.width / 2), -Math.floor(sail.height / 2));
    g.restore();
    for (let x = 1; x < W; x += 4) {
      R(g, x, 0, 2, 1, GOLD[0]);
      R(g, x, H - 1, 2, 1, GOLD[0]);
    }
    const words = { shadow: false, colour: INK } as const;
    const name = write(g, town.name, 5, H - 15, words);
    const title = `${kite.cut} kite No. ${whole(kite.n)}`;
    const short = widthOf(g, title) + name + 15 > W;
    write(g, short ? `No. ${whole(kite.n)}` : title, W - 5, H - 15, { ...words, align: "right", colour: BARK[2] });
  }
  return { draw, print, stars, at };
}
