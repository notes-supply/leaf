/** Trace the sky at dusk. The finished print keeps the silhouette of the stars
 * the rider flew, above the same stretch of roofs. No screen grab or player text. */
import { mix, whole } from "@sequoia-leaf/core";
import { COLUMNS, type Flight, type fly } from "@sequoia-leaf/core/kites.ts";
import { BARK, CREAM, GOLD, INK, PAPER, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, R } from "@sequoia-leaf/kit/pix.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, type Pt } from "@sequoia-leaf/kit/util.ts";
import type { Town } from "@sequoia-leaf/world";

import type { Kite } from "../country/kites.ts";
import { H, skyline, W } from "./kite-sky.ts";
import { streamers, trinket } from "./kite.ts";
import { PAL } from "./pal.ts";
import { dye, silk } from "./silk.ts";

const moon = () =>
  bitmap(
    [
      ".....Y",
      "...Yw",
      "..Yww",
      ".Yww",
      ".www",
      "Ywww",
      "Ywwww",
      "Ywwww......Y",
      ".wwwYw....wY",
      ".Ywwwwwwwww",
      "..YwwwwwwY",
      "...YwwwwY",
      ".....YY",
    ],
    PAL,
  );

function thread(g: Ctx, a: Pt, b: Pt, stitch: "dots" | "flown" | "fine" = "fine") {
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

export function flightArt(town: Town, kite: Kite, path: Flight) {
  const sky = skyline(town, kite);
  const sail = silk(kite);
  const pin = trinket(kite);
  const seed = dye(kite).thread;
  const crescent = moon();
  // Between two rows of stars, in a cell with no diagonal thread.
  const blank = [0, 1, 2, 3].find((i) => !path.lines.some(([a, b]) => a + b === COLUMNS + 1 + 2 * i));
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
    if (blank !== undefined) g.drawImage(crescent, 26 + blank * 32, 24);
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
      star(g, { x, y }, size + 1, INK);
      star(g, { x, y }, size, next ? GOLD[2] : used ? GOLD[1] : WATER[3]);
      if (next) star(g, { x, y }, 3, CREAM);
    }
    const a = at(from);
    const b = at(flight.at);
    const x = Math.round(a.x + (b.x - a.x) * progress);
    const y = Math.round(a.y + (b.y - a.y) * progress - Math.sin(Math.PI * progress) * 6);
    const s = Math.min(24 / sail.width, 22 / sail.height);
    const w = Math.round(s * sail.width);
    const h = Math.round(s * sail.height);
    thread(g, { x, y: y + 3 }, { x: x - 4, y: y + 15 });
    g.drawImage(pin, x - 7, y + 12, 6, 6);
    g.drawImage(sail, x - Math.floor(w / 2), y - Math.floor(h / 2), w, h);
  }

  const point = (p: number) => ({ x: 86 + Math.round(at(p).x * 0.4), y: 7 + Math.round(at(p).y * 0.4) });
  function print(g: Ctx) {
    R(g, 0, 0, W, H, PAPER[2]);
    R(g, 3, 3, W - 6, H - 19, BARK[1]);
    // Crop the horizon at native size. Scaling down smudges the lights in Firefox.
    g.drawImage(sky, 4, 18, W - 8, H - 21, 4, 4, W - 8, H - 21);
    g.drawImage(crescent, 12, 11);
    for (const [a, b] of path.lines) thread(g, point(a), point(b));
    for (const p of stars) star(g, point(p), 2, CREAM);
    thread(g, { x: 49, y: 36 }, { x: 86, y: 70 });
    thread(g, { x: 86, y: 70 }, { x: 109, y: 84 });
    g.save();
    g.translate(50, 37);
    g.scale(2, 2);
    streamers(g, kite, pin, 0, -2, seed % 7, true);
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
