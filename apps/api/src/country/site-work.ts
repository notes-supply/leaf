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
import {
  endOf,
  holds,
  homeRule,
  legsOf,
  OPEN_TOWNS,
  outpostRule,
  outpostShare,
  outpostTown,
  roadsBetween,
  routeLength,
  secondSites,
  secondStretches,
  siteLand,
  type SiteRule,
  SOUND_SECONDS,
  stretchPart,
  townOfSite,
  townPart,
} from "@sequoia-leaf/country";
import { LAND, landText } from "@sequoia-leaf/factory";
import { type Parcel, readParcelId, readStretch, readTown, type Region } from "@sequoia-leaf/land";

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
/** Why a site may not be taken as asked: no such site, or a town that takes none of that kind. */
export type Refused = { readonly refused: "no_such_site" | "town_not_open" };
export type Made = { readonly box: SiteBox; readonly text: string } | Refused | { readonly holdsNot: string };
/** Whether a site may be taken as a home or as an outpost (`SiteWork.takeable`): its box, or why not. */
export type Takeable = { readonly box: SiteBox } | Refused;

/** Where the region comes from: opened (it may read parts), and a kept part's bytes, or null. */
export interface RegionSource {
  readonly open: () => Region;
  readonly part: (name: string) => Uint8Array | null;
}

/** The stretches the capital's second-kind sites may lie in, by their parts' names. */
function capitalStretches(region: Region): string[] {
  const c = region.layout.towns[0];
  return c === undefined ? [] : secondStretches(c).map(([i, j]) => stretchPart(i, j));
}

/** A cart route as the sites' thread works it out (`SiteWork.routeLength`): its length, its legs' lengths and the towns at its ends; nulls where not known. */
export interface Routed {
  readonly length: number | null;
  readonly legs: readonly [number, number, number] | null;
  readonly towns: readonly [number, number] | null;
}
const NO_ROUTE: Routed = { length: null, legs: null, towns: null };

/**
 * A drive's tiles as a cart route between two sites goes (`legsOf`): through the towns' lanes at
 * either end, from each site's gate to its town's square (`lanes`), and along the roads between the
 * squares (`roads`); together the route's length (`routeLength`), each gone at its own pace.
 */
export interface Way {
  readonly lanes: number;
  readonly roads: number;
}
/** A route's three legs (out, the roads, in) as a drive's lanes and roads; none where none joins them. */
const wayOf = (legs: readonly [number, number, number] | null): Way | null =>
  legs === null ? null : { lanes: legs[0] + legs[2], roads: legs[1] };
/** Every drive's ends (`SiteWork.ends`): each site's, and the roads between the towns they meet. */
export interface Ends {
  readonly ends: readonly { readonly site: number; readonly town: number; readonly length: number }[];
  readonly roads: readonly { readonly from: number; readonly to: number; readonly length: number | null }[];
  /** The towns open for outposts left out, their parts not kept yet: their drives are worked out as asked. */
  readonly leftOut: readonly number[];
}

/** The drive to a site from a home (`SiteWork.drives`): its lanes' and roads' tiles; null where none joins them. */
export interface Drive {
  readonly site: number;
  readonly way: Way | null;
}

export class SiteWork {
  readonly #source: RegionSource;
  readonly #sound: (site: number) => boolean;
  #region: Region | null = null;
  #seconds: readonly Parcel[] | null = null;

  /** `sound`: whether a second-kind site's land passes every check a home's is held to, so it may be offered (`SOUND_SECONDS`). */
  constructor(source: RegionSource, sound: (site: number) => boolean = (n) => SOUND_SECONDS.has(n)) {
    this.#source = source;
    this.#sound = sound;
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
    this.#seconds = secondSites(layout, layout.towns[0] ?? { x: 0, y: 0 });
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

  /** The capital's second-kind sites offered (only those whose land is sound) that hold a yard that has reached these plots. */
  seconds(reached: readonly string[]): SiteBox[] {
    const region = this.#opened;
    return this.#capitalSeconds().flatMap((p) => (this.#sound(p.n) && holds(region, p, reached) ? [boxOf(p)] : []));
  }

  /**
   * A site's land, for a yard that has reached these plots, as a record: a home site of an open town
   * or one of the capital's second-kind sites. One that does not hold the yard says which plot of
   * it the site cannot take: the first whose leaving out would let it.
   */
  land(site: number, reached: readonly string[]): Made {
    const asked = this.#asHome(site);
    if ("refused" in asked) return asked;
    const p = asked.parcel;
    const region = this.#opened;
    if (!holds(region, p, reached)) return { holdsNot: notHeld(region, p, reached) };
    return { box: boxOf(p), text: landText(siteLand(region, p, homeRule(reached))) };
  }

  /**
   * Every drive's ends, once (`Ends`): each site a member may drive from or to (the capital's home and
   * second-kind sites, and every town's sites as outposts, each town's part laid; a town whose part is
   * not kept yet left out), and the roads
   * between each town those of the capital meet and each town open for outposts. From them any drive
   * between towns is said at once (`driveOf`), as `drives` would work it out.
   */
  ends(): Ends {
    const { layout } = this.#opened;
    // A town whose part is not kept yet is left out: its drives are worked out as asked (`drives`).
    const laid = (t: number): Parcel[] | null => {
      try {
        return this.#homes(t);
      } catch (e) {
        if (e instanceof Missing) return null;
        throw e;
      }
    };
    const all = this.outpostTowns();
    const towns = all.filter((t) => laid(t) !== null);
    const from = [...OPEN_TOWNS.flatMap((t) => this.#homes(t)), ...this.#capitalSeconds()];
    const to = towns.flatMap((t) => laid(t) ?? []);
    const ends = [...from, ...to].flatMap((p) => {
      const end = endOf(layout, p.n);
      return end === null ? [] : [{ site: p.n, ...end }];
    });
    const endBySite = new Map(ends.map((e) => [e.site, e]));
    const starts = new Set(from.flatMap((p) => endBySite.get(p.n)?.town ?? []));
    const roads = [...starts].flatMap((a) =>
      towns.filter((b) => b !== a).map((b) => ({ from: a, to: b, length: roadsBetween(layout, a, b) })),
    );
    return { ends, roads, leftOut: all.filter((t) => !towns.includes(t)) };
  }

  /** The towns open for outposts, the nearest the capital's square first (as the country is made ahead, `warm.ts`). */
  outpostTowns(): number[] {
    const { towns } = this.#opened.layout;
    const capital = towns[0] ?? { x: 0, y: 0 };
    const far = (t: { readonly x: number; readonly y: number }): number => Math.hypot(t.x - capital.x, t.y - capital.y);
    return towns
      .filter((t) => outpostTown(t.id))
      .toSorted((a, b) => far(a) - far(b))
      .map((t) => t.id);
  }

  /** The home sites of a town open for outposts (every town but the capital), as claims keep them; none for another. */
  outposts(town: number): SiteBox[] {
    return outpostTown(town) ? this.#homes(town).map(boxOf) : [];
  }

  /** A home site's land as an outpost, as a record, under its town's kind's rule (`outpostRule`). */
  outpostLand(site: number): Made {
    const asked = this.#asOutpost(site);
    if ("refused" in asked) return asked;
    const { parcel: p, rule } = asked;
    return { box: boxOf(p), text: landText(siteLand(this.#opened, p, rule)) };
  }

  /**
   * Whether a site may be taken as a home or as an outpost: its box, or why not (no such site, or a
   * town that takes none of that kind). The one place a take's site is refused, whichever way its land
   * then comes (made here, or a natural land read, `naturalTaking`): `land` and `outpostLand` ask it too.
   */
  takeable(site: number, as: "home" | "outpost"): Takeable {
    const asked = as === "home" ? this.#asHome(site) : this.#asOutpost(site);
    return "refused" in asked ? asked : { box: boxOf(asked.parcel) };
  }

  /** A site taken as a home: a home site of a town open for homes, or one of the capital's second-kind sites. */
  #asHome(site: number): { readonly parcel: Parcel } | Refused {
    const p = this.#site(site);
    if (p === null) return { refused: "no_such_site" };
    const open = p.kind === "home" ? OPEN_TOWNS.includes(p.town) : this.#capitalSeconds().includes(p);
    return open ? { parcel: p } : { refused: "town_not_open" };
  }

  /** A site taken as an outpost: a home site of a town open for outposts (every town but the capital), with its town's rule. */
  #asOutpost(site: number): { readonly parcel: Parcel; readonly rule: SiteRule } | Refused {
    const { kind, x, y } = readParcelId(site);
    const { layout } = this.#opened;
    const town = kind === "home" ? layout.townAt(x, y) : undefined;
    if (town === undefined) return { refused: "no_such_site" };
    // Its two things its town's share of a home's, by how far the town lies from the capital (`outpostShare`).
    const rule = outpostTown(town.id) ? outpostRule(town.kind, outpostShare(layout, town.id)) : null;
    if (rule === null) return { refused: "town_not_open" };
    const p = this.#homes(town.id).find((q) => q.n === site);
    return p === undefined ? { refused: "no_such_site" } : { parcel: p, rule };
  }

  /**
   * A cart route between two sites a home or an outpost stands on, by lane and road: its length
   * (`routeLength`), its three legs' lengths and the towns at its ends (`legsOf`); each site's part
   * laid where it is not yet (`#site`), and the part of the town whose lanes it meets (`townOfSite`);
   * nulls where it is not known.
   */
  routeLength(from: number, to: number): Routed {
    const region = this.#opened;
    for (const site of [from, to]) {
      if (this.#site(site) === null) return NO_ROUTE;
      const town = townOfSite(region.layout, site);
      if (town >= 0) this.#homes(town);
    }
    const legged = legsOf(region.layout, from, to);
    return { length: routeLength(region.layout, from, to), legs: legged?.legs ?? null, towns: legged?.towns ?? null };
  }

  /**
   * The drive from a site a home stands on (`from`) to each home site of a town open for outposts, as
   * a cart route between them goes (`routeLength`, `legsOf`): in the town's order, each its lanes'
   * tiles and its roads' (`Way`), null where no lane or road joins them; none for a town not open for
   * outposts.
   */
  drives(from: number, town: number): Drive[] {
    if (!outpostTown(town)) return [];
    return this.#homes(town).map((p) => ({ site: p.n, way: wayOf(this.routeLength(from, p.n).legs) }));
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
