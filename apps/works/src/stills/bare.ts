/**
 * A free site's land as the scene draws it (`free.ts`): no yard, only its land. Its undergrowth over
 * every plot but the one a new yard would own there (`ownedFirst`: the homestead stamp at its
 * smallest, a small clearing that says a home could stand here), its redwoods all standing and their
 * shade, and its stream's glints; no depot, gate, fence or lamps. The scene lends its list of what
 * stands (`Stand`) and its painter. Undergrowth is laid by one function, the yards' and a free land's
 * alike (`standUnder`).
 */
import { type Land, ownedFirst, type Plot } from "@sequoia-leaf/factory";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { glintsIn } from "../art/ground.ts";
import type { Art, Under } from "../art/index.ts";
import type { Sprite } from "../art/pal.ts";
import { GATE_VERGE, siteGateOf } from "../figure/gate.ts";
import { waterIndex } from "../layout.ts";
import { CLEARS } from "../made-ground.ts";
import { S } from "../state.ts";
import { drawShades } from "../trees.ts";
import { type FreeDrawn, freesShown, inSight } from "./drawn.ts";

/** What the scene lends: a picture listed with everything that stands, at a depth. */
export type Stand = (s: Sprite, x: number, y: number, z: number) => void;
/** A view: its corner on a land (`cx`, `cy`), its size, the page's depth of that land's row 0 (`lz`), and the screen's clock. */
export interface Seen {
  readonly cx: number;
  readonly cy: number;
  readonly W: number;
  readonly H: number;
  readonly lz: number;
  readonly t: number;
}

/** A plot being cleared before the member's eyes: when it began, in screen seconds, and where from. */
type Clearing = { readonly at: number; readonly x: number; readonly y: number };

/**
 * Undergrowth over a land's plots in view: over each plot `wild` says, and over one being cleared
 * before the member's eyes (`clearing`), falling away from where it began as the screen's clock goes on;
 * none on the tiles of its yard's lane (`worn`, by tile), which is worn through it.
 */
export function standUnder(
  art: Pick<Art, "under" | "growth">,
  land: Land,
  wild: (n: number) => boolean,
  clearing: (p: Plot) => Clearing | undefined,
  v: Seen,
  stand: Stand,
  worn: Uint8Array | null = null,
): void {
  const { cx, cy, W, H } = v;
  const gate = land === S.home.land ? siteGateOf(land) : null;
  for (let n = 0; n < land.plots.length; n++) {
    const plot = land.plots[n];
    if (!plot) continue;
    const c = clearing(plot.plot);
    if (!wild(n) && !c) continue;
    const px = plot.x * TILE - cx;
    const py = plot.y * TILE - cy;
    if (px > W + 20 || py > H + 20 || px + plot.w * TILE < -20 || py + plot.h * TILE < -20) continue;
    const under = art.under[n];
    if (under) standGrowth(art, under, c, v, stand, worn, land.w, gate);
  }
}

/** One plot's undergrowth in view, but where a clearing (`c`) has opened out over it. */
function standGrowth(
  art: Pick<Art, "growth">,
  under: Under,
  c: Clearing | undefined,
  v: Seen,
  stand: Stand,
  worn: Uint8Array | null,
  w: number,
  gate: readonly [number, number] | null,
): void {
  const { cx, cy, W, H, lz, t } = v;
  for (let k = 0; k < under.x.length; k++) {
    // Two numbers, not a pair: this runs for every piece in view, every frame.
    const ux = under.x[k] ?? 0;
    const uy = under.y[k] ?? 0;
    const x = ux - cx;
    const y = uy - cy;
    if (x < -14 || x > W + 14 || y < -2 || y > H + 16) continue;
    // Feet wear the short brush away at a held gate, as on the lane itself.
    if (gate && (ux - gate[0] * TILE) ** 2 + (uy - gate[1] * TILE) ** 2 < GATE_VERGE ** 2) continue;
    if (worn !== null && worn[Math.floor((uy - 1) / TILE) * w + Math.floor(ux / TILE)] === 1) continue;
    if (c && Math.hypot(ux - c.x, uy - c.y) < (t - c.at) * CLEARS.speed) continue;
    const s = art.growth[under.pic[k] ?? 0];
    if (s) stand(s, x, y, uy + lz);
  }
}

/** The plots of a land kept clear: the one a new yard would own there. */
const clears = new WeakMap<Land, ReadonlySet<number>>();
const clearOf = (land: Land): ReadonlySet<number> => {
  const had = clears.get(land);
  if (had) return had;
  const made = new Set<number>(ownedFirst(land));
  clears.set(land, made);
  return made;
};

/** Whether a plot of a free site's land is laid as cleared ground: the small clearing a new yard would own. */
export const clearedOf =
  (land: Land) =>
  (n: number): boolean =>
    clearOf(land).has(n);

/** The free sites' lands in sight of a view whose corner lies at (`cx`, `cy`) of the page (the page's origin at `o`, in the country), each with its own corner in the view. */
export function freesIn(
  o: Pt,
  cx: number,
  cy: number,
  W: number,
  H: number,
): { d: FreeDrawn; cx: number; cy: number }[] {
  const out: { d: FreeDrawn; cx: number; cy: number }[] = [];
  for (const d of freesShown()) {
    const [x, y] = [cx - (d.at.x - o.x), cy - (d.at.y - o.y)];
    if (inSight(x, y, W, H, d.land, 0)) out.push({ d, cx: x, cy: y });
  }
  return out;
}

/** A free site's undergrowth and redwoods, listed with all that stands (`art`, the page's: its pictures of undergrowth). */
export function standFree(d: FreeDrawn, art: Pick<Art, "growth">, v: Seen, stand: Stand): void {
  const { cx, cy, W, H, lz } = v;
  for (const tr of d.art.trunks) {
    const [x, y] = [tr.x - cx, tr.y - cy];
    if (x >= -40 && x <= W + 40 && y >= -4 && y <= H + 80) stand(tr.s, x, y, tr.y + lz);
  }
  const clear = clearOf(d.land);
  standUnder(
    { under: d.art.under, growth: art.growth },
    d.land,
    (n) => !clear.has(n),
    () => undefined,
    v,
    stand,
  );
}

/** A free site's floor: its redwoods' shade, and its stream's glints. */
export function floorFree(g: Pen, d: FreeDrawn, art: Pick<Art, "shade">, v: Seen): void {
  const { cx, cy, W, H, t } = v;
  drawShades(g, { shade: art.shade, trunks: d.art.trunks }, () => 1, cx, cy, W, H);
  const { land } = d;
  const water = waterIndex(land);
  const [tx0, ty0] = [Math.max(0, Math.floor(cx / TILE) - 2), Math.max(0, Math.floor(cy / TILE) - 2)];
  const tx1 = Math.min(land.w - 1, Math.ceil((cx + W) / TILE) + 2);
  const ty1 = Math.min(land.h - 1, Math.ceil((cy + H) / TILE) + 2);
  glintsIn(g, land, water.tiles, water.rows, tx0, ty0, tx1, ty1, cx, cy, t);
}
