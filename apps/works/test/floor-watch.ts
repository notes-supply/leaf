import { expect } from "bun:test";

/**
 * The floor (`src/floor.ts`) watched on the stand-in card, for its tests: every box its source is
 * asked to paint, a clock that moves only as a test and the painting move it, and which painting
 * each place of the window's sheet shows, read from the card's copies.
 */
import { LAND } from "@sequoia-leaf/factory";
import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, type SentBox } from "@sequoia-leaf/kit/standin-gl.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { CHUNK, Floor, type Hands } from "../src/floor.ts";
import type { Box, Cleared, GroundSource } from "../src/ground-source.ts";

/** The card every floor test draws on: each test file puts it in place with `standInCanvases`. */
export const card = new FakeCard();

/** A painting the source finished: its box, which plots it was painted with cleared, what for, onto which canvas, and how many copies the card had made by then. */
export interface Done {
  readonly box: Box;
  readonly bits: string;
  readonly key: string;
  readonly on: unknown;
  readonly copies: number;
  readonly clears: number;
}

/**
 * A floor on the stand-in card, with every box its source is asked to paint written down, and a
 * clock that moves only as the test moves it, and as painting does: `takes` milliseconds a chunk.
 */
export interface Watched {
  readonly floor: Floor;
  readonly p: Painter;
  readonly src: GroundSource;
  readonly painted: Box[];
  readonly done: Done[];
  readonly clock: { at: number };
  /** The floor's sheet, by its number on the card; and which painting each of its places shows, as far as the card's copies have been read. */
  readonly sheet: number;
  readonly places: Map<string, Done>;
  readonly read: { clears: number; copies: number };
  /** Every copy onto the sheet, in order: where, and the box painted. */
  readonly history: { readonly at: string; readonly box: Box }[];
}
/** How many times the card's record has been cleared, so a copy is matched with the painting it copied. */
const log = { clears: 0 };
export const bitsOf = (cleared: Cleared): string => LAND.plots.map((_, n) => (cleared(n) ? "1" : "0")).join("");

export function watched(of: GroundSource, takes = 0, clock = { at: 0 }): Watched {
  const painted: Box[] = [];
  const done: Done[] = [];
  const src: GroundSource = {
    bounds: of.bounds,
    key: (b, cleared) => of.key(b, cleared),
    rough: (tx, ty, cleared) => of.rough(tx, ty, cleared),
    // The country's ground alone, where the source says so, for the land's workers (`floor-workers.test.ts`).
    ...(of.plain ? { plain: (b: Box) => of.plain?.(b) ?? null } : {}),

    *painting(g, b, cleared) {
      painted.push(b);
      yield* of.painting(g, b, cleared);
      clock.at += takes;
      const key = of.key(b, cleared);
      done.push({ box: b, bits: bitsOf(cleared), key, on: g.canvas, copies: card.copied.length, clears: log.clears });
    },
  };
  // How often its land has changed, read as it is now, where the source says (a getter: a spread would copy its value).
  if ("revision" in of) Object.defineProperty(src, "revision", { get: () => of.revision });
  const c = document.createElement("canvas");
  c.width = 400;
  c.height = 300;
  const p = must(Painter.open(c, scope()), "painter");
  const before = new Set(card.textures.keys());
  const floor = new Floor(src, p, () => clock.at);
  const sheet = must(
    [...card.textures.keys()].find((id) => !before.has(id)),
    "the floor's sheet",
  );
  return {
    floor,
    p,
    src,
    painted,
    done,
    clock,
    sheet,
    places: new Map(),
    read: { clears: -1, copies: 0 },
    history: [],
  };
}

/** Reads the card's copies onto the floor's sheet since last read: which painting each copied, and so what its place shows. */
export function readCopies(w: Watched): void {
  if (w.read.clears !== log.clears) Object.assign(w.read, { clears: log.clears, copies: 0 });
  for (let i = w.read.copies; i < card.copied.length; i++) {
    const copy = must(card.copied[i], "a copy");
    if (copy.onto !== w.sheet) continue;
    // A chunk the land's workers painted is put as its pixels (`ImageData`): it is matched by them.
    const pic: unknown = copy.pic;
    const pixels = typeof pic === "object" && pic !== null && "data" in pic ? pic.data : null;
    const from = must(
      w.done.findLast((d) => (d.on === copy.pic || d.on === pixels) && (d.clears < log.clears || d.copies <= i)),
      "the painting copied",
    );
    w.places.set(`${copy.x},${copy.y}`, from);
    w.history.push({ at: `${copy.x},${copy.y}`, box: from.box });
  }
  w.read.copies = card.copied.length;
}

/** A frame's floor under a view: how many boxes the source painted for it, the boxes the card drew, and the pictures copied to it. */
export function frame(
  w: Watched,
  view: Box,
  h: Hands,
): { painted: number; drawn: SentBox[]; copied: number; parts: SentBox[] } {
  readCopies(w);
  w.painted.length = 0;
  card.clear();
  log.clears++;
  w.p.begin(null);
  w.floor.lay(view, h);
  w.p.end();
  readCopies(w);
  const drawn = card.batches.flatMap((b) => b.boxes);
  return { painted: w.painted.length, drawn, copied: card.copied.length, parts: card.boxesFrom(w.sheet) };
}

/** Paints ahead, as frames with time to spare would, until nothing is left, the camera still over `view`. */
export function settle(w: Watched, h: Hands, view: Box = { x: 0, y: 0, w: 1, h: 1 }): void {
  for (let k = 0; k < 400 && w.floor.waiting > 0; k++) w.floor.paintAhead(h, view, w.clock.at);
  readCopies(w);
}

/** That every part of a view laid from the sheet shows, at each place, the chunk painted for exactly that place, for what it must show. */
export function laidRight(w: Watched, view: Box, parts: readonly SentBox[], h: Hands): void {
  for (const part of parts)
    for (let sy = Math.floor(part.sy / CHUNK.h) * CHUNK.h; sy < part.sy + part.h; sy += CHUNK.h)
      for (let sx = Math.floor(part.sx / CHUNK.w) * CHUNK.w; sx < part.sx + part.w; sx += CHUNK.w) {
        const shown = must(w.places.get(`${sx},${sy}`), "a picture at the place laid");
        expect([shown.box.x, shown.box.y]).toEqual([view.x + part.x + sx - part.sx, view.y + part.y + sy - part.sy]);
        expect(shown.key).toBe(w.src.key(shown.box, h.cleared));
      }
}

/** How many pixels some boxes cover, together. */
export const area = (bs: readonly { w: number; h: number }[]): number => bs.reduce((sum, b) => sum + b.w * b.h, 0);
