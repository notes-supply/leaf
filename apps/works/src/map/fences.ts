/**
 * A site on a map, as fenced land: its fence along every edge between its tiles and the land round it,
 * fenced in the colour of who holds it, its land its own. Far out (under a pixel a tile) it is a
 * picture of its own tiles at that scale with its fence a pixel wide (`sitePicture`), kept; near in
 * (a few pixels a tile) the land's own tiles show through, the fence drawn over them as rails along the
 * edge with a post every third tile, as wide as the tiles allow, and the tint over its rows: a picture
 * of its own too, drawn once at each size and look and kept while it fits in its share of memory.
 */
import { CORAL, CREAM, GOLD, GREEN, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Outline, Parcel } from "@sequoia-leaf/land";

import { pack } from "../art/ground.ts";
import { CLAY, DEEP } from "../art/pal.ts";
import type { Mark } from "../home/sites.ts";
import { cssOf, dusk, mixPacked } from "./looks.ts";
import { drawSprite, type Fenced, sitePicture } from "./pixels.ts";

/** Sites drawn far out kept at most: a town's rungs show a few thousand, each a few dozen pixels. */
const FAR_KEPT = 6000;
/** Pixels of sites drawn near in kept at most: at four bytes a pixel, about 64 MB. */
const NEAR_PIXELS = 16_000_000;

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

/** A fence along a site's edges (`edgesOf`), `k` pixels a tile, its box's corner at `ox`, `oy`: rails as wide as the tiles allow, and a post every third tile. */
function railsAndPosts(g: Ctx, edges: Int32Array, k: number, paint: Paint, ox: number, oy: number): void {
  const rail = Math.max(1, Math.floor(k / 4));
  const post = rail + 1;
  g.fillStyle = paint.fence;
  for (let e = 0; e + 2 < edges.length; e += 3) {
    const [lx, ly, side] = [edges[e] ?? 0, edges[e + 1] ?? 0, edges[e + 2] ?? 0];
    const [x, y] = [ox + lx * k, oy + ly * k];
    if (side === 0) g.fillRect(x, y, k, rail);
    else if (side === 2) g.fillRect(x, y + k - rail, k, rail);
    else if (side === 3) g.fillRect(x, y, rail, k);
    else g.fillRect(x + k - rail, y, rail, k);
  }
  g.fillStyle = postOf(paint);
  for (let e = 0; e + 2 < edges.length; e += 3) {
    const [lx, ly, side] = [edges[e] ?? 0, edges[e + 1] ?? 0, edges[e + 2] ?? 0];
    if ((lx + ly) % 3 !== 0) continue;
    const [x, y] = [ox + lx * k, oy + ly * k];
    g.fillRect(side === 1 ? x + k - post : x, side === 2 ? y + k - post : y, post, post);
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

/**
 * The gate from 3 pixels a tile: on the edge nearest the site's gate (`gate`, from its
 * box's corner, in tiles), the rail left open between two taller posts, and its sign just inside.
 */
function gateOn(g: Ctx, edges: Int32Array, k: number, paint: Paint, gate: { x: number; y: number }): void {
  if (k < 3 || edges.length < 3) return;
  const [lx, ly, side] = nearestEdge(edges, gate);
  const [x, y] = [lx * k, ly * k];
  const rail = Math.max(1, Math.floor(k / 4));
  // North and south edges run across; east and west down.
  const across = side % 2 === 0;
  const [rx, ry] = [side === 1 ? x + k - rail : x, side === 2 ? y + k - rail : y];
  // The gap the gate stands open in, a tile wide, between two posts thicker and taller than the fence's.
  g.clearRect(rx, ry, across ? k : rail, across ? rail : k);
  g.fillStyle = postOf(paint);
  const [post, tall] = [Math.max(2, Math.floor(k / 3)), Math.max(3, k)];
  for (const end of [-post + 1, k - 1])
    if (across) g.fillRect(x + end, ry + rail - tall, post, tall);
    else g.fillRect(rx + rail - post, y + end, post, tall);
  // Its sign, a board a driver steers for, a tile inside and a tile along.
  drawSprite(g, "sign", Math.max(2, Math.round(k / 3)), signAt(x, y, k, side));
}

/** Sites as fenced land, their pictures and edges kept. */
export class Fences {
  readonly #outline: (p: Parcel) => Outline;
  readonly #edges = new Map<number, Int32Array>();
  readonly #pictures = new Map<string, { canvas: HTMLCanvasElement; x: number; y: number }>();
  /** The sites drawn near in, by site, size and look, the least lately drawn first, and how many pixels they hold. */
  readonly #near = new Map<string, HTMLCanvasElement>();
  #nearPixels = 0;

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

  /** A site near in (`k` whole pixels a tile), drawn once at that size and look and kept, while not too many pixels are. */
  near(g: Ctx, p: Parcel, k: number, look: Look, cx: number, cy: number, holder = -1): void {
    g.drawImage(this.#nearPic(p, k, look, holder), p.x * k - cx, p.y * k - cy);
  }

  /** Whether a site's picture near in at `k` pixels a tile, in its look, is made and kept. */
  has(p: Parcel, k: number, look: Look, holder = -1): boolean {
    return this.#near.has(`${p.n}|${k}|${look}|${holder}`);
  }

  /** A site's picture near in made and kept, ahead of the tiles drawn with it (`MapDrawing.ready`). */
  ready(p: Parcel, k: number, look: Look, holder = -1): void {
    this.#nearPic(p, k, look, holder);
  }

  /** A site's picture near in at `k` pixels a tile, in its look: made once and kept while there is room (`NEAR_PIXELS`), the least lately drawn let go first. */
  #nearPic(p: Parcel, k: number, look: Look, holder: number): HTMLCanvasElement {
    const key = `${p.n}|${k}|${look}|${holder}`;
    let pic = this.#near.get(key);
    if (pic === undefined) {
      const made = makeCanvas(p.w * k, p.h * k);
      this.#fence(made.g, p, k, paintOf(look, holder));
      pic = made.c;
      this.#nearPixels += pic.width * pic.height;
      for (const [old, c] of this.#near) {
        if (this.#nearPixels <= NEAR_PIXELS) break;
        this.#near.delete(old);
        this.#nearPixels -= c.width * c.height;
      }
    } else this.#near.delete(key);
    this.#near.set(key, pic);
    return pic;
  }

  /** A site's tint over its rows, then its fence: rails along its edge, a post every third tile; its box's corner at `ox`, `oy`. */
  #fence(g: Ctx, p: Parcel, k: number, paint: Paint): void {
    const outline = this.#outline(p);
    const tint = tintOf(paint);
    if (tint !== null) {
      g.fillStyle = tint;
      outline.walk((ly, x0, x1) => g.fillRect(x0 * k, ly * k, (x1 - x0) * k, k));
    }
    let edges = this.#edges.get(p.n);
    if (edges === undefined) {
      edges = edgesOf(outline);
      this.#edges.set(p.n, edges);
    }
    railsAndPosts(g, edges, k, paint, 0, 0);
    if (p.gate !== null) gateOn(g, edges, k, paint, { x: p.gate.x - p.x, y: p.gate.y - p.y });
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
