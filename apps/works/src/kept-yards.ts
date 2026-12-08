/**
 * The neighbours' yards (`neighbours.ts`) made once into kept pictures and laid each frame: a yard a
 * part of 128 art pixels at a time, the parts in view nearest the middle first, each made of its floor
 * by the yard's own shader, the pictures that stand on the floor, and its pieces as the scene draws a
 * still (`bake`), within a few milliseconds a frame; a frame lays the parts made, a picture each.
 * Nothing of a neighbour is worked out again each frame. A yard's parts are let go when its still is
 * (its revision moved, or it went out of sight), and past as many as are kept, those longest unseen.
 */
import type { Land, Yard } from "@sequoia-leaf/factory";
import type { Layer, Painter } from "@sequoia-leaf/kit/painter.ts";

import { TILE } from "./art/belts.ts";
import { type Ground, makeGround } from "./art/ground.ts";
import type { Box } from "./ground-source.ts";
import { layout } from "./layout.ts";
import { floorOn, partsIn } from "./made-ground.ts";
import { origin } from "./origin.ts";
import type { StillDrawn } from "./stills/drawn.ts";

/** How long a frame may spend making neighbours' parts, in milliseconds: one at least while any in view is wanted. */
const MAKE_MS = 4;
/** How large a part of a neighbour's yard is, in art pixels: one made with the CPU four times slower stays near a frame's time. */
const SIDE = 128;
/** How many parts are kept at most, 64 KB each. */
const KEPT = 640;

/** A part made: its picture, its box of its yard's land, and the frame it was last laid in. */
interface Part {
  readonly layer: Layer;
  used: number;
}

const kept = new Map<string, { readonly yard: Yard; readonly parts: Map<string, Part> }>();
const spare: Layer[] = [];
const grounds = new WeakMap<Land, Ground>();
const clock = { frame: 0 };

/**
 * Lays the neighbours' yards (`stills`, nearest first) that meet `view` (the page's pixels), making
 * what of them is not made yet as the frame's time allows. `bake` draws a part's pieces, `gone` lets
 * go what the scene keeps of a yard no longer shown.
 */
export function layNeighbours(
  g: Painter,
  view: Box,
  stills: readonly StillDrawn[],
  bake: (d: StillDrawn, part: Box) => void,
  gone: (yard: Yard) => void,
): void {
  clock.frame++;
  const shown = new Set(stills.map((d) => d.tag));
  for (const [tag, y] of kept)
    if (!shown.has(tag)) {
      for (const part of y.parts.values()) letGo(part);
      kept.delete(tag);
      gone(y.yard);
    }
  const o = origin();
  const until = performance.now() + MAKE_MS;
  let made = 0;
  for (const d of stills) {
    const { land } = d.yard;
    const [ax, ay] = [d.at.x - o.x, d.at.y - o.y];
    // The picture's origin reads an art pixel past its right and bottom edges (`readBy`).
    const seen = { x: view.x - ax, y: view.y - ay, w: view.w + 1, h: view.h + 1 };
    const y = kept.get(d.tag) ?? { yard: d.yard, parts: new Map<string, Part>() };
    kept.set(d.tag, y);
    const [mx, my] = [seen.x + seen.w / 2, seen.y + seen.h / 2];
    const away = (b: Box): number => Math.hypot(b.x + b.w / 2 - mx, b.y + b.h / 2 - my);
    for (const box of partsIn(seen, { x: 0, y: 0, w: land.w * TILE, h: land.h * TILE }, SIDE).toSorted(
      (a, b) => away(a) - away(b),
    )) {
      const key = `${box.x},${box.y}`;
      let part = y.parts.get(key);
      if (part === undefined && (made === 0 || performance.now() < until)) {
        const layer = spare.pop() ?? g.layer();
        if (make(g, layer, d, box, bake)) {
          y.parts.set(key, (part = { layer, used: 0 }));
          made++;
        } else spare.push(layer);
      }
      if (part === undefined) continue;
      part.used = clock.frame;
      g.from(part.layer, 0, 0, box.w, box.h, ax + box.x - view.x, ay + box.y - view.y);
    }
  }
  trim();
}

/** A part of a neighbour's yard made on `layer`: its floor, what stands on it, and its pieces. False while the floor's shader is not ready. */
function make(g: Painter, layer: Layer, d: StillDrawn, box: Box, bake: (d: StillDrawn, part: Box) => void): boolean {
  const floor = floorOn(g);
  let ready = false;
  g.custom((gl) => {
    ready = floor.ready(gl);
  });
  if (!ready) return false;
  const L = layout(d.yard);
  const cleared = (n: number): boolean => L.owned[n] === true;
  layer.begin(box.w, box.h);
  g.custom((gl, frame) => {
    floor.draw(gl, frame, d.yard.land, { cleared, whose: d.tag }, box.x, box.y);
  });
  const ground = grounds.get(d.yard.land) ?? makeGround(d.yard.land);
  grounds.set(d.yard.land, ground);
  ground.drawThings(g, box, cleared);
  bake(d, box);
  layer.end();
  return true;
}

function letGo(part: Part): void {
  part.layer.release();
  spare.push(part.layer);
}

/** Past as many parts as are kept, those laid longest ago let go. */
function trim(): void {
  const all = [...kept.values()].flatMap((y) => [...y.parts].map(([key, part]) => ({ y, key, part })));
  if (all.length <= KEPT) return;
  for (const { y, key, part } of all.toSorted((a, b) => a.part.used - b.part.used).slice(0, all.length - KEPT)) {
    if (part.used === clock.frame) break;
    letGo(part);
    y.parts.delete(key);
  }
}
