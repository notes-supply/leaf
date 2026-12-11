// The country's colours drawn back (`view/country.ts`), worked out in the page's workers: each block of tiles' ground
// averaged in the tints the page draws it in (`TINTS`), plain for the window's far look (the card lights it), and lit
// by the hills for the land past the window. Nothing here touches the document.
import { HEIGHT_STEP } from "@sequoia-leaf/world";

/** Each `block` by `block` tiles' colours averaged (RGBA, `side / block` a side), from a ground byte a tile. */
export function blockColours(ground: Uint8Array, side: number, tints: Uint8Array, block: number): Uint8Array {
  const q = side / block;
  const out = new Uint8Array(q * q * 4);
  const sum = new Float64Array(3);
  for (let j = 0; j < q; j++)
    for (let i = 0; i < q; i++) {
      sum.fill(0);
      for (let dy = 0; dy < block; dy++) {
        const row = (j * block + dy) * side + i * block;
        for (let dx = 0; dx < block; dx++) {
          const b = (ground[row + dx] ?? 0) * 4;
          sum[0] = (sum[0] ?? 0) + (tints[b] ?? 0);
          sum[1] = (sum[1] ?? 0) + (tints[b + 1] ?? 0);
          sum[2] = (sum[2] ?? 0) + (tints[b + 2] ?? 0);
        }
      }
      const at = (j * q + i) * 4;
      for (let k = 0; k < 3; k++) out[at + k] = (sum[k] ?? 0) / block ** 2;
      out[at + 3] = 255;
    }
  return out;
}

/**
 * How the hills light a point (`x`, `y`, in the picture's tiles) as the card's `lightAt` does: heights a texel every
 * `HEIGHT_STEP` tiles (`q` a side), read between texels' middles, from the north-west.
 */
export function lightOf(height: Uint8Array, q: number, x: number, y: number): number {
  const at = (a: number, b: number): number =>
    (height[Math.min(q - 1, Math.max(0, b)) * q + Math.min(q - 1, Math.max(0, a))] ?? 0) / 255;
  const h = (tx: number, ty: number): number => {
    const [fx, fy] = [tx / HEIGHT_STEP - 0.5, ty / HEIGHT_STEP - 0.5];
    const [i, j] = [Math.floor(fx), Math.floor(fy)];
    const [u, v] = [fx - i, fy - j];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const e = 4;
  const hx = h(x + e, y) - h(x - e, y);
  const hy = h(x, y + e) - h(x, y - e);
  return Math.min(1.35, Math.max(0.6, 1 + (hx + hy) * 7));
}

/** Colours a block of `block` tiles each (`n` a side), lit by the hills at each block's middle. */
export function litColours(colours: Uint8Array, n: number, height: Uint8Array, q: number, block: number): Uint8Array {
  const out = new Uint8Array(colours.length);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const at = (j * n + i) * 4;
      const l = lightOf(height, q, (i + 0.5) * block, (j + 0.5) * block);
      for (let k = 0; k < 3; k++) out[at + k] = Math.min(255, Math.round((colours[at + k] ?? 0) * l));
      out[at + 3] = 255;
    }
  return out;
}

/** Each ground byte's colour, one a cell (RGBA, `n` a side). */
export function tinted(ground: Uint8Array, n: number, tints: Uint8Array): Uint8Array {
  const out = new Uint8Array(n * n * 4);
  for (let k = 0; k < n * n; k++) {
    const b = (ground[k] ?? 0) * 4;
    out.set([tints[b] ?? 0, tints[b + 1] ?? 0, tints[b + 2] ?? 0, 255], k * 4);
  }
  return out;
}

/**
 * Each `block` by `block` tiles' site (`side / block` a side): the site byte most of its tiles hold, 0 where most are on
 * none. What the map's marks read past the window, where a site is a few pixels across.
 */
export function blockSites(sites: Uint8Array, side: number, block: number): Uint8Array {
  const q = side / block;
  const out = new Uint8Array(q * q);
  const count = new Uint16Array(256);
  for (let j = 0; j < q; j++)
    for (let i = 0; i < q; i++) {
      count.fill(0);
      let [best, most] = [0, 0];
      for (let dy = 0; dy < block; dy++) {
        const row = (j * block + dy) * side + i * block;
        for (let dx = 0; dx < block; dx++) {
          const s = sites[row + dx] ?? 0;
          const n = (count[s] ?? 0) + 1;
          count[s] = n;
          if (n > most) [best, most] = [s, n];
        }
      }
      out[j * q + i] = best;
    }
  return out;
}

/** Tiles a block of the window's far look (as the first region's always was), and of the land past the window. */
export const FAR_BLOCK = 4;
export const WIDE_BLOCK = 8;
