/**
 * A site on a map, as fenced land: its fence along every edge between its tiles and the land round it,
 * fenced in the colour of who holds it, its land its own. Far out (under a pixel a tile) it is a
 * picture of its own tiles at that scale with its fence a pixel wide (`sitePicture`), kept; near in
 * (a few pixels a tile) the land's own tiles show through, the fence drawn over them as rails along the
 * edge with a post every third tile, as wide as the tiles allow, and the tint over its rows: drawn
 * straight on the picture it is on, only what that shows of it (`Fences.near`).
 */
import { CORAL, CREAM, GOLD, GREEN, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Outline, Parcel } from "@sequoia-leaf/land";

import { pack } from "../art/ground.ts";
import { CLAY, DEEP } from "../art/pal.ts";
import type { Mark } from "../home/sites.ts";
import { cssOf, dusk, mixPacked } from "./looks.ts";
import { drawSprite, type Fenced, sitePicture, sitePixels } from "./pixels.ts";

/** Sites drawn far out kept at most: a town's rungs show a few thousand, each a few dozen pixels. */
const FAR_KEPT = 6000;

/** How a site is marked on a map: by its mark, or picked, or lit (a suggestion); free far out, `afar`. */
export type Look = Mark["is"] | "picked" | "lit" | "afar";

/** A look's fence and tint: as a colour and, packed, for a picture's pixels. */
interface Paint {
  readonly fence: string;
  readonly tint: readonly [string, number] | null;
}

const PAINTS: Readonly<Record<Look, Paint>> = {
  free: { fence: PAPER[0], tint: null },
  // A free site far out, where its fence is a pixel: its land a little lighter, so the town's sites read as one.
  afar: { fence: PAPER[1], tint: [GREEN[4], 0.22] },
  lit: { fence: GOLD[2], tint: null },
  // Somebody's, and yours: fenced in their colour, the land its own, as a free site's is (`paintOf`): who holds a site is told by its fence and its sign, never by painting its ground.
  taken: { fence: SKY[5], tint: null },
  yours: { fence: GOLD[1], tint: null },
  cannot: { fence: STONE[1], tint: [DEEP[0] ?? STONE[0], 0.5] },
  coming: { fence: STONE[2], tint: [STONE[3], 0.18] },
  picked: { fence: CREAM, tint: [GOLD[2], 0.3] },
};

/** The tints a holder's fence is drawn in, one for each holder by their name (`holderTint`): none gold, which is yours, or cream, which is pressed. */
const HOLDERS = [SKY[3], CORAL, WATER[2], GREEN[4], CLAY[2] ?? CORAL, SKY[5]] as const;

/** The key to the outlines at the Town rung (`ui/outline-key.ts`): what each look says, and the fence colours it is drawn in (somebody's in a few of the holders' tints). */
export const OUTLINE_KEY: readonly (readonly [string, readonly string[]])[] = [
  ["Free", [PAINTS.free.fence]],
  ["Taken, in the holder's colour", [HOLDERS[0], HOLDERS[1], HOLDERS[2]]],
  ["Yours", [PAINTS.yours.fence]],
  ["Not for you", [PAINTS.cannot.fence]],
];

/** Which of the holders' tints a holder's name has: the same for the same name everywhere. */
export function holderTint(name: string): number {
  let h = 7;
  for (let i = 0; i < name.length; i++) h = (Math.imul(h, 31) + name.charCodeAt(i)) >>> 0;
  return h % HOLDERS.length;
}

/** A look's paint; somebody's site fenced in its holder's tint (`holderTint`), where it is known. Far out (`far`, under a pixel or two a tile) a held site's land is a free one's there (`afar`), its fence alone its holder's. */
export function paintOf(look: Look, holder: number, far = false): Paint {
  const fence = HOLDERS[holder];
  const paint = look === "taken" && fence !== undefined ? { fence, tint: null } : PAINTS[look];
  return far && (look === "taken" || look === "yours") ? { ...paint, tint: PAINTS.afar.tint } : paint;
}

/** A packed colour with so much of it showing. */
const see = (packed: number, alpha: number): number => ((Math.round(alpha * 255) << 24) | (packed & 0xffffff)) >>> 0;

/** A look's colours for a picture's pixels. */
export function fencedOf(look: Look, holder = -1): Fenced {
  const p = paintOf(look, holder, true);
  return { fence: dusk(p.fence), tint: p.tint === null ? 0 : see(pack(p.tint[0]), p.tint[1]) };
}

/** The colour of a look's tint, as a canvas fills with it; null for none. */
const tintOf = (paint: Paint): string | null => {
  const t = paint.tint;
  if (t === null) return null;
  const c = pack(t[0]);
  return `rgba(${c & 255}, ${(c >> 8) & 255}, ${(c >> 16) & 255}, ${t[1]})`;
};

/** A fence's darker posts. */
const postOf = (paint: Paint): string => {
  return cssOf(mixPacked(dusk(paint.fence), pack(DEEP[0] ?? STONE[0]), 0.45));
};

/** The edges of a site's tiles: each tile beside land that is not the site's, and which side (0 north, 1 east, 2 south, 3 west). */
export function edgesOf(outline: Outline): Int32Array {
  const out: number[] = [];
  outline.walk((ly, x0, x1) => {
    for (let lx = x0; lx < x1; lx++) {
      if (!outline.has(lx, ly - 1)) out.push(lx, ly, 0);
      if (!outline.has(lx + 1, ly)) out.push(lx, ly, 1);
      if (!outline.has(lx, ly + 1)) out.push(lx, ly, 2);
      if (!outline.has(lx - 1, ly)) out.push(lx, ly, 3);
    }
  });
  return Int32Array.from(out);
}

/**
 * A site's fence near in, made once from its outline, in its own tiles from its box's corner: its tint
 * as boxes of rows alike (x, y, w, h each), its rails as runs along a side (side, x, y and how many
 * tiles: across for north and south, down for east and west), its posts every third tile of its edge
 * (x, y, side each), and the edge its gate is on (the one nearest the site's gate; null for none).
 */
interface Shape {
  readonly rows: Int32Array;
  readonly rails: Int32Array;
  readonly posts: Int32Array;
  readonly gate: readonly [number, number, number] | null;
}

/** A site's tint as boxes of rows alike (`Shape.rows`): a row goes on a box above it of the same run. */
function rowsOf(outline: Outline): Int32Array {
  const rows: number[] = [];
  const open = new Map<number, number>();
  outline.walk((ly, x0, x1) => {
    const at = open.get(x0 * 65_536 + x1);
    if (at !== undefined && (rows[at + 1] ?? 0) + (rows[at + 3] ?? 0) === ly) rows[at + 3] = (rows[at + 3] ?? 0) + 1;
    else {
      open.set(x0 * 65_536 + x1, rows.length);
      rows.push(x0, ly, x1 - x0, 1);
    }
  });
  return Int32Array.from(rows);
}

/** A site's rails as runs along its edges (`Shape.rails`), and its posts every third tile (`Shape.posts`). */
function railsOf(edges: Int32Array): { rails: Int32Array; posts: Int32Array } {
  const [rails, runs, posts] = [[] as number[], new Map<number, number>(), [] as number[]];
  for (let e = 0; e + 2 < edges.length; e += 3) {
    const [lx, ly, side] = [edges[e] ?? 0, edges[e + 1] ?? 0, edges[e + 2] ?? 0];
    if ((lx + ly) % 3 === 0) posts.push(lx, ly, side);
    // North and south edges run across, east and west down: a run goes on where the next edge is the next tile along.
    const across = side % 2 === 0;
    const key = (across ? ly : lx) * 4 + side;
    const at = runs.get(key);
    if (at !== undefined && (rails[at + (across ? 1 : 2)] ?? 0) + (rails[at + 3] ?? 0) === (across ? lx : ly))
      rails[at + 3] = (rails[at + 3] ?? 0) + 1;
    else {
      runs.set(key, rails.length);
      rails.push(side, lx, ly, 1);
    }
  }
  return { rails: Int32Array.from(rails), posts: Int32Array.from(posts) };
}

/** A site's fence near in (`Shape`): what each picture it is drawn on draws of it, cut to what the picture shows. */
export function shapeOf(p: Parcel, outline: Outline): Shape {
  const edges = edgesOf(outline);
  const gate =
    p.gate === null || edges.length < 3 ? null : nearestEdge(edges, { x: p.gate.x - p.x, y: p.gate.y - p.y });
  return { rows: rowsOf(outline), ...railsOf(edges), gate };
}

/** A box of pixels, its corners. */
interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Where a site is drawn on a picture: its box's corner there (`ox`, `oy`), what of its box the picture shows (in its own pixels), and its gate's gap, where the land shows through (null for none). */
interface On {
  readonly g: Ctx;
  readonly ox: number;
  readonly oy: number;
  readonly shown: Box;
  readonly gap: Box | null;
}

/** Fills a box of a site's own pixels (`x`, `y`, `w`, `h`) where it is drawn (`on`): what of it the picture shows, round its gate's gap. */
function fillIn(on: On, x: number, y: number, w: number, h: number): void {
  const { g, shown, gap } = on;
  const [x0, y0] = [Math.max(x, shown.x0), Math.max(y, shown.y0)];
  const [x1, y1] = [Math.min(x + w, shown.x1), Math.min(y + h, shown.y1)];
  if (x0 >= x1 || y0 >= y1) return;
  if (gap === null || gap.x0 >= x1 || gap.x1 <= x0 || gap.y0 >= y1 || gap.y1 <= y0) {
    g.fillRect(on.ox + x0, on.oy + y0, x1 - x0, y1 - y0);
    return;
  }
  // Round the gap: above it, below it, and either side of it.
  const [gy0, gy1] = [Math.max(y0, gap.y0), Math.min(y1, gap.y1)];
  const pieces = [
    [x0, y0, x1, gy0],
    [x0, gy1, x1, y1],
    [x0, gy0, Math.max(x0, gap.x0), gy1],
    [Math.min(x1, gap.x1), gy0, x1, gy1],
  ] as const;
  for (const [a, b, c, d] of pieces) if (a < c && b < d) g.fillRect(on.ox + a, on.oy + b, c - a, d - b);
}

/** A site's tint over its rows (`Shape.rows`), `k` pixels a tile. */
function tintRows(on: On, rows: Int32Array, k: number): void {
  for (let r = 0; r + 3 < rows.length; r += 4) {
    const [x, y, w, h] = [rows[r] ?? 0, rows[r + 1] ?? 0, rows[r + 2] ?? 0, rows[r + 3] ?? 0];
    fillIn(on, x * k, y * k, w * k, h * k);
  }
}

/** A site's rails along its edge (`Shape.rails`), `k` pixels a tile, as wide as the tiles allow. */
function railsAlong(on: On, rails: Int32Array, k: number): void {
  const rail = Math.max(1, Math.floor(k / 4));
  for (let r = 0; r + 3 < rails.length; r += 4) {
    const [side, x, y, n] = [rails[r] ?? 0, (rails[r + 1] ?? 0) * k, (rails[r + 2] ?? 0) * k, (rails[r + 3] ?? 0) * k];
    if (side % 2 === 0) fillIn(on, x, side === 0 ? y : y + k - rail, n, rail);
    else fillIn(on, side === 3 ? x : x + k - rail, y, rail, n);
  }
}

/** A site's posts every third tile of its edge (`Shape.posts`), `k` pixels a tile, a pixel thicker than its rails. */
function postsAlong(on: On, posts: Int32Array, k: number): void {
  const post = Math.max(1, Math.floor(k / 4)) + 1;
  for (let e = 0; e + 2 < posts.length; e += 3) {
    const [x, y, side] = [(posts[e] ?? 0) * k, (posts[e + 1] ?? 0) * k, posts[e + 2] ?? 0];
    fillIn(on, side === 1 ? x + k - post : x, side === 2 ? y + k - post : y, post, post);
  }
}

/** Of a site's edges (`edgesOf`), the one nearest a point (in tiles from its box's corner): where its gate is. */
function nearestEdge(edges: Int32Array, at: { x: number; y: number }): readonly [number, number, number] {
  let best: [number, number, number] = [edges[0] ?? 0, edges[1] ?? 0, edges[2] ?? 0];
  let far = Infinity;
  for (let e = 0; e + 2 < edges.length; e += 3) {
    const [lx, ly] = [edges[e] ?? 0, edges[e + 1] ?? 0];
    const d = Math.hypot(lx + 0.5 - at.x, ly + 0.5 - at.y);
    if (d < far) [best, far] = [[lx, ly, edges[e + 2] ?? 0], d];
  }
  return best;
}

/** Where a gate's sign stands, the gate's tile at `x`, `y` on edge `side`: a tile inside and a tile along. */
function signAt(x: number, y: number, k: number, side: number): { x: number; y: number } {
  const [ix, iy] = [side === 1 ? -k : side === 3 ? k : 0, side === 2 ? -k : side === 0 ? k : 0];
  const [ax, ay] = side % 2 === 0 ? [k, 0] : [0, k];
  return { x: x + k / 2 + ix + ax, y: y + k / 2 + iy + ay };
}

/** The gap a gate stands open in, from 3 pixels a tile: a tile of its rail on its edge (`Shape.gate`), in the site's own pixels. */
function gapOf(gate: readonly [number, number, number], k: number): Box {
  const [lx, ly, side] = gate;
  const [x, y, rail] = [lx * k, ly * k, Math.max(1, Math.floor(k / 4))];
  const [rx, ry] = [side === 1 ? x + k - rail : x, side === 2 ? y + k - rail : y];
  return side % 2 === 0 ? { x0: rx, y0: ry, x1: rx + k, y1: ry + rail } : { x0: rx, y0: ry, x1: rx + rail, y1: ry + k };
}

/** Tiles round a gate's that its posts and its sign may reach. */
const GATE_REACH = 4;

/**
 * A gate's two posts, thicker and taller than the fence's, either side of its gap, and its sign just
 * inside, a board a driver steers for; where the site is drawn (`on`), within what the picture shows of
 * its box, as the site's own picture held them.
 */
function gateOn(on: On, gate: readonly [number, number, number], k: number, paint: Paint): void {
  const { g, ox, oy, shown } = on;
  const [lx, ly, side] = gate;
  const [x, y] = [lx * k, ly * k];
  const near = GATE_REACH * k;
  if (x + k + near <= shown.x0 || x - near >= shown.x1 || y + k + near <= shown.y0 || y - near >= shown.y1) return;
  const gap = gapOf(gate, k);
  g.save();
  g.beginPath();
  g.rect(ox + shown.x0, oy + shown.y0, shown.x1 - shown.x0, shown.y1 - shown.y0);
  g.clip();
  g.fillStyle = postOf(paint);
  const [post, tall, rail] = [Math.max(2, Math.floor(k / 3)), Math.max(3, k), Math.max(1, Math.floor(k / 4))];
  for (const end of [-post + 1, k - 1])
    if (side % 2 === 0) g.fillRect(ox + x + end, oy + gap.y0 + rail - tall, post, tall);
    else g.fillRect(ox + gap.x0 + rail - post, oy + y + end, post, tall);
  const sign = signAt(x, y, k, side);
  drawSprite(g, "sign", Math.max(2, Math.round(k / 3)), { x: ox + sign.x, y: oy + sign.y });
  g.restore();
}

/** Sites whose fence near in (`Shape`) is kept at most: a few towns' worth. */
const SHAPES_KEPT = 1000;

/** A site as it is drawn far out: how it is marked, its fence's depth in pixels, and its holder's tint (-1 for none). */
export interface FarSite {
  readonly p: Parcel;
  readonly look: Look;
  readonly rim: number;
  readonly holder: number;
}

/** A picture at a scale: screen pixels a tile, the country's grid's pixel at its corner, and its size in pixels. */
interface Picture {
  readonly s: number;
  readonly c: { readonly x: number; readonly y: number };
  readonly w: number;
  readonly h: number;
}

/**
 * Sites as fenced land. Far out, each a picture of its own, kept. Near in, each drawn straight on the
 * picture it is on, a map's tile (`ahead.ts`) or the chooser's screen, cut to what that shows: so what
 * a site costs follows what the picture shows of it, never its whole size, and nothing of a site is
 * kept but its shape (`shapeOf`).
 */
export class Fences {
  readonly #outline: (p: Parcel) => Outline;
  readonly #shapes = new Map<number, Shape>();
  readonly #pictures = new Map<string, { canvas: HTMLCanvasElement; x: number; y: number }>();
  /** A tile's sites far out as one picture (`farOn`), and the canvas it is laid from: made at a tile's size, used for every tile. */
  #tile: { readonly c: HTMLCanvasElement; readonly g: Ctx; readonly img: ImageData; readonly px: Uint32Array } | null =
    null;

  constructor(outline: (p: Parcel) => Outline) {
    this.#outline = outline;
  }

  /** A site far out (`s` pixels a tile, under two) at the canvas's corner `cx`, `cy` on the country's grid, its fence `rim` pixels wide. */
  far(g: Ctx, p: Parcel, s: number, look: Look, cx: number, cy: number, rim = 1, holder = -1): void {
    const key = `${p.n}|${s}|${look}|${rim}|${holder}`;
    let pic = this.#pictures.get(key);
    if (pic === undefined) {
      pic = sitePicture(p, this.#outline(p), s, fencedOf(look, holder), rim);
      if (this.#pictures.size >= FAR_KEPT) {
        const oldest = this.#pictures.keys().next().value;
        if (oldest !== undefined) this.#pictures.delete(oldest);
      }
      this.#pictures.set(key, pic);
    }
    g.drawImage(pic.canvas, pic.x - cx, pic.y - cy);
  }

  /**
   * Sites far out (`sc.s` under two pixels a tile) on a tile of the map (`sc`), for whoever keeps what it
   * draws (`ahead.ts`): each as its own picture would draw it (`sitePixels`), only what the tile shows of
   * it, all of them in one picture laid over the tile. Nothing of a site is kept, and a tile costs what
   * it shows.
   */
  farOn(g: Ctx, sites: readonly FarSite[], sc: Picture): void {
    if (sites.length === 0) return;
    const t = this.#tileOf(sc.w, sc.h);
    t.px.fill(0);
    const box = { x0: sc.c.x, y0: sc.c.y, x1: sc.c.x + sc.w, y1: sc.c.y + sc.h };
    for (const f of sites)
      sitePixels(f.p, this.#outline(f.p), sc.s, fencedOf(f.look, f.holder), f.rim, box, t.px, sc.w);
    t.g.putImageData(t.img, 0, 0);
    g.drawImage(t.c, 0, 0);
  }

  /** The picture a tile's sites far out are written in, `w` by `h`: the one made, while it is that size. */
  #tileOf(
    w: number,
    h: number,
  ): { readonly c: HTMLCanvasElement; readonly g: Ctx; readonly img: ImageData; readonly px: Uint32Array } {
    const had = this.#tile;
    if (had?.c.width === w && had.c.height === h) return had;
    const { c, g } = makeCanvas(w, h);
    const img = g.createImageData(w, h);
    this.#tile = { c, g, img, px: new Uint32Array(img.data.buffer) };
    return this.#tile;
  }

  /**
   * A site near in (`sc.s` whole pixels a tile) on a picture `sc`: the tint over its rows, its rails along
   * its edge with a post every third tile, and from 3 pixels a tile its gate, its rail left open between
   * two taller posts and its sign just inside; only what the picture shows of it.
   */
  near(g: Ctx, p: Parcel, look: Look, sc: Picture, holder = -1): void {
    const k = sc.s;
    const [ox, oy] = [p.x * k - sc.c.x, p.y * k - sc.c.y];
    const shown = {
      x0: Math.max(0, -ox),
      y0: Math.max(0, -oy),
      x1: Math.min(p.w * k, sc.w - ox),
      y1: Math.min(p.h * k, sc.h - oy),
    };
    if (shown.x0 >= shown.x1 || shown.y0 >= shown.y1) return;
    const shape = this.#shape(p);
    const paint = paintOf(look, holder);
    const on: On = { g, ox, oy, shown, gap: k >= 3 && shape.gate !== null ? gapOf(shape.gate, k) : null };
    const tint = tintOf(paint);
    if (tint !== null) {
      g.fillStyle = tint;
      tintRows(on, shape.rows, k);
    }
    g.fillStyle = paint.fence;
    railsAlong(on, shape.rails, k);
    g.fillStyle = postOf(paint);
    postsAlong(on, shape.posts, k);
    if (on.gap !== null && shape.gate !== null) gateOn(on, shape.gate, k, paint);
  }

  /** A site's fence near in, made once and kept while there is room (`SHAPES_KEPT`), the least lately drawn let go first. */
  #shape(p: Parcel): Shape {
    const had = this.#shapes.get(p.n);
    if (had !== undefined) this.#shapes.delete(p.n);
    const shape = had ?? shapeOf(p, this.#outline(p));
    this.#shapes.set(p.n, shape);
    for (const old of this.#shapes.keys()) {
      if (this.#shapes.size <= SHAPES_KEPT) break;
      this.#shapes.delete(old);
    }
    return shape;
  }
}

/**
 * How a site is marked far out: yours (one of your yards' sites, `own`, or its box your running site's; none with no home), somebody's (held,
 * `heldBy`), free, or free but not for you (`shut`: an outpost town's while you may take no outpost).
 */
export function siteLook(
  p: Parcel,
  mine: { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | null,
  held: ReadonlyMap<number, string | null>,
  shut = false,
  own: ReadonlySet<number> = new Set(),
): Look {
  if (own.has(p.n)) return "yours";
  if (mine !== null && p.x === mine.x && p.y === mine.y && p.w === mine.w && p.h === mine.h) return "yours";
  return held.has(p.n) ? "taken" : shut ? "cannot" : "free";
}
