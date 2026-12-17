/**
 * The country below 8 pixels a tile from kept tiles (`CountryView`), as the store's book keeps them, with no card.
 * A view's tiles are made once at the rung's own scale and at the camera's own fraction of a pixel, so each pixel of a
 * frame reads the pixel of a tile made at its own world point: the picture is the live one's. A frame is drawn from
 * them once every tile in view is made; until then the country is drawn live as before, while they are made a few a
 * frame. A change of the rung, of the camera's fraction of a pixel (an ease, not a drag by whole pixels), or of what is
 * painted into them (`key`) lets every tile go; a change on a box of the world (a mark, a square) lets go of those on it.
 */

/** Pixels a side of a kept tile. */
export const TILE_SIDE = 256;

/** A box of kept tiles, its first and last a side. */
export interface Span {
  tx0: number;
  tx1: number;
  ty0: number;
  ty1: number;
}

/** A view below 8 pixels a tile on its rung's tiles: their scale, the fraction of a pixel the camera sits at, and the tiles it reads. */
export interface Below {
  /** Screen pixels a tile of the world: the rung's, the tiles' too. */
  at: number;
  /** Where the frame's first pixel lies among the tiles' pixels: whole pixels, and the fraction of one left over. */
  readonly first: [number, number];
  readonly phase: [number, number];
  readonly span: Span;
}

/** Parts of a pixel a camera's place on the tiles is kept to: 2^20, far finer than any place the page sets. */
const PARTS = 2 ** 20;

/**
 * A place among the tiles' pixels kept to a 2^20th of a pixel: a camera on whole pixels reaches the frame through a
 * division and a product, and lands either side of the pixel by a hair (some 1e-12). Kept, frames on the same pixels
 * agree to the bit (the same tiles, the hatching on the same pixels), and no frame lets the tiles go over a hair; a
 * camera a real part of a pixel off whole pixels (a 3000th is seen) stays off them, as main's floats have it.
 */
export const steady = (b: number): number => Math.round(b * PARTS) / PARTS;

/**
 * Where a view of `w` by `h` pixels, its camera at `x`, `y` (world tiles) at `scale` pixels a tile, lies on its rung's
 * tiles; written into `into` where given, so a frame makes nothing.
 */
export function below(
  cam: { readonly x: number; readonly y: number; readonly scale: number },
  w: number,
  h: number,
  into: Below = { at: 0, first: [0, 0], phase: [0, 0], span: { tx0: 0, tx1: 0, ty0: 0, ty1: 0 } },
): Below {
  const at = cam.scale;
  const bx = steady(cam.x * at - w / 2);
  const by = steady(cam.y * at - h / 2);
  const fx = Math.floor(bx);
  const fy = Math.floor(by);
  into.at = at;
  into.first[0] = fx;
  into.first[1] = fy;
  into.phase[0] = bx - fx;
  into.phase[1] = by - fy;
  // A pixel either side, as a frame's own reading of its edge pixels may round either way.
  into.span.tx0 = Math.floor((fx - 1) / TILE_SIDE);
  into.span.tx1 = Math.floor((fx + w + 1) / TILE_SIDE);
  into.span.ty0 = Math.floor((fy - 1) / TILE_SIDE);
  into.span.ty1 = Math.floor((fy + h + 1) / TILE_SIDE);
  return into;
}

/** The camera a kept tile is made by: its middle, moved by the view's fraction of a pixel, at the rung's scale. */
export const tileCamera = (tx: number, ty: number, v: Below): { x: number; y: number; scale: number } => ({
  x: ((tx + 0.5) * TILE_SIDE + v.phase[0]) / v.at,
  y: ((ty + 0.5) * TILE_SIDE + v.phase[1]) / v.at,
  scale: v.at,
});

/** A kept tile's box in the world, a tile `tx`, `ty` made `at` pixels a tile. */
export const tileBox = (tx: number, ty: number, at: number): { x: number; y: number; w: number; h: number } => {
  const side = TILE_SIDE / at;
  return { x: tx * side, y: ty * side, w: side, h: side };
};

/** A kept tile's key by its place, and back. */
const KEY_OFF = 1 << 15;
export const tileKey = (tx: number, ty: number): number => (ty + KEY_OFF) * 2 * KEY_OFF + tx + KEY_OFF;
const keyX = (key: number): number => (key % (2 * KEY_OFF)) - KEY_OFF;
const keyY = (key: number): number => Math.floor(key / (2 * KEY_OFF)) - KEY_OFF;
export const tileOfKey = (key: number): [number, number] => [keyX(key), keyY(key)];

/** A frame's plan of the tiles below 8 pixels a tile: those to make now (each with its layer), each tile's layer in view (-1 none yet), and whether all in view are made. */
export interface Planned {
  readonly make: readonly { readonly tx: number; readonly ty: number; readonly layer: number }[];
  readonly index: Int16Array;
  readonly complete: boolean;
}

/** The last plan, and what it was made over: its span, and how many tiles were kept once it was made. */
interface Last {
  readonly span: Span;
  readonly kept: number;
  readonly planned: Planned;
}

/**
 * The store's book: what the tiles kept were made for (`key`; null for none, or the store's last made at 8 pixels a
 * tile or more), each tile's layer by its key, least lately drawn first, and the layers free; and the last plan, while
 * it left nothing to make.
 */
export interface Book {
  key: string | null;
  at: Map<number, number>;
  free: number[];
  last: Last | null;
}

/** The map and the street use different keys but draw from the same layers. */
export const emptyBook = (free: number[]): Book => ({ key: null, at: new Map(), free, last: null });

/** Lets every tile go, for tiles made for `key` from now. */
export function anew(b: Book, key: string | null): void {
  for (const layer of b.at.values()) b.free.push(layer);
  b.at.clear();
  b.key = key;
  b.last = null;
}

/** Reuse the oldest layer outside the visible span, protecting the ring too when drawing ahead. */
export function takeOutside(at: Map<number, number>, { tx0, tx1, ty0, ty1 }: Span, margin = 0): number | undefined {
  for (const [k, layer] of at) {
    const x = keyX(k);
    const y = keyY(k);
    if (x >= tx0 - margin && x <= tx1 + margin && y >= ty0 - margin && y <= ty1 + margin) continue;
    at.delete(k);
    return layer;
  }
  return undefined;
}

/** Leave enough layers for the map to draw its entire view even after a resize. */
export function leaveRoom(at: Map<number, number>, free: number[], keep: number): void {
  if (at.size <= keep) return;
  for (const [k, layer] of at) {
    at.delete(k);
    free.push(layer);
    if (at.size <= keep) break;
  }
}

/**
 * Plans a frame of a view's `span`: every tile let go if what they are made for changed (`key`); those in view not made
 * yet made, nearest the middle first, then the ring round the view, `most` at most; a layer from the free ones, else
 * the one least lately drawn outside the view. A visible tile can reclaim a layer from the ring.
 *
 * A frame on the same key and span as the last plan, which left nothing to make, with no tile let go since, plans
 * nothing and makes nothing: it is the last plan, the same object (a still view, or one dragged by whole pixels
 * within its tiles).
 */
export function plan(b: Book, key: string, span: Span, most: number): Planned {
  if (b.key !== key) anew(b, key);
  const last = b.last;
  const { tx0, tx1, ty0, ty1 } = span;
  if (
    last !== null &&
    last.kept === b.at.size &&
    last.span.tx0 === tx0 &&
    last.span.tx1 === tx1 &&
    last.span.ty0 === ty0 &&
    last.span.ty1 === ty1
  )
    return last.planned;
  // Those in view and in the ring are drawn lately: kept last in line to go.
  for (let ty = ty0 - 1; ty <= ty1 + 1; ty++)
    for (let tx = tx0 - 1; tx <= tx1 + 1; tx++) {
      const k = tileKey(tx, ty);
      const layer = b.at.get(k);
      if (layer === undefined) continue;
      b.at.delete(k);
      b.at.set(k, layer);
    }
  const make: { tx: number; ty: number; layer: number }[] = [];
  // The nearest the middle not made, in view or in the ring, given a layer: false where there is none, or no layer.
  const next = (ring: boolean): boolean => {
    let best = -1;
    let bx = 0;
    let by = 0;
    for (let ty = ty0 - 1; ty <= ty1 + 1; ty++)
      for (let tx = tx0 - 1; tx <= tx1 + 1; tx++) {
        if ((tx < tx0 || tx > tx1 || ty < ty0 || ty > ty1) !== ring || b.at.has(tileKey(tx, ty))) continue;
        const d = (2 * tx - tx0 - tx1) ** 2 + (2 * ty - ty0 - ty1) ** 2;
        if (best >= 0 && d >= best) continue;
        best = d;
        bx = tx;
        by = ty;
      }
    if (best < 0) return false;
    const layer = b.free.pop() ?? takeOutside(b.at, span, ring ? 1 : 0);
    if (layer === undefined) return false;
    b.at.set(tileKey(bx, by), layer);
    make.push({ tx: bx, ty: by, layer });
    return true;
  };
  while (make.length < most && next(false));
  while (make.length < most && next(true));
  const gw = tx1 - tx0 + 1;
  const index = new Int16Array(gw * (ty1 - ty0 + 1));
  let complete = true;
  for (let ty = ty0; ty <= ty1; ty++)
    for (let tx = tx0; tx <= tx1; tx++) {
      const layer = b.at.get(tileKey(tx, ty)) ?? -1;
      index[(ty - ty0) * gw + tx - tx0] = layer;
      complete &&= layer >= 0;
    }
  const planned = { make, index, complete };
  b.last = make.length === 0 ? { span: { tx0, tx1, ty0, ty1 }, kept: b.at.size, planned } : null;
  return planned;
}

/** Lets go of the tiles kept (made `at` pixels a tile) on any of `boxes` of the world, each widened by `margin` tiles. */
export function letGo(
  b: Book,
  boxes: readonly { x: number; y: number; w: number; h: number }[],
  at: number,
  margin: number,
): void {
  const side = TILE_SIDE / at;
  for (const k of b.at.keys()) {
    const x = keyX(k) * side;
    const y = keyY(k) * side;
    const meets = boxes.some(
      (o) => x < o.x + o.w + margin && y < o.y + o.h + margin && x + side > o.x - margin && y + side > o.y - margin,
    );
    if (!meets) continue;
    b.free.push(b.at.get(k) ?? 0);
    b.at.delete(k);
    b.last = null;
  }
}
