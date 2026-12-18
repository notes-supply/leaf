/** A material is a small repeating surface. Keep its grain in building
 * coordinates, so a wall can come out without a stripe where it stood.
 *
 * Boards are the yard's bark browns, laid as a carpenter lays them: one width,
 * many lengths, each end nailed, the odd board darker where it was replaced.
 * Wool is a rag rug, woven in bands, bound where it stops and fringed at its
 * two ends. */
import type { Flooring, Mosaic, Tile } from "@sequoia-leaf/core/interiors.ts";
import { BARK, CREAM, EARTH, GREEN, INK, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, makeCanvas, pick, rng, vnoise } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { CLAY, IRON } from "../art/pal.ts";

export const materials: Record<Flooring, string> = {
  oak: "Oak",
  birch: "Birch",
  walnut: "Walnut",
  checker: "Chequer",
  limestone: "Limestone",
  slate: "Slate",
  terracotta: "Terracotta",
  woven: "Wool",
};

const repeat = TILE * 16;

/** Gap, grain, face, lit face, and the rare replaced board. */
const woods = {
  oak: { gap: BARK[0], grain: BARK[1], faces: [BARK[2], BARK[3]], lit: BARK[4], odd: BARK[1] },
  birch: { gap: BARK[1], grain: EARTH[0], faces: [EARTH[1], EARTH[2]], lit: PAPER[0], odd: BARK[3] },
  walnut: { gap: INK, grain: BARK[0], faces: [BARK[1], BARK[2]], lit: BARK[3], odd: SKY[1] },
} as const;
const stone = {
  limestone: ["#a7957d", "#b8a58d", "#baa992", "#b7a58f", "#beac92"],
  slate: ["#48565c", "#536469", "#56686b", "#556468", "#56666a"],
  terracotta: ["#934d3d", "#a75a44", "#a95d46", "#ab6048", "#a55a45"],
  checker: ["#675656", "#aa9276", "#55696a"],
} as const;

/** One row of boards: where each board starts and ends, with nails at each end. */
function boards(g: Ctx, kind: keyof typeof woods, seed: number) {
  const wood = woods[kind];
  const row = TILE / 2;
  R(g, 0, 0, repeat, repeat, wood.gap);
  for (let y = 0, r = 0; y < repeat; y += row, r++) {
    // Lengths from 3 to 9 half tiles. A run of short boards is a patch somebody mended.
    let x = -Math.floor(hash(r, 3, seed) * 48);
    let n = 0;
    while (x < repeat) {
      const span = (3 + Math.floor(hash(r, n, seed + 1) ** 1.6 * 7)) * (TILE / 2);
      const tone = hash(n, r, seed + 2);
      const face = tone > 0.93 ? wood.odd : tone > 0.48 ? wood.faces[1] : wood.faces[0];
      for (const a of x < 0 ? [x, x + repeat] : x + span > repeat ? [x, x - repeat] : [x]) {
        R(g, a + 1, y, span - 1, row - 1, face);
        // Grain follows the board, bending a little round where the knot was.
        for (let k = 0; k < span - 3; k++) {
          const v = vnoise((a + k) / 9, r * 3.1, seed);
          const lane = 1 + Math.floor(v * (row - 3));
          if (hash(a + k, r, seed + 4) < 0.55) R(g, a + 2 + k, y + lane, 1, 1, wood.grain);
        }
        if (face !== wood.odd && hash(r, n, seed + 5) > 0.86) {
          const kx = a + 4 + Math.floor(hash(n, r, seed + 6) * (span - 10));
          R(g, kx, y + 3, 3, 2, wood.grain);
          R(g, kx + 1, y + 3, 1, 1, wood.gap);
        }
        R(g, a + 1, y, span - 1, 1, face === wood.faces[1] ? wood.lit : wood.faces[1]);
        R(g, a + 1, y + row - 2, span - 1, 1, wood.grain);
        // Two nails at each end of the board, one sometimes sunk deeper than the other.
        for (const nx of [a + 2, a + span - 2]) {
          R(g, nx, y + 2, 1, 1, wood.gap);
          if (hash(nx, r, seed + 7) > 0.3) R(g, nx, y + row - 3, 1, 1, wood.gap);
        }
      }
      x += span;
      n++;
    }
  }
}

/** Bands of torn cloth, each a few rows deep, flecked with the strip woven in beside it. */
const RAGS = [WATER[0], SKY[1], WATER[1], CLAY[0], SKY[2], GREEN[0], PAPER[0], IRON[2]] as const;
export function ragAt(v: number) {
  const band = Math.floor(v / 5);
  const lead = hash(band, 0, 41);
  // Mostly the two deep blues; the warm strips are the few the weaver had to hand.
  const main = lead < 0.34 ? RAGS[0] : lead < 0.62 ? RAGS[1] : lead < 0.74 ? RAGS[2] : lead < 0.84 ? RAGS[5] : RAGS[7];
  const fleck = pick(RAGS, hash(band, 1, 41));
  const thin = hash(band, 2, 41) > 0.82 ? (hash(band, 3, 41) > 0.5 ? RAGS[3] : RAGS[6]) : null;
  return { main, fleck, thin };
}

function wool(g: Ctx) {
  for (let y = 0; y < repeat; y++) {
    const { main, fleck, thin } = ragAt(y);
    const colour = thin && y % 5 === 2 ? thin : main;
    R(g, 0, y, repeat, 1, colour);
    // Each pass of the weft shows as short stitches, offset row to row.
    for (let x = (y * 3) % 4; x < repeat; x += 4) {
      if (hash(x, y, 43) < 0.18) R(g, x, y, 2, 1, fleck);
      else if (hash(x, y, 44) < 0.4) R(g, x, y, 1, 1, colour === main ? INK + "33" : main);
    }
  }
}

function surface(key: Flooring) {
  const { c, g } = makeCanvas(repeat, repeat);
  const random = rng(297);
  if (key === "woven") wool(g);
  else if (key === "oak" || key === "walnut" || key === "birch") boards(g, key, key.length * 131);
  else {
    const [seam, ...shades] = stone[key];
    const step = key === "limestone" || key === "slate" ? TILE * 2 : TILE;
    R(g, 0, 0, repeat, repeat, seam);
    for (let y = 0; y < repeat; y += step)
      for (let x = 0; x < repeat; x += step) {
        const colour =
          key === "checker" ? (((x + y) / step) % 2 ? stone.checker[1] : stone.checker[2]) : pick(shades, random());
        R(g, x, y, step - 1, step - 1, colour);
        R(g, x + 1, y, step - 3, 1, "#fff5ce2d");
        R(g, x, y + 1, 1, step - 3, "#fff5ce1c");
        for (let i = 0; i < step / 4; i++)
          R(
            g,
            x + 2 + Math.floor(random() * (step - 6)),
            y + 2 + Math.floor(random() * (step - 5)),
            2,
            1,
            i % 2 ? "#451f301d" : "#fff2c918",
          );
      }
  }
  return c;
}

const cache = new Map<Flooring, HTMLCanvasElement>();
const wrap = (n: number) => ((n % repeat) + repeat) % repeat;

export function material(g: Ctx, key: Flooring, x: number, y: number, u: number, v: number) {
  let picture = cache.get(key);
  if (!picture) {
    picture = surface(key);
    cache.set(key, picture);
  }
  g.drawImage(picture, wrap(u * TILE), wrap(v * TILE), TILE, TILE, x, y, TILE, TILE);
}

/** Where wool stops it is bound in a darker strip, and at its two ends the warp hangs out as fringe. */
function binding(g: Ctx, x: number, y: number, sides: { n: boolean; s: boolean; w: boolean; e: boolean }) {
  const edge = BARK[0],
    tape = CLAY[0];
  if (sides.w) {
    R(g, x, y, 2, TILE, edge);
    R(g, x + 1, y, 1, TILE, tape);
  }
  if (sides.e) {
    R(g, x + TILE - 2, y, 2, TILE, edge);
    R(g, x + TILE - 2, y, 1, TILE, tape);
  }
  for (const [open, at] of [
    [sides.n, y],
    [sides.s, y + TILE - 2],
  ] as const) {
    if (!open) continue;
    R(g, x, at, TILE, 2, edge);
    R(g, x, at + (at === y ? 1 : 0), TILE, 1, tape);
  }
}

function fringe(g: Ctx, x: number, y: number, down: boolean, u: number) {
  for (let i = 1; i < TILE; i += 2) {
    const long = hash(u * TILE + i, y, 47) > 0.35 ? 2 : 1;
    R(g, x + i, down ? y + TILE : y - long, 1, long, hash(u * TILE + i, y, 48) > 0.2 ? PAPER[0] : STONE[3]);
  }
  R(g, x, down ? y + TILE : y - 1, TILE, 1, CREAM + "22");
}

export function flooring(g: Ctx, key: Flooring, w: number, h: number, origin: Tile, patches?: Mosaic) {
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= w || j >= h ? null : (patches?.[j]?.[i] ?? key));
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) material(g, at(i, j) ?? key, i * TILE, j * TILE, origin.x + i, origin.y + j);
  const ends: [number, number, boolean][] = [];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (at(i, j) !== "woven") continue;
      const sides = {
        n: at(i, j - 1) !== "woven",
        s: at(i, j + 1) !== "woven",
        w: at(i - 1, j) !== "woven",
        e: at(i + 1, j) !== "woven",
      };
      binding(g, i * TILE, j * TILE, sides);
      if (sides.n && j > 0) ends.push([i, j, false]);
      if (sides.s && j < h - 1) ends.push([i, j, true]);
    }
  for (const [i, j, down] of ends) fringe(g, i * TILE, j * TILE, down, origin.x + i);
}
