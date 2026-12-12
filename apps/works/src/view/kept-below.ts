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
  readonly tx0: number;
  readonly tx1: number;
  readonly ty0: number;
  readonly ty1: number;
}

/** A view below 8 pixels a tile on its rung's tiles: their scale, the fraction of a pixel the camera sits at, and the tiles it reads. */
export interface Below {
  /** Screen pixels a tile of the world: the rung's, the tiles' too. */
  readonly at: number;
  /** Where the frame's first pixel lies among the tiles' pixels: whole pixels, and the fraction of one left over. */
  readonly first: readonly [number, number];
  readonly phase: readonly [number, number];
  readonly span: Span;
}

/** Where a view of `w` by `h` pixels, its camera at `x`, `y` (world tiles) at `scale` pixels a tile, lies on its rung's tiles. */
export function below(
  cam: { readonly x: number; readonly y: number; readonly scale: number },
  w: number,
  h: number,
): Below {
  const at = cam.scale;
  const [bx, by] = [cam.x * at - w / 2, cam.y * at - h / 2];
  const first = [Math.floor(bx), Math.floor(by)] as const;
  // A pixel either side, as a frame's own reading of its edge pixels may round either way.
  const span = {
    tx0: Math.floor((first[0] - 1) / TILE_SIDE),
    tx1: Math.floor((first[0] + w + 1) / TILE_SIDE),
    ty0: Math.floor((first[1] - 1) / TILE_SIDE),
    ty1: Math.floor((first[1] + h + 1) / TILE_SIDE),
  };
  return { at, first, phase: [bx - first[0], by - first[1]], span };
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
export const tileOfKey = (key: number): [number, number] => [
  (key % (2 * KEY_OFF)) - KEY_OFF,
  Math.floor(key / (2 * KEY_OFF)) - KEY_OFF,
];

/**
 * The store's book: what the tiles kept were made for (`key`; null for none, or the store's last made at 8 pixels a
 * tile or more), each tile's layer by its key, least lately drawn first, and the layers free.
 */
export interface Book {
  key: string | null;
  readonly at: Map<number, number>;
  readonly free: number[];
}

/** A frame's plan of the tiles below 8 pixels a tile: those to make now (each with its layer), each tile's layer in view (-1 none yet), and whether all in view are made. */
export interface Planned {
  readonly make: readonly { readonly tx: number; readonly ty: number; readonly layer: number }[];
  readonly index: Int16Array;
  readonly complete: boolean;
}

/**
 * Plans a frame of a view's `span`: every tile let go if what they are made for changed (`key`); those in view not made
 * yet made, nearest the middle first, then the ring round the view, `most` at most; a layer from the free ones, else
 * the one least lately drawn that is neither in view nor in the ring; none where there is none.
 */
export function plan(book: Book, key: string, span: Span, most: number): Planned {
  if (book.key !== key) {
    book.free.push(...book.at.values());
    book.at.clear();
    book.key = key;
  }
  const { tx0, tx1, ty0, ty1 } = span;
  const [gw, gh] = [tx1 - tx0 + 1, ty1 - ty0 + 1];
  const [mx, my] = [(tx0 + tx1) / 2, (ty0 + ty1) / 2];
  const near = (a: readonly [number, number], b: readonly [number, number]): number =>
    Math.hypot(a[0] - mx, a[1] - my) - Math.hypot(b[0] - mx, b[1] - my);
  const inView: [number, number][] = [];
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) inView.push([tx, ty]);
  const ring: [number, number][] = [];
  for (let ty = ty0 - 1; ty <= ty1 + 1; ty++)
    for (let tx = tx0 - 1; tx <= tx1 + 1; tx++) if (tx < tx0 || tx > tx1 || ty < ty0 || ty > ty1) ring.push([tx, ty]);
  // Those in view and in the ring are drawn lately: kept last in line to go.
  const kept = (t: readonly [number, number]): boolean => {
    const k = tileKey(t[0], t[1]);
    const layer = book.at.get(k);
    if (layer === undefined) return false;
    book.at.delete(k);
    book.at.set(k, layer);
    return true;
  };
  const keep = new Set([...inView, ...ring].map(([tx, ty]) => tileKey(tx, ty)));
  const layerFor = (): number | undefined => {
    const free = book.free.pop();
    if (free !== undefined) return free;
    for (const [k, layer] of book.at)
      if (!keep.has(k)) {
        book.at.delete(k);
        return layer;
      }
    return undefined;
  };
  const make: { tx: number; ty: number; layer: number }[] = [];
  for (const t of [...inView.filter((t) => !kept(t)).toSorted(near), ...ring.filter((t) => !kept(t)).toSorted(near)]) {
    if (make.length >= most) break;
    const layer = layerFor();
    if (layer === undefined) break;
    book.at.set(tileKey(t[0], t[1]), layer);
    make.push({ tx: t[0], ty: t[1], layer });
  }
  const index = new Int16Array(gw * gh).fill(-1);
  for (const [tx, ty] of inView) index[(ty - ty0) * gw + tx - tx0] = book.at.get(tileKey(tx, ty)) ?? -1;
  return { make, index, complete: !index.includes(-1) };
}

/** Lets go of the tiles kept (made `at` pixels a tile) on any of `boxes` of the world, each widened by `margin` tiles. */
export function letGo(
  book: Book,
  boxes: readonly { x: number; y: number; w: number; h: number }[],
  at: number,
  margin: number,
): void {
  for (const [k, layer] of book.at) {
    const t = tileBox(...tileOfKey(k), at);
    const meets = boxes.some(
      (b) =>
        t.x < b.x + b.w + margin && t.y < b.y + b.h + margin && t.x + t.w > b.x - margin && t.y + t.h > b.y - margin,
    );
    if (!meets) continue;
    book.at.delete(k);
    book.free.push(layer);
  }
}
