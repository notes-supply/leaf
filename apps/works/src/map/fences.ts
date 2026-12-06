/**
 * A site on a map, as fenced land: its fence along every edge between its tiles and the land round it,
 * its land tinted by who holds it (none where it is free). Far out (under a pixel a tile) it is a
 * picture of its own tiles at that scale with its fence a pixel wide (`sitePicture`), kept; near in
 * (a few pixels a tile) the land's own tiles show through, the fence drawn over them as rails along the
 * edge with a post every third tile, as wide as the tiles allow, and the tint over its rows: a picture
 * of its own too, drawn once at each size and look and kept while it fits in its share of memory.
 */
import { CREAM, GOLD, GREEN, PAPER, SKY, STONE } from "@sequoia-leaf/kit/palette.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Outline, Parcel } from "@sequoia-leaf/land";

import { pack } from "../art/ground.ts";
import { DEEP } from "../art/pal.ts";
import type { Mark } from "../home/sites.ts";
import { cssOf, dusk, mixPacked } from "./looks.ts";
import { type Fenced, sitePicture } from "./pixels.ts";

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
  taken: { fence: SKY[5], tint: [SKY[3], 0.4] },
  yours: { fence: GOLD[1], tint: [GOLD[1], 0.32] },
  cannot: { fence: STONE[1], tint: [DEEP[0] ?? STONE[0], 0.5] },
  coming: { fence: STONE[2], tint: [STONE[3], 0.18] },
  picked: { fence: CREAM, tint: [GOLD[2], 0.3] },
};

/** A packed colour with so much of it showing. */
const see = (packed: number, alpha: number): number => ((Math.round(alpha * 255) << 24) | (packed & 0xffffff)) >>> 0;

/** A look's colours for a picture's pixels. */
export function fencedOf(look: Look): Fenced {
  const p = PAINTS[look];
  return { fence: dusk(p.fence), tint: p.tint === null ? 0 : see(pack(p.tint[0]), p.tint[1]) };
}

/** The colour of a look's tint, as a canvas fills with it; null for none. */
const tintOf = (look: Look): string | null => {
  const t = PAINTS[look].tint;
  if (t === null) return null;
  const c = pack(t[0]);
  return `rgba(${c & 255}, ${(c >> 8) & 255}, ${(c >> 16) & 255}, ${t[1]})`;
};

/** A fence's darker posts. */
const postOf = (look: Look): string => {
  return cssOf(mixPacked(dusk(PAINTS[look].fence), pack(DEEP[0] ?? STONE[0]), 0.45));
};

/** The edges of a site's tiles: each tile beside land that is not the site's, and which side (0 north, 1 east, 2 south, 3 west). */
function edgesOf(outline: Outline): Int32Array {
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
function railsAndPosts(g: Ctx, edges: Int32Array, k: number, look: Look, ox: number, oy: number): void {
  const rail = Math.max(1, Math.floor(k / 4));
  const post = rail + 1;
  g.fillStyle = PAINTS[look].fence;
  for (let e = 0; e + 2 < edges.length; e += 3) {
    const [lx, ly, side] = [edges[e] ?? 0, edges[e + 1] ?? 0, edges[e + 2] ?? 0];
    const [x, y] = [ox + lx * k, oy + ly * k];
    if (side === 0) g.fillRect(x, y, k, rail);
    else if (side === 2) g.fillRect(x, y + k - rail, k, rail);
    else if (side === 3) g.fillRect(x, y, rail, k);
    else g.fillRect(x + k - rail, y, rail, k);
  }
  g.fillStyle = postOf(look);
  for (let e = 0; e + 2 < edges.length; e += 3) {
    const [lx, ly, side] = [edges[e] ?? 0, edges[e + 1] ?? 0, edges[e + 2] ?? 0];
    if ((lx + ly) % 3 !== 0) continue;
    const [x, y] = [ox + lx * k, oy + ly * k];
    g.fillRect(side === 1 ? x + k - post : x, side === 2 ? y + k - post : y, post, post);
  }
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

  /** A site far out (`s` pixels a tile, under one) at the canvas's corner `cx`, `cy` on the country's grid. */
  far(g: Ctx, p: Parcel, s: number, look: Look, cx: number, cy: number): void {
    const key = `${p.n}|${s}|${look}`;
    let pic = this.#pictures.get(key);
    if (pic === undefined) {
      pic = sitePicture(p, this.#outline(p), s, fencedOf(look));
      if (this.#pictures.size >= 600) {
        const oldest = this.#pictures.keys().next().value;
        if (oldest !== undefined) this.#pictures.delete(oldest);
      }
      this.#pictures.set(key, pic);
    }
    g.drawImage(pic.canvas, pic.x - cx, pic.y - cy);
  }

  /** A site near in (`k` whole pixels a tile), drawn once at that size and look and kept, while not too many pixels are. */
  near(g: Ctx, p: Parcel, k: number, look: Look, cx: number, cy: number): void {
    const key = `${p.n}|${k}|${look}`;
    let pic = this.#near.get(key);
    if (pic === undefined) {
      const made = makeCanvas(p.w * k, p.h * k);
      this.#fence(made.g, p, k, look, 0, 0);
      pic = made.c;
      this.#nearPixels += pic.width * pic.height;
      for (const [old, c] of this.#near) {
        if (this.#nearPixels <= NEAR_PIXELS) break;
        this.#near.delete(old);
        this.#nearPixels -= c.width * c.height;
      }
    } else this.#near.delete(key);
    this.#near.set(key, pic);
    g.drawImage(pic, p.x * k - cx, p.y * k - cy);
  }

  /** A site's tint over its rows, then its fence: rails along its edge, a post every third tile; its box's corner at `ox`, `oy`. */
  #fence(g: Ctx, p: Parcel, k: number, look: Look, ox: number, oy: number): void {
    const outline = this.#outline(p);
    const tint = tintOf(look);
    if (tint !== null) {
      g.fillStyle = tint;
      outline.walk((ly, x0, x1) => g.fillRect(ox + x0 * k, oy + ly * k, (x1 - x0) * k, k));
    }
    let edges = this.#edges.get(p.n);
    if (edges === undefined) {
      edges = edgesOf(outline);
      this.#edges.set(p.n, edges);
    }
    railsAndPosts(g, edges, k, look, ox, oy);
  }
}
