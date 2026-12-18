/** A material is a small repeating surface. Keep its grain in building
 * coordinates, so a wall can come out without a stripe where it stood.
 *
 * Boards are the yard's bark browns, laid as a carpenter lays them: one width,
 * many lengths, each end nailed, the odd board darker where it was replaced.
 * Wool is a rag rug, woven in bands, bound where it stops and fringed at its
 * two ends. */
import type { Flooring, Mosaic, Tile } from "@sequoia-leaf/core/interiors.ts";
import { BARK, EARTH, GREEN, INK, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, makeCanvas, pick, vnoise } from "@sequoia-leaf/kit/util.ts";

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
  oak: { gap: BARK[0], grain: BARK[1], faces: [BARK[2], BARK[3]], lit: BARK[3], odd: BARK[1] },
  birch: { gap: BARK[1], grain: EARTH[0], faces: [EARTH[1], EARTH[2]], lit: EARTH[2], odd: BARK[2] },
  walnut: { gap: INK, grain: BARK[0], faces: [BARK[1], BARK[2]], lit: BARK[3], odd: BARK[0] },
} as const;
/** Joint, faces from most to fewest, lit edge. */
const stone = {
  limestone: { joint: STONE[1], faces: [STONE[2], EARTH[2], STONE[3]], lit: PAPER[0] },
  slate: { joint: IRON[0], faces: [IRON[2], IRON[1], IRON[3]], lit: IRON[4] },
  terracotta: { joint: BARK[0], faces: [BARK[2], CLAY[0], BARK[3]], lit: BARK[4] },
} as const;

/** Flagstones as a mason sets them: courses of a few depths, stones of any length, the odd one cracked. */
function flags(g: Ctx, key: "limestone" | "slate", seed: number) {
  const { joint, faces, lit } = stone[key];
  R(g, 0, 0, repeat, repeat, joint);
  const depths = [24, 18, 30, 20, 26, 22, 34, 18, 28, 36];
  let y = 0;
  for (const [r, deep] of depths.entries()) {
    let x = -Math.floor(hash(r, 0, seed) * 30);
    while (x < repeat) {
      const long = 18 + Math.floor(hash(x, r, seed + 1) * 26);
      const v = hash(r, x, seed + 2);
      const face = v > 0.85 ? faces[2] : v > 0.5 ? faces[1] : faces[0];
      for (const a of x < 0 ? [x, x + repeat] : x + long > repeat ? [x, x - repeat] : [x]) {
        R(g, a + 1, y + 1, long - 1, deep - 1, face);
        R(g, a + 1, y + 1, long - 2, 1, lit + "55");
        R(g, a + 1, y + deep - 1, long - 1, 1, joint + "88");
        // Pits in the stone along its grain.
        for (let k = 0; k < long / 7; k++) {
          const px = a + 3 + Math.floor(hash(k, x, seed + 3) * (long - 6));
          const py = y + 3 + Math.floor(vnoise(k, r, seed) * (deep - 6));
          R(g, px, py, 2, 1, joint + "66");
        }
        if (v < 0.07) {
          let cx = a + 4 + Math.floor(long / 3);
          for (let cy = y + 2; cy < y + deep - 2; cy++) {
            R(g, cx, cy, 1, 1, joint);
            if (hash(cx, cy, seed) > 0.6) cx += hash(cy, cx, seed) > 0.5 ? 1 : -1;
          }
        }
      }
      x += long;
    }
    y += deep;
  }
}

/** Fired quarry tiles: square, but each its own colour from the kiln, edges worn round, a few chipped. */
function quarry(g: Ctx, seed: number) {
  const { joint, faces, lit } = stone.terracotta;
  R(g, 0, 0, repeat, repeat, joint);
  for (let y = 0; y < repeat; y += TILE)
    for (let x = 0; x < repeat; x += TILE) {
      const v = hash(x, y, seed);
      const face = v > 0.82 ? faces[2] : v > 0.4 ? faces[0] : faces[1];
      R(g, x + 1, y + 1, TILE - 2, TILE - 2, face);
      R(g, x + 2, y, TILE - 4, 1, face);
      R(g, x, y + 2, 1, TILE - 4, face);
      R(g, x + 2, y + 1, TILE - 5, 1, lit + "66");
      if (v < 0.1) R(g, x + TILE - 4, y + TILE - 4, 3, 3, joint);
      for (let k = 0; k < 3; k++)
        R(
          g,
          x + 3 + Math.floor(hash(k, x + y, seed) * 9),
          y + 4 + Math.floor(hash(x + y, k, seed) * 8),
          1,
          1,
          BARK[0] + "55",
        );
    }
}

/** Chequer laid in two stones, the pale one worn grey in the walking line, chips at a few corners. */
function chequer(g: Ctx, seed: number) {
  R(g, 0, 0, repeat, repeat, IRON[0]);
  for (let y = 0; y < repeat; y += TILE)
    for (let x = 0; x < repeat; x += TILE) {
      const pale = ((x + y) / TILE) % 2 === 0;
      const v = hash(x, y, seed);
      const face = pale ? (v > 0.7 ? STONE[1] : EARTH[1]) : v > 0.85 ? IRON[2] : IRON[1];
      R(g, x + 1, y + 1, TILE - 1, TILE - 1, face);
      R(g, x + 1, y + 1, TILE - 2, 1, pale ? EARTH[2] : IRON[2]);
      if (v < 0.08) R(g, x + 1, y + TILE - 3, 3, 2, IRON[0]);
      if (pale)
        for (let k = 0; k < 4; k++)
          R(g, x + 2 + Math.floor(hash(k, x, seed) * 11), y + 3 + Math.floor(hash(y, k, seed) * 11), 2, 1, EARTH[0]);
    }
}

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
      const face = tone > 0.96 ? wood.odd : tone > 0.7 ? wood.faces[1] : wood.faces[0];
      for (const a of x < 0 ? [x, x + repeat] : x + span > repeat ? [x, x - repeat] : [x]) {
        R(g, a + 1, y, span - 1, row - 1, face);
        // A few long streaks of grain per board, drifting across it as the tree grew.
        const streaks = 1 + Math.floor(hash(n, r, seed + 3) * 3);
        for (let q = 0; q < streaks; q++) {
          const from = Math.floor(hash(n, q, seed + 4) * (span - 8));
          const long = 6 + Math.floor(hash(q, n, seed + 5) * Math.min(22, span - from - 4));
          for (let k = 0; k < long; k++) {
            const lane = 2 + Math.floor(vnoise((from + k) / 11, r * 3.1 + q, seed) * (row - 5));
            R(g, a + 2 + from + k, y + lane, 1, 1, wood.grain);
          }
        }
        if (face !== wood.odd && hash(r, n, seed + 6) > 0.9) {
          const kx = a + 4 + Math.floor(hash(n, r, seed + 7) * (span - 10));
          R(g, kx, y + 3, 3, 2, wood.grain);
          R(g, kx + 1, y + 3, 1, 1, wood.gap);
        }
        if (face === wood.faces[1]) R(g, a + 1, y, span - 1, 1, wood.lit);
        // A nail at each end of the board, a second where the board had sprung.
        R(g, a + 2, y + 2, 1, 1, wood.grain);
        R(g, a + span - 2, y + 4, 1, 1, wood.grain);
        if (hash(n, r, seed + 8) > 0.7) R(g, a + span - 2, y + 2, 1, 1, wood.grain);
      }
      x += span;
      n++;
    }
  }
}

/** Bands of torn cloth, each a few rows deep, flecked with the strip woven in beside it. */
const RAGS = [SKY[0], WATER[0], SKY[1], CLAY[0], SKY[2], GREEN[0], BARK[2], IRON[1]] as const;
const FLECKS = [WATER[0], SKY[2], CLAY[0], GREEN[0], IRON[2]] as const;
export function ragAt(v: number) {
  const band = Math.floor(v / 5);
  const lead = hash(band, 0, 41);
  // Mostly the deep night colours; the warm strips are the few the weaver had to hand.
  const main = lead < 0.4 ? RAGS[1] : lead < 0.75 ? RAGS[0] : lead < 0.9 ? RAGS[2] : RAGS[7];
  const fleck = pick(FLECKS, hash(band, 1, 41));
  const thin = hash(band, 2, 41) > 0.9 ? (hash(band, 3, 41) > 0.5 ? RAGS[3] : RAGS[6]) : null;
  return { main, fleck, thin };
}

function wool(g: Ctx) {
  for (let y = 0; y < repeat; y++) {
    const { main, fleck, thin } = ragAt(y);
    const colour = thin && y % 5 === 2 ? thin : main;
    R(g, 0, y, repeat, 1, colour);
    // Each pass of the weft shows as short stitches, offset row to row.
    for (let x = (y * 3) % 4; x < repeat; x += 4) {
      if (hash(x, y, 43) < 0.08) R(g, x, y, 2, 1, fleck);
      else if (hash(x, y, 44) < 0.25) R(g, x, y, 1, 1, colour === main ? INK + "22" : main);
    }
  }
}

function surface(key: Flooring) {
  const { c, g } = makeCanvas(repeat, repeat);
  if (key === "woven") wool(g);
  else if (key === "oak" || key === "walnut" || key === "birch") boards(g, key, key.length * 131);
  else if (key === "limestone" || key === "slate") flags(g, key, key.length * 71);
  else if (key === "terracotta") quarry(g, 83);
  else chequer(g, 89);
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

/** Where painted wool stops it is bound in a darker strip, as a fitted carpet is. */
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

export function flooring(g: Ctx, key: Flooring, w: number, h: number, origin: Tile, patches?: Mosaic) {
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= w || j >= h ? null : (patches?.[j]?.[i] ?? key));
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) material(g, at(i, j) ?? key, i * TILE, j * TILE, origin.x + i, origin.y + j);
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
    }
}
