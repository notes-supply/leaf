/**
 * A rock face drawn as one cliff along its line: up its slope (the way the land rises) its lip, lit,
 * with a lip of turf where turf lies above; down it its foot, in shadow; between, strata that run
 * along the face, each so many pixels down from the lip, so they follow the lip round every turn; and
 * the whole face lit as it faces the light, from the upper left, as the Works lights everything.
 * How far a pixel is from the lip and the foot comes from the face's own tiles (`Shapes.faceSpan`):
 * the land's height hardly drops across a face, so it is the face's breadth that says how tall it
 * stands. Beside its foot the ground lies in its shadow, with scree (`underCliff`).
 */

import { hash, vnoise } from "@sequoia-leaf/kit/util.ts";

import { dither } from "./floors.ts";
import { at, G, P } from "./looks.ts";
import type { Patch } from "./patch.ts";
import type { Shapes } from "./shapes.ts";

/** Pixels down the face from one stratum to the next. */
const STRATUM = 6;

/** Scratch for where a pixel lies on its face. */
const span = { up: 0, down: 0, dx: 0, dy: 0 };

/** A pixel of a rock face, at (`x`, `y`), its edge wandered to (`jx`, `jy`), on the face tile at `tj`. */
export function cliff(p: Patch, s: Shapes, x: number, y: number, jx: number, jy: number, tj: number): number {
  s.faceSpan(tj, jx, jy, span);
  const { up, down, dx, dy } = span;
  // The face looks down its slope, the other way from `dx`, `dy`: lit where that is toward the upper left.
  const lit = (dx + dy) / Math.hypot(dx, dy) / Math.SQRT2;
  const lip = 3 + hash(x >> 1, y >> 1, 18) * 1.5;
  if (up < lip) {
    const above = p.look[s.pick(jx + dx * 10, jy + dy * 10)] ?? 0;
    if (up < 1.6 && (above === G.grass || above === G.trees)) return at(P.green, hash(x, 2, 19) > 0.5 ? 1 : 2);
    return at(P.stone, lit > -0.4 ? 3 : 2);
  }
  if (down < 1.5) return at(P.deep, 0);
  if (down < 3.5) return at(P.stone, 0);
  const strata = (up + (vnoise(jx / 60, jy / 60, 25) - 0.5) * 0.8) / STRATUM;
  const band = Math.floor(strata);
  const t = up / (up + down);
  // A dark line under every other stratum; the rock between darker down the face, and darker where it faces away from the light.
  if ((band & 1) === 1 && strata - band > 0.82) return at(P.stone, 0.3 + lit * 0.4);
  return at(P.stone, 1.3 + lit * 0.8 - t * 0.9 + ((band & 1) === 1 ? -0.2 : 0.2) + dither(x, y) * 0.6);
}

/** How much a point of the land beside a face (`near` the face field there) lies in its shadow, below its foot: 0 where none, up to 1 hard under it. */
export function underCliff(s: Shapes, near: number, jx: number, jy: number): number {
  return s.belowFace(jx, jy) ? Math.min(1, near * 2.5) : 0;
}
