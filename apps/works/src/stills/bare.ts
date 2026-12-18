import type { Land, Plot } from "@sequoia-leaf/factory";

import { TILE } from "../art/belts.ts";
import type { Art, Under } from "../art/index.ts";
import type { Sprite } from "../art/pal.ts";
import { GATE_VERGE, siteGateOf } from "../figure/gate.ts";
import { CLEARS } from "../made-ground.ts";
import { S } from "../state.ts";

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
