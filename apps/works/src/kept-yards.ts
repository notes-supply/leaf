/**
 * The neighbours' yards (`neighbours.ts`) made once into kept pictures and laid each frame: a yard a
 * part of 128 art pixels at a time, the parts in view nearest the middle first, each made of its floor
 * by the yard's own shader, the pictures that stand on the floor, and its pieces as the scene draws a
 * still (`bake`), within a few milliseconds a frame; a frame lays the parts made, a picture each.
 * Nothing of a neighbour is worked out again each frame. A yard's parts are let go when its still is
 * (its revision moved, or it went out of sight), and past as many as are kept, those longest unseen.
 * At the Map's 8 step the parts are made at that scale (`DRAWN_BACK`): each a picture of 128 pixels
 * holding 256 art pixels a side, the yard drawn back as the country is, four times the land a part.
 */
import type { Land, Yard } from "@sequoia-leaf/factory";
import type { Layer, Painter, Sheet } from "@sequoia-leaf/kit/painter.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import { type Ground, makeGround } from "./art/ground.ts";
import type { Box, Cleared } from "./ground-source.ts";
import { layout } from "./layout.ts";
import { floorOn, partsIn } from "./made-ground.ts";
import { origin } from "./origin.ts";
import type { StillDrawn } from "./stills/drawn.ts";

/** How long a frame may spend making neighbours' parts, in milliseconds: one at least while any in view is wanted. */
const MAKE_MS = 4;
/** How large a part of a neighbour's yard is, in art pixels: one made with the CPU four times slower stays near a frame's time. */
const SIDE = 128;
/** How many parts are kept at most, 64 KB each, at either scale (40 MB). */
const KEPT = 640;

/** How a yard's parts are made and laid: their pixels to an art pixel, and the frame's pixels to the page's. */
export interface Laid {
  readonly scale: number;
  readonly k: number;
}
/** Close in: a part's pixel an art pixel, laid on the page's pixels. */
const CLOSE: Laid = { scale: 1, k: 1 };
/** At the 8 step: a part's pixel two art pixels, laid on the frame's, a screen pixel each. */
export const DRAWN_BACK: Laid = { scale: 0.5, k: 0.5 };

/** How large a square of a part has the pictures that stand on its floor made ahead (`ready`), in art pixels. */
const AHEAD = 32;
/** A painter that draws nothing: what stands on the floor made ahead, its pictures kept, nothing laid. */
const NOWHERE = { part: (): void => undefined };

/** A part made: its picture, its box of its yard's land, and the frame it was last laid in. */
interface Part {
  readonly layer: Layer;
  used: number;
}

interface Order {
  readonly seen: Box;
  readonly parts: readonly { readonly box: Box; readonly key: string; readonly distance: number }[];
}

/** Keep the same centre-first order until the camera moves. Parts are clipped at a yard's edges. */
function ordered(seen: Box, land: Land, scale: number): Order {
  const mx = seen.x + seen.w / 2;
  const my = seen.y + seen.h / 2;
  const parts = partsIn(seen, { x: 0, y: 0, w: land.w * TILE, h: land.h * TILE }, SIDE / scale)
    .map((box) => ({
      box,
      key: `${box.x},${box.y}`,
      distance: Math.hypot(box.x + box.w / 2 - mx, box.y + box.h / 2 - my),
    }))
    .toSorted((a, b) => a.distance - b.distance);
  return { seen, parts };
}

/** Each still's parts at a scale, by its tag and that scale (`Laid`). */
const kept = new Map<
  string,
  {
    readonly yard: Yard;
    readonly scale: number;
    readonly parts: Map<string, Part>;
    readonly ahead: Map<string, number | "ready">;
    order: Order | null;
  }
>();
const spare: Layer[] = [];
const grounds = new WeakMap<Land, Ground>();
const clock = { frame: 0, squares: 0 };
/** The painters told to forget every part when their card is restored: its textures come back empty. */
const heard = new WeakSet<Painter>();

/**
 * Lays the neighbours' yards (`stills`, nearest first) that meet `view` (the page's pixels), making
 * what of them is not made yet as the frame's time allows, as `laid` says. `bake` draws a part's pieces,
 * `gone` lets go what the scene keeps of a yard no longer shown. Parts made at another scale are kept
 * as they are, to be laid again at their step, or let go as the longest unseen.
 */
export function layNeighbours(
  g: Painter,
  view: Box,
  stills: readonly StillDrawn[],
  bake: (d: StillDrawn, part: Box) => void,
  gone: (yard: Yard) => void,
  laid: Laid = CLOSE,
): void {
  clock.frame++;
  clock.squares = 0;
  if (!heard.has(g)) {
    heard.add(g);
    g.restored(() => {
      for (const y of kept.values()) for (const part of y.parts.values()) letGo(part);
      kept.clear();
    });
  }
  const keyOf = (d: StillDrawn): string => `${d.tag}@${laid.scale}`;
  const shown = new Set(stills.map(keyOf));
  for (const [key, y] of kept)
    if (y.scale === laid.scale && !shown.has(key)) {
      for (const part of y.parts.values()) letGo(part);
      kept.delete(key);
      if (laid.scale === 1) gone(y.yard);
    }
  const o = origin();
  const until = performance.now() + MAKE_MS;
  let made = 0;
  for (const d of stills) {
    const { land } = d.yard;
    const [ax, ay] = [d.at.x - o.x, d.at.y - o.y];
    // The picture's origin reads an art pixel past its right and bottom edges (`readBy`).
    const seen = { x: view.x - ax, y: view.y - ay, w: view.w + 1, h: view.h + 1 };
    const y = kept.get(keyOf(d)) ?? {
      yard: d.yard,
      scale: laid.scale,
      parts: new Map<string, Part>(),
      ahead: new Map<string, number | "ready">(),
      order: null,
    };
    kept.set(keyOf(d), y);
    if (y.ahead.size === 0 && clock.squares > 0 && performance.now() >= until) continue;
    const was = y.order?.seen;
    if (!y.order || !was || was.x !== seen.x || was.y !== seen.y || was.w !== seen.w || was.h !== seen.h)
      y.order = ordered(seen, land, laid.scale);
    for (const { box, key } of y.order.parts) {
      let part = y.parts.get(key);
      // The pictures that stand on its floor first, a few squares a frame: made for the first time, they are most of a part's cost.
      if (part === undefined && !ahead(d, box, key, y.ahead, until)) continue;
      if (part === undefined && (made === 0 || performance.now() < until)) {
        const layer = spare.pop() ?? g.layer();
        if (make(g, layer, d, box, bake, laid.scale)) {
          y.parts.set(key, (part = { layer, used: 0 }));
          made++;
        } else spare.push(layer);
      }
      if (part === undefined) continue;
      part.used = clock.frame;
      const [x, y0] = [(ax + box.x - view.x) * laid.k, (ay + box.y - view.y) * laid.k];
      const w = box.w * laid.scale;
      const h = box.h * laid.scale;
      if (laid.k === laid.scale) g.from(part.layer, 0, 0, w, h, x, y0);
      else g.stretchFrom(part.layer, 0, 0, w, h, x, y0, box.w * laid.k, box.h * laid.k);
    }
  }
  trim();
}

/** Whether the pictures that stand on the floor of `box` are all made, making more of them, a square at a time, while the frame's time lasts (one square a frame at least). */
function ahead(d: StillDrawn, box: Box, key: string, done: Map<string, number | "ready">, until: number): boolean {
  let k = done.get(key) ?? 0;
  if (k === "ready") return true;
  // Building the squares and asking for the yard's layout are part of the same budget as painting.
  if (clock.squares > 0 && performance.now() >= until) return false;
  const squares = partsIn(box, box, AHEAD);
  const L = layout(d.yard);
  const cleared = (n: number): boolean => L.owned[n] === true;
  const ground = groundOf(d.yard.land);
  ground.lane = L.lane;
  while (k < squares.length && (performance.now() < until || clock.squares === 0)) {
    clock.squares++;
    const square = squares[k];
    // A square whose redwood is still being painted (`until`) is gone on with next frame.
    if (square && !ground.drawThings(NOWHERE, square, cleared, until)) break;
    k++;
  }
  const ready = k >= squares.length;
  done.set(key, ready ? "ready" : k);
  return ready && performance.now() < until;
}

/** A land's ground on its site, made once: what stands on its floor drawn from it, its pictures kept. */
export function groundOf(land: Land): Ground {
  const ground = grounds.get(land) ?? makeGround(land, true);
  grounds.set(land, ground);
  return ground;
}

/**
 * A part of a neighbour's yard made on `layer` at `scale`: its floor, what stands on it, and its
 * pieces. Its floor by the card's shader; where that will never come (a device whose link was slow,
 * a card that gave up or refused it, no card at all), made on the CPU from its art, as the member's
 * own is. False while the shader is not ready.
 */
function make(
  g: Painter,
  layer: Layer,
  d: StillDrawn,
  box: Box,
  bake: (d: StillDrawn, part: Box) => void,
  scale: number,
): boolean {
  const floor = floorOn(g);
  let ready = false;
  g.custom((gl) => {
    ready = floor.ready(gl);
  });
  if (!ready && g.webgl && !floor.never) return false;
  const L = layout(d.yard);
  const cleared = (n: number): boolean => L.owned[n] === true;
  const ground = groundOf(d.yard.land);
  // Its lane, as its own layout has it: the floor and what stands on it are made with it.
  ground.lane = L.lane;
  layer.begin(box.w * scale, box.h * scale, undefined, scale);
  if (ready)
    g.custom((gl, frame) => {
      floor.draw(gl, frame, d.yard.land, { cleared, whose: d.tag, sited: true, lane: L.lane }, box.x, box.y);
    });
  else floorFromArt(g, ground, box, cleared);
  ground.drawThings(g, box, cleared);
  bake(d, box);
  layer.end();
  return true;
}

/** The sheet each painter lays a part's floor made on the CPU through: put, laid, and flushed with its part (`Layer.end`) before the next. */
const cpuSheets = new WeakMap<Painter, Sheet>();

/** A part's floor made on the CPU from its ground's art (`Ground.painting`). */
function floorFromArt(g: Painter, ground: Ground, box: Box, cleared: Cleared): void {
  const { c, g: art } = makeCanvas(box.w, box.h);
  const painting = ground.painting(art, box, cleared);
  while (painting.next().done !== true);
  const side = SIDE / DRAWN_BACK.scale;
  const sheet = cpuSheets.get(g) ?? g.sheet(side, side, () => cpuSheets.delete(g));
  cpuSheets.set(g, sheet);
  sheet.put(c, 0, 0);
  g.from(sheet, 0, 0, box.w, box.h, 0, 0);
}

function letGo(part: Part): void {
  part.layer.release();
  spare.push(part.layer);
}

/** Past as many parts as are kept, those laid longest ago let go. */
function trim(): void {
  let count = 0;
  for (const y of kept.values()) count += y.parts.size;
  if (count <= KEPT) return;
  const all = [...kept.values()].flatMap((y) => [...y.parts].map(([key, part]) => ({ y, key, part })));
  for (const { y, key, part } of all.toSorted((a, b) => a.part.used - b.part.used).slice(0, all.length - KEPT)) {
    if (part.used === clock.frame) break;
    letGo(part);
    y.parts.delete(key);
  }
}
