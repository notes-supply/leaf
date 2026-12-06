/**
 * The shapes the country's grounds are drawn in, worked out once a patch (`Shapes`): so that no
 * ground shows the grid. A pixel takes the ground most of the four tile middles round it hold
 * (`pick`), so corners round off, a lone tile shrinks to a blob and a stair of tiles becomes a
 * wavering line; and what a tile says of its ground (a wood's depth, grass's wetness and cover, high
 * ground) is drawn straight between tile middles (`field`), so it changes across a tile, not at its
 * edge. A tile alone among four of one other ground of the open land (grass, woods, marsh, bare rock,
 * sand, a plain road) is drawn as theirs (`floor`); the land's own ground is kept for what stands on
 * it. Here too, for each face tile, which way is up the face and how many face tiles lie beyond it
 * each way, which a cliff is drawn from (`cliff.ts`).
 */

import { COVER, coverOf, G, M, wetOf } from "./looks.ts";
import type { Patch } from "./patch.ts";

/** Grounds a lone tile of which is drawn as the four round it, and grounds those four may be of. */
const LONE: ReadonlySet<number> = new Set([G.grass, G.trees, G.marsh, G.rock, G.sand]);
const AROUND: ReadonlySet<number> = new Set([G.grass, G.trees, G.marsh, G.rock, G.sand, G.road]);
/** The eight ways from a tile, east first and round clockwise. */
const DIRS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const;
/** Face tiles counted at most beyond a face tile, up the face and down it. */
const FACE_MOST = 6;

/** The weight four tiles of grounds `ga` to `gd`, weighed `wa` to `wd`, hold for the ground `g`. */
function held(
  g: number,
  ga: number,
  gb: number,
  gc: number,
  gd: number,
  wa: number,
  wb: number,
  wc: number,
  wd: number,
): number {
  return (ga === g ? wa : 0) + (gb === g ? wb : 0) + (gc === g ? wc : 0) + (gd === g ? wd : 0);
}

/** Steps grass is lighter or darker for a tile's wetness and cover: dry lighter, wet and high darker. */
function toneOf(kind: number): number {
  const wetness = wetOf(kind);
  return (wetness >= 2 ? -0.4 : wetness === 0 ? 0.35 : 0) - (coverOf(kind) === COVER.high ? 1 : 0);
}

/** Of `DIRS`, the way nearest a slope's; north for no slope. */
function dirOf(gx: number, gy: number): number {
  if (gx === 0 && gy === 0) return 6;
  return ((Math.round(Math.atan2(gy, gx) / (Math.PI / 4)) % 8) + 8) % 8;
}

export class Shapes {
  readonly #p: Patch;
  /**
   * By tile: the ground drawn; and 1 where it and the eight round it are drawn in one ground (and
   * are all wet or all dry), so every point within half a tile of a point on it is drawn as it is: a
   * point within a tile of another picks among the tiles round that one's tile (`pick`).
   */
  readonly floor: Uint8Array;
  readonly alike: Uint8Array;
  /** By tile: steps grass is lighter or darker by its wetness and cover. */
  readonly tone: Float64Array;
  /** By tile: 1 deep in a wood, 0 at its fringe and out of it. */
  readonly deep: Float64Array;
  /** By tile: 1 on high ground (high cover, the tops, bare rock, a rock face), and on the tops alone; 1 on heath. */
  readonly high: Float64Array;
  readonly tops: Float64Array;
  readonly heath: Float64Array;
  /** By tile: 1 where water is within two tiles; 1 on a rock face. */
  readonly nearWater: Float64Array;
  readonly face: Float64Array;
  /** By tile: how the height rises a tile east and south, and how steep it is. */
  readonly gx: Float64Array;
  readonly gy: Float64Array;
  readonly steep: Float64Array;
  /**
   * By face tile: which way is up the face, a step of `DIRS` (the way the land rises), and how many
   * face tiles lie beyond it that way and the other: so how far a pixel of it is from the face's lip
   * and from its foot (`Shapes.faceSpan`).
   */
  readonly faceDir: Uint8Array;
  readonly above: Uint8Array;
  readonly below: Uint8Array;

  constructor(p: Patch) {
    this.#p = p;
    const n = p.w * p.h;
    this.floor = Uint8Array.from(p.look);
    this.alike = new Uint8Array(n);
    [this.tone, this.deep, this.high] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    [this.tops, this.heath, this.nearWater] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    this.face = new Float64Array(n);
    [this.gx, this.gy, this.steep] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    [this.faceDir, this.above, this.below] = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
    this.#lone();
    this.#alike();
    this.#grounds();
    this.#slopes();
    this.#faces();
  }

  /** A tile alone among four of one other ground of the open land is drawn as theirs. */
  #lone(): void {
    const { w, h, look, kind } = this.#p;
    const plain = (i: number): boolean => look[i] !== G.road || ((kind[i] ?? 0) & (M.bridge | M.ford)) === 0;
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const around = look[i - 1] ?? 0;
        if (!LONE.has(look[i] ?? 0) || around === look[i] || !AROUND.has(around)) continue;
        if (look[i + 1] !== around || look[i - w] !== around || look[i + w] !== around) continue;
        if (plain(i - 1) && plain(i + 1) && plain(i - w) && plain(i + w)) this.floor[i] = around;
      }
  }

  /** Which tiles have the eight round them drawn in their ground, and all wet or all dry. */
  #alike(): void {
    const { w, h, wet } = this.#p;
    const f = this.floor;
    const same = (i: number, k: number): boolean => f[k] === f[i] && ((wet[k] ?? 0) & 1) === ((wet[i] ?? 0) & 1);
    for (let y = 2; y < h - 2; y++)
      for (let x = 2; x < w - 2; x++) {
        const i = y * w + x;
        let one = 1;
        for (let dy = -2; dy <= 2 && one === 1; dy++)
          for (let dx = -2; dx <= 2; dx++) if (!same(i, i + dy * w + dx)) one = 0;
        this.alike[i] = one;
      }
  }

  /** What each tile says of its ground, as numbers drawn between tile middles. */
  #grounds(): void {
    const { w, h, look, kind, wet } = this.#p;
    for (let i = 0; i < w * h; i++) {
      const [g, k] = [look[i] ?? 0, kind[i] ?? 0];
      const land = g !== G.water && g !== G.shallows;
      const cover = land ? coverOf(k) : -1;
      this.tone[i] = land ? toneOf(k) : 0;
      this.deep[i] = Number(g === G.trees && (k & M.deep) !== 0);
      this.high[i] = Number(cover >= COVER.high || g === G.rock || g === G.face);
      [this.tops[i], this.heath[i]] = [Number(cover === COVER.tops), Number(cover === COVER.heath)];
      this.nearWater[i] = ((wet[i] ?? 0) >> 1) & 1;
      this.face[i] = Number(g === G.face);
    }
  }

  /** How the height rises across each tile, and how steep it is there. */
  #slopes(): void {
    const { w, h, height: hg } = this.#p;
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const gx = ((hg[i + 1] ?? 0) - (hg[i - 1] ?? 0)) / 2;
        const gy = ((hg[i + w] ?? 0) - (hg[i - w] ?? 0)) / 2;
        [this.gx[i], this.gy[i], this.steep[i]] = [gx, gy, Math.hypot(gx, gy)];
      }
  }

  /** For each face tile, which way is up the face, and how many face tiles lie beyond it up the face and down it. */
  #faces(): void {
    const p = this.#p;
    for (let ty = p.ty0; ty < p.ty0 + p.h; ty++)
      for (let tx = p.tx0; tx < p.tx0 + p.w; tx++) {
        const i = p.at(tx, ty);
        if (p.look[i] !== G.face) continue;
        const dir = dirOf(this.gx[i] ?? 0, this.gy[i] ?? 0);
        const [dx, dy] = DIRS[dir] ?? [0, -1];
        let [up, down] = [0, 0];
        while (up < FACE_MOST && p.lookOf(tx + dx * (up + 1), ty + dy * (up + 1)) === G.face) up++;
        while (down < FACE_MOST && p.lookOf(tx - dx * (down + 1), ty - dy * (down + 1)) === G.face) down++;
        [this.faceDir[i], this.above[i], this.below[i]] = [dir, up, down];
      }
  }

  /**
   * How far a point of a face (pixels of the country), on the face tile at `i`, is from the face's
   * lip and from its foot, up and down the face, into `out`: from how many face tiles lie beyond its
   * tile each way, and where in its tile it lies. Tile to tile along a face's way up, the two meet.
   */
  faceSpan(i: number, x: number, y: number, out: { up: number; down: number; dx: number; dy: number }): void {
    const p = this.#p;
    const [dx, dy] = DIRS[this.faceDir[i] ?? 0] ?? [0, -1];
    const len = Math.hypot(dx, dy) * 16;
    const tx = p.tx0 + (i % p.w);
    const ty = p.ty0 + Math.floor(i / p.w);
    // How far up the face the point is from its tile's middle.
    const o = ((x - (tx * 16 + 8)) * dx + (y - (ty * 16 + 8)) * dy) / Math.hypot(dx, dy);
    out.up = ((this.above[i] ?? 0) + 0.5) * len - o;
    out.down = ((this.below[i] ?? 0) + 0.5) * len + o;
    out.dx = dx;
    out.dy = dy;
  }

  /**
   * The patch's place of the tile whose ground a point (pixels of the country) is drawn in: of the
   * four tiles whose middles are round it, the ground most of their weight holds (each weighed by how
   * near the point is to its middle), and of its tiles the nearest.
   */
  pick(x: number, y: number): number {
    const fx = x / 16 - 0.5;
    const fy = y / 16 - 0.5;
    const tx = Math.floor(fx);
    const ty = Math.floor(fy);
    const wx = fx - tx;
    const wy = fy - ty;
    const w = this.#p.w;
    const a = this.#p.at(tx, ty);
    const f = this.floor;
    const ga = f[a] ?? 0;
    if (ga === f[a + 1] && ga === f[a + w] && ga === f[a + w + 1])
      return wy < 0.5 ? (wx < 0.5 ? a : a + 1) : wx < 0.5 ? a + w : a + w + 1;
    return this.#most(a, w, wx, wy);
  }

  /** Of the four tiles from `a` (`w` a row), weighed by how near (`wx`, `wy`) is each middle, the nearest of those of the ground holding most weight, the first of equals in their order. */
  #most(a: number, w: number, wx: number, wy: number): number {
    const f = this.floor;
    const ga = f[a] ?? 0;
    const gb = f[a + 1] ?? 0;
    const gc = f[a + w] ?? 0;
    const gd = f[a + w + 1] ?? 0;
    const wa = (1 - wx) * (1 - wy);
    const wb = wx * (1 - wy);
    const wc = (1 - wx) * wy;
    const wd = wx * wy;
    let g = ga;
    let most = held(ga, ga, gb, gc, gd, wa, wb, wc, wd);
    const hb = held(gb, ga, gb, gc, gd, wa, wb, wc, wd);
    if (hb > most) {
      g = gb;
      most = hb;
    }
    const hc = held(gc, ga, gb, gc, gd, wa, wb, wc, wd);
    if (hc > most) {
      g = gc;
      most = hc;
    }
    if (held(gd, ga, gb, gc, gd, wa, wb, wc, wd) > most) g = gd;
    let tile = a;
    let near = ga === g ? wa : -1;
    if (gb === g && wb > near) {
      tile = a + 1;
      near = wb;
    }
    if (gc === g && wc > near) {
      tile = a + w;
      near = wc;
    }
    return gd === g && wd > near ? a + w + 1 : tile;
  }

  /** The four tiles round the point `here` was last given, by the first's place, and how near the point is to the next column's and row's middles. */
  #at = 0;
  #wx = 0;
  #wy = 0;

  /** Sets the point the fields are read at next (`read`), so several are read for one weighing. */
  here(x: number, y: number): void {
    const fx = x / 16 - 0.5;
    const fy = y / 16 - 0.5;
    const tx = Math.floor(fx);
    const ty = Math.floor(fy);
    this.#at = this.#p.at(tx, ty);
    this.#wx = fx - tx;
    this.#wy = fy - ty;
  }

  /** A field at the point `here` was last given, drawn straight between the middles of the tiles round it. */
  read(field: ArrayLike<number>): number {
    const i = this.#at;
    const w = this.#p.w;
    const a = field[i] ?? 0;
    const b = field[i + 1] ?? 0;
    const c = field[i + w] ?? 0;
    const d = field[i + w + 1] ?? 0;
    if (a === b && a === c && a === d) return a;
    const wx = this.#wx;
    const wy = this.#wy;
    return (a + (b - a) * wx) * (1 - wy) + (c + (d - c) * wx) * wy;
  }

  /** A field of the patch's tiles at a point, drawn straight between the middles of the tiles round it. */
  field(field: ArrayLike<number>, x: number, y: number): number {
    const fx = x / 16 - 0.5;
    const fy = y / 16 - 0.5;
    const tx = Math.floor(fx);
    const ty = Math.floor(fy);
    const wx = fx - tx;
    const wy = fy - ty;
    const w = this.#p.w;
    const i = this.#p.at(tx, ty);
    const a = field[i] ?? 0;
    const b = field[i + 1] ?? 0;
    const c = field[i + w] ?? 0;
    const d = field[i + w + 1] ?? 0;
    return (a + (b - a) * wx) * (1 - wy) + (c + (d - c) * wx) * wy;
  }

  /** Whether a point beside a face lies on its foot's side: down the face from the nearest face tile of the four round it. */
  belowFace(x: number, y: number): boolean {
    const p = this.#p;
    const fx = x / 16 - 0.5;
    const fy = y / 16 - 0.5;
    const tx = Math.floor(fx);
    const ty = Math.floor(fy);
    let best = -1;
    let bestD = Number.POSITIVE_INFINITY;
    for (const [ox, oy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      const i = p.at(tx + ox, ty + oy);
      const d = Math.hypot(x - ((tx + ox) * 16 + 8), y - ((ty + oy) * 16 + 8));
      if (p.look[i] === G.face && d < bestD) {
        best = i;
        bestD = d;
      }
    }
    if (best < 0) return false;
    const [dx, dy] = DIRS[this.faceDir[best] ?? 6] ?? [0, -1];
    const cx = (p.tx0 + (best % p.w)) * 16 + 8;
    const cy = (p.ty0 + Math.floor(best / p.w)) * 16 + 8;
    return (x - cx) * dx + (y - cy) * dy < 0;
  }
}
