/**
 * The work of the sites' thread (`site-thread.ts`): the home sites of an open town, which of them
 * hold a yard (`holds`), the capital's second-kind sites that do, and a site's land as a record
 * (`siteLand` under the home rule, `landText`), on the country's region (`docs/COUNTRY.md` 6 and 8).
 *
 * The region is opened from the parts Leaf keeps (`plan.ts`), never worked out here: a part not kept
 * yet is said (`Missing`), and Leaf asks again once the plan's thread has kept it. Opened once, it
 * holds the land with its base laid, the open towns' parts and, once a second-kind site is asked
 * of, the stretches round the capital; the land's chunks are read as the sites asked of need them.
 */
import { holds, homeRule, OPEN_TOWNS, siteLand, STRETCHES, stretchPart, townPart } from "@sequoia-leaf/country";
import { LAND, landText } from "@sequoia-leaf/factory";
import {
  type Parcel,
  readParcelId,
  readStretch,
  readTown,
  type Region,
  SECOND_REACH,
  STRETCH,
} from "@sequoia-leaf/land";

/** A site as a claim keeps it: its id, its kind as a home, its town, its box and its gate, in tiles. */
export interface SiteBox {
  readonly site: number;
  readonly kind: "home" | "second";
  readonly town: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly gate: readonly [number, number];
}

/** A part of the plan the work needs that Leaf has not kept yet. */
export class Missing extends Error {
  readonly part: string;
  constructor(part: string) {
    super(`The plan's part ${part} is not kept yet.`);
    this.part = part;
  }
}

/** What a question of the work came to, or the part of the plan it found missing (`Missing`). */
export function orMissing<A>(work: () => A): A | { readonly missing: string } {
  try {
    return work();
  } catch (error) {
    if (error instanceof Missing) return { missing: error.part };
    throw error;
  }
}

/** A site's land as a record, with the site's box; or why it is none. */
export type Made =
  | { readonly box: SiteBox; readonly text: string }
  | { readonly refused: "no_such_site" | "town_not_open" }
  | { readonly holdsNot: string };

/** Where the region comes from: opened (it may read parts), and a kept part's bytes, or null. */
export interface RegionSource {
  readonly open: () => Region;
  readonly part: (name: string) => Uint8Array | null;
}

/** How far a place lies from a stretch along one side, in tiles: 0 within it. */
const apart = (lo: number, at: number): number => Math.max(lo - at, 0, at - (lo + STRETCH));

/** The stretches the capital's second-kind sites may lie in: those within `SECOND_REACH` of its square. */
function capitalStretches(region: Region): string[] {
  const c = region.layout.towns[0];
  if (c === undefined) return [];
  const parts: string[] = [];
  for (let j = 0; j < STRETCHES; j++)
    for (let i = 0; i < STRETCHES; i++)
      if (Math.hypot(apart(i * STRETCH, c.x), apart(j * STRETCH, c.y)) <= SECOND_REACH) parts.push(stretchPart(i, j));
  return parts;
}

export class SiteWork {
  readonly #source: RegionSource;
  #region: Region | null = null;
  #seconds: readonly Parcel[] | null = null;

  constructor(source: RegionSource) {
    this.#source = source;
  }

  get #opened(): Region {
    this.#region ??= this.#source.open();
    return this.#region;
  }

  /** A kept part's bytes; throws `Missing` for one not kept. */
  #bytes(name: string): Uint8Array {
    const bytes = this.#source.part(name);
    if (bytes === null) throw new Missing(name);
    return bytes;
  }

  /** An open town's home sites, its part laid where it is not yet. */
  #homes(town: number): Parcel[] {
    const { layout } = this.#opened;
    if (layout.townPartKnown(town) === undefined) layout.addTown(readTown(this.#bytes(townPart(town))));
    return layout.homes(town);
  }

  /** The capital's second-kind sites, the stretches round it laid where they are not yet. */
  #capitalSeconds(): readonly Parcel[] {
    if (this.#seconds !== null) return this.#seconds;
    const region = this.#opened;
    const { layout } = region;
    for (const name of capitalStretches(region)) {
      const [i = 0, j = 0] = name.split("-").slice(1).map(Number);
      if (layout.stretchPartKnown(i, j) === undefined) layout.addStretch(readStretch(this.#bytes(name)));
    }
    const c = layout.towns[0] ?? { x: 0, y: 0 };
    const r = SECOND_REACH;
    this.#seconds = layout
      .sitesIn(c.x - r, c.y - r, c.x + r, c.y + r)
      .filter((p) => p.kind === "second" && Math.hypot(p.cut.x - c.x, p.cut.y - c.y) <= r)
      .toSorted((a, b) => a.n - b.n);
    return this.#seconds;
  }

  /** The home sites of an open town, as claims keep them; none for a town not open. */
  homes(town: number): SiteBox[] {
    return OPEN_TOWNS.includes(town) ? this.#homes(town).map(boxOf) : [];
  }

  /** The ids of the home sites of an open town that hold a yard that has reached these plots. */
  holding(town: number, reached: readonly string[]): number[] {
    if (!OPEN_TOWNS.includes(town)) return [];
    const region = this.#opened;
    return this.#homes(town).flatMap((p) => (holds(region, p, reached) ? [p.n] : []));
  }

  /** The capital's second-kind sites that hold a yard that has reached these plots. */
  seconds(reached: readonly string[]): SiteBox[] {
    const region = this.#opened;
    return this.#capitalSeconds().flatMap((p) => (holds(region, p, reached) ? [boxOf(p)] : []));
  }

  /**
   * A site's land, for a yard that has reached these plots, as a record: a home site of an open town
   * or one of the capital's second-kind sites. One that does not hold the yard says which plot of
   * it the site cannot take: the first whose leaving out would let it.
   */
  land(site: number, reached: readonly string[]): Made {
    const p = this.#site(site);
    if (p === null) return { refused: "no_such_site" };
    const open = p.kind === "home" ? OPEN_TOWNS.includes(p.town) : this.#capitalSeconds().includes(p);
    if (!open) return { refused: "town_not_open" };
    const region = this.#opened;
    if (!holds(region, p, reached)) return { holdsNot: notHeld(region, p, reached) };
    return { box: boxOf(p), text: landText(siteLand(region, p, homeRule(reached))) };
  }

  /** A site by its id, the part it is in laid where it is not yet; null for none of the plan's homes or seconds. */
  #site(n: number): Parcel | null {
    const { kind, x, y } = readParcelId(n);
    if (kind === "frontier") return null;
    if (kind === "second") return this.#capitalSeconds().find((p) => p.n === n) ?? null;
    const town = this.#opened.layout.townAt(x, y);
    if (town === undefined || !OPEN_TOWNS.includes(town.id)) return this.#opened.layout.siteKnown(n) ?? null;
    return this.#homes(town.id).find((p) => p.n === n) ?? null;
  }
}

/** A site's box as a claim keeps it. */
function boxOf(p: Parcel): SiteBox {
  const gate = p.gate ?? { x: p.x + Math.floor(p.w / 2), y: p.y + Math.floor(p.h / 2) };
  const kind = p.kind === "home" ? "home" : "second";
  return {
    site: p.n,
    kind,
    town: kind === "home" ? p.town : 0,
    x: p.x,
    y: p.y,
    w: p.w,
    h: p.h,
    gate: [gate.x, gate.y],
  };
}

/** A guild plot's ring, by its id. */
const ringOf = (id: string): number => LAND.plots.find((p) => p.id === id)?.ring ?? 0;

/** The plot of a yard's reach a site cannot take: the furthest out whose leaving out lets it hold the rest. */
function notHeld(region: Region, site: Parcel, reached: readonly string[]): string {
  const out = reached.toSorted((a, b) => ringOf(b) - ringOf(a));
  return (
    out.find((id) =>
      holds(
        region,
        site,
        reached.filter((r) => r !== id),
      ),
    ) ??
    out[0] ??
    "yard"
  );
}
