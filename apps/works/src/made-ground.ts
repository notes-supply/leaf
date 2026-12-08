/**
 * The yard's ground on the painter: drawn by the card each frame where the painter has one
 * (`ShaderGround`), else made from its art on the CPU a part at a time as it comes into view
 * (`MadeGround`), and who has cleared what (`Hands`).
 */
import type { Land, Plot } from "@sequoia-leaf/factory";
import type { Painter, Sheet } from "@sequoia-leaf/kit/painter.ts";
import { report } from "@sequoia-leaf/kit/report.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import type { Ground } from "./art/ground.ts";
import type { Box, Cleared } from "./ground-source.ts";
import type { Sign } from "./layout.ts";
import { softwareRenderer } from "./resolution.ts";
import { shapes } from "./shapes.ts";
import { YardFloor } from "./view/yard-ground.ts";

/** How fast a plot's undergrowth comes down, in art pixels a second from where it began (`S.clearing`), and at the least how far it goes. */
export const CLEARS = { speed: 260, reach: 420 } as const;

/** Whose the land is this frame: the plots cleared, those being cleared, and all of it as one line. */
export interface Hands {
  readonly cleared: Cleared;
  readonly clearing: readonly number[];
  readonly whose: string;
}

/** Whose the land is, for a land of `plots` plots: `cleared` those cleared, and `clearing` those being cleared. */
export function handsOf(plots: number, cleared: Cleared, clearing: readonly number[] = []): Hands {
  let whose = "";
  for (let n = 0; n < plots; n++) whose += clearing.includes(n) ? "2" : cleared(n) ? "1" : "0";
  return { cleared, clearing, whose };
}

/**
 * Whose the land is this frame, from the yard's layout and the plots being cleared (`S.clearing`).
 * A clearing is drawn only while its plot is the yard's: one that is not (Leaf refused the purchase
 * and put it back) stops at once, and is taken out of `clearing`.
 */
export function handsNow(
  L: { readonly owned: readonly boolean[]; readonly signs: readonly Sign[]; readonly yard: { readonly land: Land } },
  clearing: Map<Plot, unknown>,
): Hands {
  const { plots } = L.yard.land;
  plots.forEach((plot, n) => {
    if (clearing.has(plot.plot) && L.owned[n] !== true) clearing.delete(plot.plot);
  });
  const now = plots.flatMap((plot, n) => (clearing.has(plot.plot) ? [n] : []));
  return handsOf(plots.length, (n) => L.owned[n] === true && !now.includes(n), now);
}

interface Part extends Box {
  readonly sheet: Sheet;
}

/** How large a part of the ground made whole is, in art pixels: a view makes the few it shows as they come into it. */
const PART = 128;

/**
 * The yard's floor made on the CPU from its art (`Ground.painting`), a part at a time as it comes
 * into view, and over it what stands on it (`Ground.drawThings`). It has two callers and no others: the
 * 2D painter, and the card until its floor is ready (`ShaderGround`).
 */
export class MadeGround implements GroundOnCard {
  readonly #src: Ground;
  readonly #p: Painter;
  /** The parts made for each of the last two lines of whose the land is (now, and with what is being cleared cleared), by their corner. */
  readonly #made = new Map<string, Map<string, Part>>();

  constructor(src: Ground, p: Painter) {
    this.#src = src;
    this.#p = p;
  }

  /** The part of the ground in `view` (the page's art pixels), laid at the picture's corner. */
  lay(view: Box, hands: Hands): void {
    this.layFloor(view, hands);
    this.#src.drawThings(this.#p, view, hands.cleared);
  }

  /** The floor alone in `view`. */
  layFloor(view: Box, hands: Hands): void {
    this.#lay(view, view, hands);
  }

  /** The `n`th plot as it is once cleared, over the ground in view (the clearing's disc clips it). */
  layClearing(view: Box, land: Land, n: number, hands: Hands): void {
    const next = handsOf(land.plots.length, (k) => k === n || hands.cleared(k));
    for (const r of shapes(land)[n]?.rects ?? [])
      this.#lay({ x: r.x * TILE, y: r.y * TILE, w: r.w * TILE, h: r.h * TILE }, view, next);
  }

  drop(): void {
    // A Map goes on past what is deleted from it as it is walked.
    for (const whose of this.#made.keys()) this.#forget(whose);
  }

  /** The parts made for one line of whose the land is, let go with their sheets: one emptied (the card lost) or no longer kept. */
  #forget(whose: string): void {
    const parts = this.#made.get(whose);
    this.#made.delete(whose);
    for (const part of parts?.values() ?? []) this.#p.drop(part.sheet);
  }

  /** Lays what of the ground lies in `box` and in `view`, at its place in `view`, each part made the first time it is wanted. */
  #lay(box: Box, view: Box, hands: Hands): void {
    const b = this.#src.bounds;
    const x0 = Math.max(box.x, view.x, b.x);
    const y0 = Math.max(box.y, view.y, b.y);
    const x1 = Math.min(box.x + box.w, view.x + view.w, b.x + b.w);
    const y1 = Math.min(box.y + box.h, view.y + view.h, b.y + b.h);
    const parts = this.#partsFor(hands);
    for (let y = b.y + Math.floor((y0 - b.y) / PART) * PART; y < y1; y += PART)
      for (let x = b.x + Math.floor((x0 - b.x) / PART) * PART; x < x1; x += PART) {
        const key = `${x},${y}`;
        const part = parts.get(key) ?? this.#make(x, y, b, hands);
        parts.set(key, part);
        this.#from(part, box, view);
      }
  }

  /** Lays what of `part` lies in `box`, at its place in `view`. */
  #from(part: Part, box: Box, view: Box): void {
    const x0 = Math.max(box.x, view.x, part.x);
    const y0 = Math.max(box.y, view.y, part.y);
    const x1 = Math.min(box.x + box.w, view.x + view.w, part.x + part.w);
    const y1 = Math.min(box.y + box.h, view.y + view.h, part.y + part.h);
    if (x1 > x0 && y1 > y0)
      this.#p.from(part.sheet, x0 - part.x, y0 - part.y, x1 - x0, y1 - y0, x0 - view.x, y0 - view.y);
  }

  #make(x: number, y: number, b: Box, hands: Hands): Part {
    const box = { x, y, w: Math.min(PART, b.x + b.w - x), h: Math.min(PART, b.y + b.h - y) };
    const { c, g } = makeCanvas(box.w, box.h);
    const painting = this.#src.painting(g, box, hands.cleared);
    while (painting.next().done !== true);
    const sheet = this.#p.sheet(box.w, box.h, () => this.#forget(hands.whose));
    sheet.put(c, 0, 0);
    return { ...box, sheet };
  }

  #partsFor(hands: Hands): Map<string, Part> {
    const had = this.#made.get(hands.whose);
    if (had) return had;
    // Two kept: the ground now, and the ground with a plot being cleared cleared.
    for (const whose of this.#made.keys()) if (this.#made.size >= 2) this.#forget(whose);
    const parts = new Map<string, Part>();
    this.#made.set(hands.whose, parts);
    return parts;
  }
}

/** The ground under the yard, whichever way it is drawn: on the card by its shader, or made on the CPU (the 2D painter). */
export interface GroundOnCard {
  lay(view: Box, hands: Hands): void;
  layClearing(view: Box, land: Land, n: number, hands: Hands): void;
  drop(): void;
}

/**
 * The yard's floor drawn by the card each frame (`view/yard-ground.ts`), and over it what stands on it
 * (`Ground.drawThings`). Until the card has the floor ready, the floor made on the CPU stands in (the
 * two match to the pixel but a few), so that no frame waits for a compile; if it never comes ready,
 * the stand-in stays.
 */
export class ShaderGround implements GroundOnCard {
  readonly #src: Ground;
  readonly #p: Painter;
  readonly #floor: YardFloor;
  readonly #made: MadeGround;

  constructor(src: Ground, p: Painter) {
    this.#src = src;
    this.#p = p;
    this.#floor = floorOn(p);
    this.#made = new MadeGround(src, p);
  }

  lay(view: Box, hands: Hands): void {
    if (this.#drawn(view, hands)) this.#made.drop();
    else this.#made.layFloor(view, hands);
    this.#src.drawThings(this.#p, view, hands.cleared);
  }

  /** The `n`th plot cleared, over the floor in view, inside the clearing's disc (`Painter.disc`, set by the scene). */
  layClearing(view: Box, land: Land, n: number, hands: Hands): void {
    const next = handsOf(land.plots.length, (k) => k === n || hands.cleared(k));
    if (!this.#drawn(view, next)) this.#made.layClearing(view, land, n, hands);
  }

  drop(): void {
    this.#made.drop();
  }

  /** Whether the card drew the floor of `view`: not while it is still compiling it. */
  #drawn(view: Box, hands: Hands): boolean {
    let drawn = false;
    this.#p.custom((gl, frame) => {
      drawn =
        this.#floor.ready(gl) &&
        this.#floor.draw(gl, frame, this.#src.land, hands.cleared, hands.whose, view.x, view.y);
    });
    return drawn;
  }
}

const floors = new WeakMap<Painter, YardFloor>();
/** The yard's floor on a painter's card, asked for as soon as its picture opens (`YardFloor.open`), made again after the card is lost and restored. */
export function floorOn(p: Painter): YardFloor {
  const had = floors.get(p);
  if (had) return had;
  const floor = new YardFloor();
  floors.set(p, floor);
  p.restored(() => floor.forget());
  if (onCard(p)) p.custom((gl) => floor.open(gl));
  return floor;
}

/**
 * Whether the floor is drawn by the card: where the painter has one, and not where it is a software
 * renderer. There the shader's noise for every pixel of every frame is the CPU's work (11 frames a
 * second in production), and the floor stays made on the CPU, a part at a time, laid each frame.
 */
const onCard = (p: Painter): boolean => p.webgl && !softwareRenderer(p.renderer);

const readyAfter = (ms: number): string => `ready ${Math.round(ms)} ms after it was sent`;

/**
 * Once a page open, two seconds after its first frame, through the page's reports: how the floor came
 * to the card, for tuning from members' own cards (Direct3D on Windows among them, which cannot be
 * measured here). The renderer's family only, nothing that tells one member's card from another's. A
 * floor that comes ready after that is said on a line of its own when it does.
 */
export function tellFloor(p: Painter, longest: number, rested: boolean): void {
  const floor = floors.get(p);
  if (!floor || !p.webgl) return;
  const frame = `longest frame in the first 2 s ${Math.round(longest)} ms${rested ? " (the page rested)" : ""}`;
  if (!onCard(p)) {
    report("error", `Works floor: ${family(p.renderer)}; kept on the CPU floor: software renderer; ${frame}`);
    return;
  }
  const card = `Works floor: ${family(p.renderer)}; parallel compile ${floor.parallel ? "yes" : "no"}`;
  report("error", `${card}; ${floor.readyIn === null ? "not ready yet" : readyAfter(floor.readyIn)}; ${frame}`);
  // Ready later (a slow compile, the number the report is for): said on a line of its own when it comes.
  if (floor.readyIn === null) floor.whenReady = (ms) => report("error", `${card}; ${readyAfter(ms)}`);
}

/** A renderer's family: who made the card and what the browser draws through, without the model. */
export function family(renderer: string): string {
  const maker = /swiftshader|llvmpipe|software/i.test(renderer)
    ? "software"
    : /nvidia|geforce|quadro/i.test(renderer)
      ? "NVIDIA"
      : /\bamd\b|radeon/i.test(renderer)
        ? "AMD"
        : /intel/i.test(renderer)
          ? "Intel"
          : /apple/i.test(renderer)
            ? "Apple"
            : /adreno|mali|powervr/i.test(renderer)
              ? "mobile"
              : "other";
  const through = /d3d11|direct3d ?11/i.test(renderer)
    ? "Direct3D 11"
    : /d3d9|direct3d ?9/i.test(renderer)
      ? "Direct3D 9"
      : /metal/i.test(renderer)
        ? "Metal"
        : /vulkan/i.test(renderer)
          ? "Vulkan"
          : /opengl/i.test(renderer)
            ? "OpenGL"
            : "";
  return through === "" ? maker : `${maker}, ${through}`;
}

const made = new WeakMap<Ground, GroundOnCard>();
/** The ground on a painter, one for each ground as long as it is: on the card while the painter has one (not after it falls back to 2D), else made on the CPU. */
export function madeFor(src: Ground, p: Painter): GroundOnCard {
  const card = onCard(p);
  const had = made.get(src);
  if (had && had instanceof ShaderGround === card) return had;
  const m = card ? new ShaderGround(src, p) : new MadeGround(src, p);
  made.set(src, m);
  return m;
}
