import { SEED } from "@sequoia-leaf/country/ground";
import { CREAM, GOLD, GREEN, INK, LEAF, PAPER, SKY, STONE } from "@sequoia-leaf/kit/palette.ts";
import { write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { LIT, mapGrounds, type Outline, type Parcel, STARTER, TEXEL } from "@sequoia-leaf/land";

/**
 * The chooser's map of a town, drawn on a canvas of its own (the yard's painter has no scaled draw,
 * and the yard's camera is not moved): the town's far map (`map-town`, a texel for every 16 tiles)
 * in the Works' colours, each ground as the country's ground art roughs it in (`ROUGH`), lit by the
 * map's own light; over it the roads and the town's lanes as lines and its square; then every home
 * site's outline, filled by its mark (free, somebody's, too small for the player's yard, still being
 * worked out), with its number and its owner's name once there is room for them.
 *
 * A site's outline is its tiles' edge (`shape.ts`), made plainer for a far view so that the whole town
 * costs a few thousand points a frame: each plainer ring is made the first time a view needs it, a few
 * sites a frame (`prepare`), and until then the site is drawn as its box. A frame draws only what
 * lies in view. It draws when something changed (a pan, a mark, the site pressed), never on its own.
 */
import { ROUGH } from "../art/country/looks.ts";
import { pack } from "../art/ground.ts";
import { plainer, type Ring, ringsOf } from "./shape.ts";
import type { Mark, SiteFacts, TownMap } from "./sites.ts";
import { type Bounds, seen, type View } from "./view.ts";

/** What of a town the map draws: its home sites and their outlines, its roads and lanes, its square, and its far map once it has come. */
export interface TownPlan {
  readonly sites: readonly Parcel[];
  readonly outline: (p: Parcel) => Outline;
  readonly roads: readonly { readonly points: readonly { readonly x: number; readonly y: number }[] }[];
  readonly square: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly map: TownMap | null;
}

/** How plain a ring is made for a view, in tiles: the plainest whose error is under a pixel and a bit. */
const PLAIN = [0, 0.75, 2, 6, 16] as const;
const plainFor = (scale: number): number => {
  let k = 0;
  while (k + 1 < PLAIN.length && (PLAIN[k + 1] ?? 0) <= 1.2 / scale) k++;
  return k;
};

/** A ring as a path, in tiles from the country's corner. */
function pathOf(rings: readonly Ring[], x: number, y: number): Path2D {
  const path = new Path2D();
  for (const r of rings) {
    path.moveTo(x + (r[0] ?? 0), y + (r[1] ?? 0));
    for (let k = 2; k + 1 < r.length; k += 2) path.lineTo(x + (r[k] ?? 0), y + (r[k + 1] ?? 0));
    path.closePath();
  }
  return path;
}

/** A site as the map holds it: its parcel, its exact rings once made, and its path at each plainness once a view needed it. */
interface Drawn {
  readonly p: Parcel;
  rings: Ring[] | null;
  readonly paths: (Path2D | undefined)[];
}

/** How each mark is filled and edged; `yours` is the site pressed or the player's own. */
const LOOK: Readonly<Record<Mark["is"] | "picked", { fill: string; edge: string }>> = {
  free: { fill: "rgba(201, 239, 154, 0.30)", edge: LEAF },
  taken: { fill: "rgba(90, 41, 110, 0.62)", edge: SKY[4] },
  cannot: { fill: "rgba(26, 15, 30, 0.55)", edge: STONE[1] },
  coming: { fill: "rgba(166, 166, 166, 0.18)", edge: STONE[3] },
  yours: { fill: "rgba(245, 185, 94, 0.45)", edge: GOLD[1] },
  picked: { fill: "rgba(245, 185, 94, 0.35)", edge: GOLD[2] },
};

/** One channel of a packed colour. */
const channel = (c: number, s: number): number => (c >> s) & 255;

/** Two packed colours mixed: `t` of the way from the first to the second. */
function mixPacked(col: number, to: number, t: number): number {
  const one = (s: number): number => Math.round(channel(col, s) + (channel(to, s) - channel(col, s)) * t) << s;
  return (0xff000000 | one(0) | one(8) | one(16)) >>> 0;
}

/** Each texel's colour, packed: its ground's rough colour, darker in shade and lighter in the light. */
function texelColours(): Uint32Array {
  const grounds = mapGrounds(STARTER.land.parts);
  const out = new Uint32Array(256);
  for (let t = 0; t < 256; t++) {
    const g = grounds[t & TEXEL.parts] ?? SEED.grass;
    const base = pack(ROUGH[g] ?? GREEN[2]);
    const lit = (t >> TEXEL.lit) & TEXEL.lights;
    out[t] =
      lit === LIT.shade
        ? mixPacked(base, pack(INK), 0.28)
        : lit === LIT.light
          ? mixPacked(base, pack(CREAM), 0.12)
          : base;
  }
  return out;
}

/** The town's far map as a picture, a pixel a texel. */
export function townPicture(map: TownMap): HTMLCanvasElement {
  const { side } = map.shape;
  const { c, g } = makeCanvas(side, side);
  const img = g.createImageData(side, side);
  const colours = texelColours();
  const px = new Uint32Array(img.data.buffer);
  for (let k = 0; k < side * side; k++) px[k] = colours[map.texels[k] ?? 0] ?? 0;
  g.putImageData(img, 0, 0);
  return c;
}

/** What a frame of the map is drawn with besides the view: each site's mark, the site pressed and the sites suggested. */
export interface Marking {
  readonly marks: ReadonlyMap<number, Mark>;
  readonly facts: ReadonlyMap<number, SiteFacts>;
  readonly picked: number | null;
  readonly lit: ReadonlySet<number>;
}

/** The map of one town: made once, drawn whenever its view or marks change. */
export class TownDrawing {
  readonly plan: TownPlan;
  readonly bounds: Bounds;
  readonly #drawn: Drawn[];
  readonly #lines: Path2D;
  #picture: HTMLCanvasElement | null;

  constructor(plan: TownPlan) {
    this.plan = plan;
    this.#drawn = plan.sites.map((p) => ({ p, rings: null, paths: [] }));
    const xs = plan.sites.flatMap((p) => [p.x, p.x + p.w]);
    const ys = plan.sites.flatMap((p) => [p.y, p.y + p.h]);
    const room = 64;
    this.bounds = {
      x0: Math.min(plan.square.x, ...xs) - room,
      y0: Math.min(plan.square.y, ...ys) - room,
      x1: Math.max(plan.square.x, ...xs) + room,
      y1: Math.max(plan.square.y, ...ys) + room,
    };
    this.#lines = new Path2D();
    for (const road of plan.roads) {
      const [first, ...rest] = road.points;
      if (first === undefined) continue;
      this.#lines.moveTo(first.x, first.y);
      for (const pt of rest) this.#lines.lineTo(pt.x, pt.y);
    }
    this.#picture = plan.map === null ? null : townPicture(plan.map);
  }

  /** Whether every site's exact rings are made. */
  get ready(): boolean {
    return this.#drawn.every((d) => d.rings !== null);
  }

  /** Makes sites' rings for about `ms` milliseconds by `now`, the sites in view first; says whether any were made. */
  prepare(view: View, ms: number, now: () => number): boolean {
    const until = now() + ms;
    const box = seen(view);
    const inView = (d: Drawn): boolean =>
      !(d.p.x > box.x1 || d.p.y > box.y1 || d.p.x + d.p.w < box.x0 || d.p.y + d.p.h < box.y0);
    let made = false;
    for (const first of [true, false])
      for (const d of this.#drawn) {
        if (d.rings !== null || inView(d) !== first) continue;
        if (now() > until) return made;
        d.rings = ringsOf(this.plan.outline(d.p));
        made = true;
      }
    return made;
  }

  /** A site's path at a plainness, made now if it is not yet; null while its rings are not made. */
  #path(d: Drawn, k: number): Path2D | null {
    if (d.rings === null) return null;
    let path = d.paths[k];
    if (path === undefined) {
      const tol = PLAIN[k] ?? 0;
      path = pathOf(
        d.rings.map((r) => plainer(r, tol)),
        d.p.x,
        d.p.y,
      );
      d.paths[k] = path;
    }
    return path;
  }

  /** Draws the map as the view shows it on a canvas `dpr` device pixels to a CSS pixel. */
  draw(g: Ctx, v: View, dpr: number, m: Marking): void {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = INK;
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    const s = v.scale * dpr;
    const [ox, oy] = [(v.w / 2) * dpr - v.x * s, (v.h / 2) * dpr - v.y * s];
    g.setTransform(s, 0, 0, s, ox, oy);
    this.#ground(g);
    this.#roads(g, v);
    const box = seen(v);
    const visible = this.#drawn.filter(
      (d) => !(d.p.x > box.x1 || d.p.y > box.y1 || d.p.x + d.p.w < box.x0 || d.p.y + d.p.h < box.y0),
    );
    const k = plainFor(v.scale);
    for (const d of visible) this.#site(g, d, k, v.scale, m);
    const picked = visible.find((d) => d.p.n === m.picked);
    if (picked) this.#site(g, picked, k, v.scale, m, true);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.#words(g, v, visible, m, dpr);
  }

  #ground(g: Ctx): void {
    const map = this.plan.map;
    if (map === null || this.#picture === null) return;
    const { side, tiles, x0, y0 } = map.shape;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.#picture, x0, y0, side * tiles, side * tiles);
  }

  #roads(g: Ctx, v: View): void {
    const { square } = this.plan;
    g.lineJoin = "round";
    g.lineCap = "round";
    g.strokeStyle = PAPER[0];
    g.lineWidth = Math.max(6, 2.5 / v.scale);
    g.stroke(this.#lines);
    g.fillStyle = PAPER[1];
    g.fillRect(square.x - square.w, square.y - square.h, square.w * 2, square.h * 2);
  }

  /** A site: filled by its mark and edged; the site pressed again on top, edged thick in gold. */
  #site(g: Ctx, d: Drawn, k: number, scale: number, m: Marking, picked = false): void {
    const mark = m.marks.get(d.p.n)?.is ?? "coming";
    const look = LOOK[picked ? "picked" : mark];
    const path = this.#path(d, k);
    g.fillStyle = look.fill;
    g.strokeStyle = m.lit.has(d.p.n) && !picked ? GOLD[1] : look.edge;
    g.lineWidth = (picked ? 3 : m.lit.has(d.p.n) ? 2 : 1) / scale;
    if (path === null) {
      g.fillRect(d.p.x, d.p.y, d.p.w, d.p.h);
      g.strokeRect(d.p.x, d.p.y, d.p.w, d.p.h);
      return;
    }
    g.fill(path, "evenodd");
    g.stroke(path);
  }

  /** Each site's number where there is room for it, and an owner's name under it where there is more. */
  #words(g: Ctx, v: View, visible: readonly Drawn[], m: Marking, dpr: number): void {
    const px = Math.max(1, Math.round(dpr));
    for (const d of visible) {
      const across = Math.min(d.p.w, d.p.h) * v.scale;
      if (across < 34) continue;
      const f = m.facts.get(d.p.n);
      if (f === undefined) continue;
      const mark = m.marks.get(d.p.n);
      const sx = (d.p.cut.x - v.x) * v.scale + v.w / 2;
      const sy = (d.p.cut.y - v.y) * v.scale + v.h / 2;
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      const colour = mark?.is === "free" || d.p.n === m.picked ? CREAM : STONE[3];
      write(g, String(f.number), sx * dpr, sy * dpr - 9 * px, { px, bold: true, align: "center", colour, edge: INK });
      if (mark?.is === "taken" && mark.name !== null && across > 90)
        write(g, mark.name, sx * dpr, sy * dpr + 3 * px, { px, align: "center", colour: CREAM, edge: INK });
      g.restore();
    }
  }

  /** The site at a tile, or the nearest whose box is within `reach` tiles of it: a finger is wider than a site far out. */
  siteAt(x: number, y: number, reach: number): number | null {
    let best: number | null = null;
    let bestD = reach;
    for (const d of this.#drawn) {
      const { p } = d;
      if (
        x >= p.x &&
        y >= p.y &&
        x < p.x + p.w &&
        y < p.y + p.h &&
        this.plan.outline(p).has(Math.floor(x - p.x), Math.floor(y - p.y))
      )
        return p.n;
      const gap = Math.hypot(Math.max(0, p.x - x, x - p.x - p.w), Math.max(0, p.y - y, y - p.y - p.h));
      if (gap < bestD) [best, bestD] = [p.n, gap];
    }
    return best;
  }
}
