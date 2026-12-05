/**
 * The plan of a region: its towns, the roads between them, and round each town its lanes and home
 * parcels, and in the country beyond, its second-base and frontier parcels. It is the world's: the
 * world works it out from the seed, a whole part at a time (`workBase`, `workTown` in `homes.ts`,
 * `workStretch`), on a thread of its own, and the world's own plan and a page's are given the
 * parts (`addTown`, `addStretch`; `plan-bytes.ts`). Every part is a pure function of the seed and
 * the version numbers, so it is the same however and wherever it is worked out, and whichever
 * other parts have been.
 *
 * The parts: the base (the towns and roads), laid on the land when the plan is made; a town's part
 * (its lanes and its home parcels, `homes.ts`), its lanes laid on the land when it is added; and a stretch's
 * (the second-base and frontier parcels whose cut points lie in a square of the country `STRETCH`
 * tiles a side). A parcel is found by where it lies (`siteAt`, `sitesIn`), by a grid of squares.
 *
 * What a plan holds of a part is the part as it was read or worked out, once: each parcel, its
 * outline as runs (`outline.ts`), and its town's lanes. Nothing of it is a byte a tile.
 */
import { Ways } from "./findway.ts";
import { Held } from "./held.ts";
import { workTown } from "./homes.ts";
import type { Laid, Land } from "./land.ts";
import type { Lane } from "./lanes.ts";
import { laneLaid, roadLaid, squareLaid } from "./laying.ts";
import { apart, hash } from "./noise.ts";
import { Outline } from "./outline.ts";
import { type Cut, type Needs, type Parcel, readParcelId } from "./parcels.ts";
import { REGION } from "./relief.ts";
import { joinTowns, type Pt, type Road } from "./roads.ts";
import type { LandData } from "./starter.ts";
import { type Prop, SMALL_TOWN, TOWN } from "./town.ts";
import { placeTowns, type Town, TOWNS_MOST } from "./towns.ts";
import { cutWide, wideCells } from "./wide.ts";

/**
 * The region's plan, as a number: its towns, roads, lanes and parcels. A page and a world say it in
 * their hello (`Game.mark`), so that two builds that would claim differently tell each other apart,
 * and a world keeps the number it was made under. It goes up whenever the plan changes:
 * `test/land.test.ts` pins a hash of the test region's plan beside each number. The land under it
 * has its own (`LAND_VERSION`).
 */
export const LAYOUT_VERSION = 7;

/** Tiles: the second-base and frontier parcels whose cut points lie in it are one part. */
export const STRETCH = 4096;
/** Tiles. */
const SQUARE = 256;
/** A town's lanes laid on the land in one step of adding its part (`addingTown`). */
const LANES_LAID = 24;

/** By the name the world and the page knew plots' places by. */
export type Site = Parcel;

/** The metropolis first. */
export interface PlanBase {
  readonly towns: readonly Town[];
  readonly roads: readonly Road[];
}

/** A town's part of the plan: its lanes and its home parcels with their outlines. */
export interface TownPart {
  readonly town: number;
  readonly lanes: readonly Lane[];
  readonly cuts: readonly Cut[];
}

/** A stretch's part of the plan: the second-base and frontier parcels whose cut points lie in it. */
export interface StretchPart {
  readonly i: number;
  readonly j: number;
  readonly cuts: readonly Cut[];
}

/**
 * The base of a region's plan, worked out from its land before the land is told of any town: the
 * towns placed and joined by roads. A town no road reaches is left out, and where any is and there
 * is room for more, more are placed (nowhere near the ones left out) and all are joined again.
 */
export function workBase(land: Land): PlanBase {
  const ways = new Ways(land);
  const placed = placeTowns(land);
  const first = joinTowns(land, placed, ways);
  const lost = placed.filter((p) => !first.towns.some((t) => t.x === p.x && t.y === p.y));
  if (lost.length === 0 || first.towns.length > TOWNS_MOST) return first;
  const more = placeTowns(land, { keep: first.towns, avoid: lost });
  return more.length === first.towns.length ? first : joinTowns(land, more, ways);
}

/** What a home parcel needs, from what the content says every home parcel holds at least, by the grounds' numbers: open ground is any buildable ground but wood. */
export function needsOf(data: LandData, buildable: Uint8Array): Needs {
  const open = new Uint8Array(256);
  for (let g = 0; g < 256; g++) open[g] = buildable[g] === 1 && g !== data.parts.wood ? 1 : 0;
  return { open, wood: data.parts.wood, resources: data.least };
}

/**
 * A stretch's part of a region's plan, worked out whole from its land: the second-base parcels and
 * then the frontier parcels whose cut points lie in it, each cut from its cell (`cutWide`).
 *
 * The land is read through `held` (`held.ts`), each chunk once for all the stretch's cells. Whoever
 * works many stretches out gives them all one, and the land between them is read once: it must be
 * of the land as it is laid now (nothing laid since it was made), and the part is the same with
 * one that has read much as with one that has read nothing.
 */
export function workStretch(
  land: Land,
  towns: readonly Town[],
  i: number,
  j: number,
  held: Held = new Held(land),
): StretchPart {
  const [x0, y0] = [i * STRETCH, j * STRETCH];
  const cuts: Cut[] = [];
  for (const kind of ["second", "frontier"] as const)
    for (const cell of wideCells(kind, towns, land.seed, x0, y0, x0 + STRETCH, y0 + STRETCH)) {
      const cut = cutWide(land, cell, kind, towns, held);
      if (cut !== null) cuts.push(cut);
    }
  return { i, j, cuts };
}

const stretchKey = (i: number, j: number): number => j * 64 + i;

/** By its way. */
const far = (p: Parcel): number => p.way.reduce((sum, s) => sum + s.length, 0);

/** In tiles of the region. */
const propAt = (p: Prop, t: Town): Prop => ({
  is: p.is,
  x: t.x + p.x,
  y: t.y + p.y,
  ...(p.look === undefined ? {} : { look: p.look }),
});

/** E.g. `town-3` or `stretch-2-5`. */
export const partKey = (part: { readonly town: number } | { readonly i: number; readonly j: number }): string =>
  "town" in part ? `town-${part.town}` : `stretch-${part.i}-${part.j}`;
const squareKey = (x: number, y: number): number => Math.floor(y / SQUARE) * 1024 + Math.floor(x / SQUARE);

/** Its base, laid on its land, and the parts of it known so far. */
export class Plan {
  readonly towns: readonly Town[];
  readonly roads: readonly Road[];
  /** Tiles. */
  readonly town: Pt;
  /** Tiles of the region: the metropolis's, then each smaller town's stand-in. */
  readonly props: readonly Prop[];
  readonly #land: Land;
  readonly #needs: Needs | null;
  readonly #towns = new Map<number, TownPart>();
  /** `addingTown`. */
  readonly #adding = new Set<number>();
  readonly #stretches = new Map<number, StretchPart>();
  readonly #squares = new Map<number, Cut[]>();
  readonly #ids = new Map<number, Cut>();

  /**
   * A plan on its base: the land told where the towns stand and given the roads and the towns'
   * squares. With `needs` it works a part out, whole and at once, where one it does not know is
   * asked of it (the tests' and the tools', and nobody's that must not wait: a part takes seconds);
   * with none it knows only the parts it is given (the world's own, and a page's).
   */
  constructor(land: Land, base: PlanBase, needs: Needs | null) {
    this.#land = land;
    this.#needs = needs;
    this.towns = base.towns;
    this.roads = base.roads;
    const metro = base.towns[0];
    this.town = { x: metro?.x ?? REGION / 2, y: metro?.y ?? REGION / 2 };
    this.props = base.towns.flatMap((t) => (t.id === 0 ? TOWN.props : SMALL_TOWN.props).map((p) => propAt(p, t)));
    land.setTowns(base.towns, base.roads);
    const laid: Laid[] = [
      ...base.roads.flatMap((road) => roadLaid(land, road)),
      ...base.towns.map((t) => squareLaid(land, t)),
    ];
    land.lay(laid);
  }

  /** Its own ground and its home parcels' reach. */
  townAt(x: number, y: number): Town | undefined {
    return this.towns.find((t) => apart(x - t.x, y - t.y) < t.home);
  }

  /** A town's part, if known; where the plan works its parts out, worked out now, whole, where it is not yet. */
  townPart(id: number): TownPart | undefined {
    const [had, town] = [this.#towns.get(id), this.towns[id]];
    if (had !== undefined || this.#needs === null || town === undefined) return had;
    this.addTown(workTown(this.#land, town, this.roads, this.#needs));
    return this.#towns.get(id);
  }

  /** A stretch's part, if known; where the plan works its parts out, worked out now, whole, where it is not yet. */
  stretchPart(i: number, j: number): StretchPart | undefined {
    const had = this.#stretches.get(stretchKey(i, j));
    if (had !== undefined || this.#needs === null) return had;
    this.addStretch(workStretch(this.#land, this.towns, i, j));
    return this.#stretches.get(stretchKey(i, j));
  }

  /** Never worked out now. */
  townPartKnown(id: number): TownPart | undefined {
    return this.#towns.get(id);
  }

  /** Never worked out now. */
  stretchPartKnown(i: number, j: number): StretchPart | undefined {
    return this.#stretches.get(stretchKey(i, j));
  }

  /** Its lanes laid on the land, and its parcels found by place. */
  addTown(part: TownPart): void {
    const steps = this.addingTown(part);
    while (steps.next().done !== true);
  }

  /**
   * Adds a town's part a step at a time, so that whoever adds it can stop between steps when its
   * time is up: its lanes laid on the land `LANES_LAID` a step, then its parcels found by place.
   * Laid in steps, the land is as if laid at once (`Land.lay` keeps the order). A part already
   * added, or being added, is not added again.
   */
  *addingTown(part: TownPart): Generator<void, void, void> {
    if (this.#towns.has(part.town) || this.#adding.has(part.town)) return;
    this.#adding.add(part.town);
    try {
      for (let k = 0; k < part.lanes.length; k += LANES_LAID) {
        this.#land.lay(part.lanes.slice(k, k + LANES_LAID).flatMap((lane) => laneLaid(this.#land, lane)));
        yield;
      }
    } finally {
      // Also where whoever adds it lets it go half added: it may then be added again.
      this.#adding.delete(part.town);
    }
    this.#towns.set(part.town, part);
    for (const cut of part.cuts) this.#index(cut);
  }

  /** Its parcels found by place. */
  addStretch(part: StretchPart): void {
    if (this.#stretches.has(stretchKey(part.i, part.j))) return;
    this.#stretches.set(stretchKey(part.i, part.j), part);
    for (const cut of part.cuts) this.#index(cut);
  }

  #index(cut: Cut): void {
    const p = cut.parcel;
    this.#ids.set(p.n, cut);
    for (let y = Math.floor(p.y / SQUARE); y <= Math.floor((p.y + p.h - 1) / SQUARE); y++)
      for (let x = Math.floor(p.x / SQUARE); x <= Math.floor((p.x + p.w - 1) / SQUARE); x++) {
        const k = y * 1024 + x;
        const list = this.#squares.get(k);
        if (list === undefined) this.#squares.set(k, [cut]);
        else list.push(cut);
      }
  }

  /** Known so far. */
  get townParts(): readonly TownPart[] {
    return [...this.#towns.values()];
  }

  /** A town's home parcels (its part worked out now where the plan works its parts out and it is not yet known), the nearest its square first by their gates' way to it, at most `count`. */
  homes(town: number, count = Number.POSITIVE_INFINITY): Parcel[] {
    const part = this.townPart(town);
    return (part?.cuts ?? [])
      .map((c) => c.parcel)
      .toSorted((a, b) => far(a) - far(b) || a.n - b.n)
      .slice(0, count);
  }

  /** The parcel of an id, if its part is known (worked out now where the plan works its parts out and it is not). */
  site(n: number): Parcel | undefined {
    const had = this.#ids.get(n)?.parcel;
    if (had !== undefined || this.#needs === null) return had;
    const { kind, x, y } = readParcelId(n);
    if (kind === "home") {
      const town = this.townAt(x, y);
      if (town !== undefined) this.townPart(town.id);
    } else this.stretchPart(Math.floor(x / STRETCH), Math.floor(y / STRETCH));
    return this.#ids.get(n)?.parcel;
  }

  /** Never worked out now. */
  siteKnown(n: number): Parcel | undefined {
    return this.#ids.get(n)?.parcel;
  }

  /**
   * A parcel's outline, as the plan holds it: the runs of its own tiles along the rows of its box
   * (`Outline`: `has` says whether a tile is its own, `walk` gives its runs). One of no tiles for a
   * parcel the plan does not know.
   */
  outline(parcel: Parcel): Outline {
    return this.#ids.get(parcel.n)?.outline ?? new Outline(parcel.w, parcel.h);
  }

  /** From `x0`, `y0` up to but not `x1`, `y1`. */
  sitesIn(x0: number, y0: number, x1: number, y1: number): Parcel[] {
    const found = new Set<Parcel>();
    for (let y = Math.floor(y0 / SQUARE); y <= Math.floor((y1 - 1) / SQUARE); y++)
      for (let x = Math.floor(x0 / SQUARE); x <= Math.floor((x1 - 1) / SQUARE); x++)
        for (const { parcel: p } of this.#squares.get(y * 1024 + x) ?? [])
          if (p.x < x1 && p.y < y1 && p.x + p.w > x0 && p.y + p.h > y0) found.add(p);
    return [...found];
  }

  /** By its outline; none for a tile of no parcel. */
  siteAt(x: number, y: number): Parcel | undefined {
    for (const { parcel: p, outline } of this.#squares.get(squareKey(x, y)) ?? [])
      if (outline.has(x - p.x, y - p.y)) return p;
    return undefined;
  }

  /** Inside its outline or not: its own first, where boxes overlap. */
  boxAt(x: number, y: number): Parcel | undefined {
    const inBox = (this.#squares.get(squareKey(x, y)) ?? []).find(
      ({ parcel: p }) => x >= p.x && y >= p.y && x < p.x + p.w && y < p.y + p.h,
    );
    return this.siteAt(x, y) ?? inBox?.parcel;
  }

  /** On the metropolis's square, each a little apart. */
  arrival(who: number): Pt {
    const [w, h] = TOWN.square;
    return {
      x: this.town.x + (hash(who, 1, this.#land.seed) - 0.5) * w,
      y: this.town.y + 1 + (hash(who, 2, this.#land.seed) - 0.5) * h,
    };
  }
}
