/**
 * The ground of a yard on its site: the country's (`art/country/`, `countryGround`) with the running
 * yard's land laid over it (`docs/COUNTRY.md`, section 11), and the land of each neighbour's yard
 * held still (`lay`, `stills/`). On the tiles of a yard's plots, its own ground as a yard alone has it
 * (`art/ground.ts`): its floor on the plots it has cleared, the forest's elsewhere, the stream, what
 * lies in the ground and the flowers on its own plots. Everywhere else, the country's. The forest that
 * rings a yard alone, and the ferns along its near edge, are a yard alone's: here the country goes on
 * round it.
 *
 * Where the two meet there is no seam. A pixel is the yard's where the tile its edge has wandered to
 * (as the yard's floor wanders every edge, `floorOf`) is on one of the land's plots, so the line
 * between them wanders as every edge of the ground does and never keeps to the grid. And the yard
 * paints in the country's pixels: its floor's noises are the country's own at the same place
 * (`floorOf` with the land's corner), so its grass and the meadow round it, and its forest's floor
 * and the country's woods, are drawn from the same drifts.
 *
 * A box's key is the country's (where it lies in the country, and the land that came under it) with
 * each laid land's under it (which of its plots are cleared), and `revision` counts the country's
 * changes and the stills laid: the floor reads both (`Hands.whose`), so a plot bought repaints only
 * its own chunks, and land arriving, or a still laid or let go, only the boxes that read it.
 *
 * Another of your yards may come to run in place of this one (`run`: you stepped onto your outpost's
 * land, `yours.ts`). The ground stays the same source: a land of yours reads the same in a key whether
 * it runs or is laid beside the one that does (`yoursTag`, its corner in the country, the plots it has
 * cleared), so with the floor's chunks kept where they lie in the country (`floor.ts`), nothing is
 * painted again for it.
 */
import { type Land, NONE } from "@sequoia-leaf/factory";
import { type Pt, vnoise } from "@sequoia-leaf/kit/util.ts";
import type { Region, TileBox } from "@sequoia-leaf/land";

import type { Box, Cleared, YardGround } from "../ground-source.ts";
import { origin } from "../origin.ts";
import { TILE } from "./belts.ts";
import { painted } from "./country/paint.ts";
import { countryGround, plainCountry } from "./country/source.ts";
import { floorOf, keyOf, landOver, pack, ROUGH } from "./ground.ts";

/**
 * A land laid over the country: the land, its corner in the country (art pixels), which plots it has
 * cleared, and its tag (a still's, a free site's, or one of your yards', `yoursTag`), which its boxes'
 * keys read. `whose`, where it says, is laid again when it changes without changing a key: which plots
 * one of your yards has cleared, which its keys read anyway.
 */
export interface Laid {
  readonly land: Land;
  readonly at: Pt;
  readonly cleared: Cleared;
  readonly tag: string;
  readonly whose?: string;
}

/** The tag of a land of yours (the home's or an outpost's) in a key: the same whether it runs or is laid. */
export const yoursTag = (land: Land): string => `yours:${land.id ?? ""}`;

/** The ground of a yard on its site, and what it is told when the country's land changes. */
export interface SitedGround extends YardGround {
  /** The country's land over a box of its tiles changed: the boxes that read it paint again. */
  changed(box: TileBox): void;
  /** How many times the country's land, or the stills laid over it, have changed under this ground. */
  readonly revision: number;
  /** A box's floor as numbers (row by row, packed), before what is drawn over it: the country's, and each yard's on its own. */
  pixels(px: Uint32Array, b: Box, cleared: Cleared): Generator<void, void, undefined>;
  /** Whether a pixel of the page is the running yard's own ground (its wandered tile is on one of the land's plots). */
  yards(x: number, y: number): boolean;
  /** The lands laid over the country now (`stills/`): the boxes they meet paint again. */
  lay(laid: readonly Laid[]): void;
  /** Another of your yards' lands runs, its corner where `origin.ts` now says: the ground is the same, keyed the same. */
  run(land: Land): void;
  /** The country came (its region open): the ground round the yards, plain till now, is the country's, and every box of it is painted again. The same region again changes nothing. */
  countryCame(region: Region): void;
}

/** How far a pixel's edge wanders across (`seed` 21) or down (22), as the yard's floor has it (`floorOf`). */
const wander = (x: number, y: number, seed: number): number => (vnoise(x / 6, y / 6, seed) - 0.5) * 7;

/** A land laid over the country, with what painting it needs: whether a pixel is its own, and its floor for its corner. */
interface Over {
  readonly land: Land;
  /** Whether a tile of the land is on one of its plots. */
  ours(tx: number, ty: number): boolean;
  /** Whether a pixel of the land (its corner at 0, 0; the corner in the country at `o`) is its own ground. */
  mine(x: number, y: number, o: Pt): boolean;
  /** The land's floor with its corner at `o` in the country, made again only when that moves. */
  floor(o: Pt): ReturnType<typeof floorOf>;
}

function overOf(land: Land): Over {
  const ours = (tx: number, ty: number): boolean =>
    tx >= 0 && ty >= 0 && tx < land.w && ty < land.h && (land.plot[ty * land.w + tx] ?? NONE) !== NONE;
  const floors = { at: { x: Number.NaN, y: Number.NaN }, floor: floorOf(land) };
  return {
    land,
    ours,
    mine: (x, y, o) => {
      const [cx, cy] = [x + o.x, y + o.y];
      return ours(Math.floor((x + wander(cx, cy, 21)) / TILE), Math.floor((y + wander(cx, cy, 22)) / TILE));
    },
    floor: (o) => {
      if (floors.at.x !== o.x || floors.at.y !== o.y) Object.assign(floors, { at: o, floor: floorOf(land, o, false) });
      return floors.floor;
    },
  };
}

/** Whether any pixel of a box (the land's own pixels) may be the land's: it meets the land's box, with a tile to spare for the wander. */
const meets = (land: Land, b: Box): boolean =>
  b.x < land.w * TILE + TILE && b.y < land.h * TILE + TILE && b.x + b.w > -TILE && b.y + b.h > -TILE;

/** A land's own pixels of a box (`b`, the land's own pixels) laid into `px` (the box's, row by row, packed), a row a step; the rest left as they were. */
function* overPixels(over: Over, o: Pt, px: Uint32Array, b: Box, cleared: Cleared): Generator<void, void, undefined> {
  const { land } = over;
  const at = over.floor(o);
  for (let row = 0; row < b.h; row++, yield) {
    const y = b.y + row;
    for (let k = 0; k < b.w; k++) {
      const x = b.x + k;
      if (!over.mine(x, y, o)) continue;
      const plot = land.plot[Math.floor(y / TILE) * land.w + Math.floor(x / TILE)] ?? NONE;
      px[row * b.w + k] = pack(at(x + o.x, y + o.y, !cleared(plot)));
    }
  }
}

/** A box of the page as a box of a land whose corner lies at `at` in the country. */
const onLand = (b: Box, at: Pt): Box => {
  const o = origin();
  return { x: b.x + o.x - at.x, y: b.y + o.y - at.y, w: b.w, h: b.h };
};

/** A box's corner in the country's pixels, the page's places where `origin.ts` says. */
const inCountry = (b: Box): Pt => ({ x: b.x + origin().x, y: b.y + origin().y });

/**
 * The ground of a yard on `first`, its corner where `origin.ts` says in the country of `region`; and of
 * whichever of your yards runs after it (`run`). The origin is read as each box is painted: a box is
 * asked in the page's space as it is. With no region yet (the yard drawn before the country is open),
 * the country round the yards is plain (`plainCountry`) until it comes (`countryCame`).
 */
export function sitedGround(region: Region | null, first: Land): SitedGround {
  /** The country under the yards: plain till its region comes, then its own; and how many times it came (for `revision`). */
  const beyond = { region, country: region === null ? plainCountry() : countryGround(region), came: 0 };
  /** Each land's painting, kept by the land: the same whether it runs or is laid. */
  const overs = new WeakMap<Land, Over>();
  const overFor = (l: Land): Over => {
    const had = overs.get(l);
    if (had) return had;
    const made = overOf(l);
    overs.set(l, made);
    return made;
  };
  /** The land that runs, and its painting. */
  const own = { land: first, over: overFor(first) };
  /** The neighbours' lands laid, each with its painting, and how many times they have changed. */
  const laid: { now: { readonly laid: Laid; readonly over: Over }[]; key: string; rev: number } = {
    now: [],
    key: "",
    rev: 0,
  };
  /** The laid lands a box of the page meets, each with the box as its own pixels. */
  const under = (b: Box): { readonly laid: Laid; readonly over: Over; readonly box: Box }[] =>
    laid.now.flatMap((l) => {
      const box = onLand(b, l.laid.at);
      return meets(l.laid.land, box) ? [{ ...l, box }] : [];
    });

  return {
    get land() {
      return own.land;
    },
    bounds: null,
    get revision() {
      return beyond.country.revision + laid.rev + beyond.came;
    },
    changed: (box) => beyond.country.changed(box),
    countryCame(r) {
      // The same country again changes nothing: its ground keeps what changed in it since it came.
      if (beyond.region === r) return;
      Object.assign(beyond, { region: r, country: countryGround(r), came: beyond.came + 1 });
    },
    lay(now) {
      const key = now.map((l) => `${l.land.id ?? ""}@${l.at.x},${l.at.y}:${l.tag}:${l.whose ?? ""}`).join("|");
      if (key === laid.key) return;
      laid.now = now.map((l) => ({ laid: l, over: overFor(l.land) }));
      laid.key = key;
      laid.rev++;
    },
    run(l) {
      Object.assign(own, { land: l, over: overFor(l) });
      laid.rev++;
    },
    key(b, cleared) {
      // Each land's part in one order whichever runs: a land of yours keys the same running or laid.
      const parts = under(b).map(
        (l) => `${l.laid.tag}@${l.laid.at.x},${l.laid.at.y}:${keyOf(l.laid.land, l.box, l.laid.cleared)}`,
      );
      if (meets(own.land, b)) {
        const o = origin();
        parts.push(`${yoursTag(own.land)}@${o.x},${o.y}:${keyOf(own.land, b, cleared)}`);
      }
      return [beyond.country.key(b, cleared), ...parts.toSorted()].join("|");
    },
    *pixels(px, b, cleared) {
      const o = origin();
      if (beyond.region === null) px.fill(pack(beyond.country.rough(0, 0, cleared)));
      else yield* painted(beyond.region, b.x + o.x, b.y + o.y, b.w, b.h, px);
      for (const l of under(b)) yield* overPixels(l.over, l.laid.at, px, l.box, l.laid.cleared);
      if (meets(own.land, b)) yield* overPixels(own.over, o, px, b, cleared);
    },
    *painting(g, b, cleared) {
      const img = g.createImageData(b.w, b.h);
      yield* this.pixels(new Uint32Array(img.data.buffer), b, cleared);
      g.putImageData(img, 0, 0);
      for (const l of under(b)) yield* landOver(g, l.laid.land, l.box, l.laid.cleared);
      if (meets(own.land, b)) yield* landOver(g, own.land, b, cleared);
    },
    plain: (b) => (beyond.region === null || meets(own.land, b) || under(b).length > 0 ? null : inCountry(b)),
    yards: (x, y) => own.over.mine(x, y, origin()),
    rough(tx, ty, cleared) {
      const { land } = own;
      if (!own.over.ours(tx, ty)) return beyond.country.rough(tx, ty, cleared);
      const i = ty * land.w + tx;
      return land.water[i] === 1 ? ROUGH.water : cleared(land.plot[i] ?? NONE) ? ROUGH.cleared : ROUGH.wild;
    },
    colour(x, y) {
      const o = origin();
      if (own.over.mine(x, y, o)) return own.over.floor(o)(x + o.x, y + o.y, false);
      for (const l of laid.now) {
        const [lx, ly] = [x + o.x - l.laid.at.x, y + o.y - l.laid.at.y];
        if (l.over.mine(lx, ly, l.laid.at)) return l.over.floor(l.laid.at)(x + o.x, y + o.y, false);
      }
      return beyond.country.rough(Math.floor(x / TILE), Math.floor(y / TILE), () => false);
    },
  };
}
