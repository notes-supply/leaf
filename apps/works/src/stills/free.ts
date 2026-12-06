/**
 * A free site's land on the near view (`docs/COUNTRY.md` 11): a site's land is the land there, whether
 * anybody holds it or not. A home or outpost site nobody holds is laid with its natural land, the land
 * its rule makes with no yard, as a taken one is laid with its kept record (`held.ts`): its ground over
 * the country's, its redwoods and undergrowth, walked and solid as its own land says. The country's
 * plan under a site is never what shows.
 *
 * Leaf says where each site's land is (`GET /v1/game/country/towns/<town>/lands`): its record's id, or
 * null until Leaf has made it; a page never makes one. The page asks a town's list at most once a
 * `LIST_EVERY`, and reads a record as every record is read (`GET /land/<id>`, `lands.ts`), taken while
 * the site is held and given back as it is let go. A free site holds its land alone, never a yard:
 * it is drawn and walked as its land says (`bare.ts`), its redwoods, undergrowth and water, with the
 * plot a new yard would own there (`ownedFirst`, the homestead stamp at its smallest) a small
 * clearing: no depot, gate, fence or lamps, so a passer-by sees that a home could stand there.
 *
 * Bound as the stills are: at most `FREE_HELD` held, the nearest wanted first and the least recently
 * wanted let go first, a site taken let go at once (it is a still from then), and every record taken
 * for one given back however it goes, an answer that comes after its site was let go included.
 */
import type { Land } from "@sequoia-leaf/factory";
import type { Answer } from "@sequoia-leaf/kit/net.ts";
import type { Parcel, Region } from "@sequoia-leaf/land";

import type { SiteBox } from "./held.ts";

/** The most free sites held at once: more than stand in the view at the furthest near step. */
export const FREE_HELD = 12;
/** How often a town's list is asked for at most, and a site Leaf had no land for asked again: Leaf's `max-age`. */
export const LIST_EVERY = 60_000;

/** Where Leaf lists a town's sites' lands. */
export const townLandsPath = (town: number): string => `/v1/game/country/towns/${town}/lands`;

/** One site of a town's list: its land record's id, null until Leaf has made it, and whether it is taken. */
interface Listed {
  readonly land: string | null;
  readonly taken: boolean;
}

/** A town's list as Leaf answers it, by site; null for anything else. */
export function listOf(body: unknown): Map<number, Listed> | null {
  const sites = typeof body === "object" && body !== null && "sites" in body ? body.sites : null;
  if (!Array.isArray(sites)) return null;
  const list = new Map<number, Listed>();
  for (const s of sites as unknown[]) {
    if (typeof s !== "object" || s === null || !("site" in s) || typeof s.site !== "number") continue;
    const land = "land" in s && typeof s.land === "string" ? s.land : null;
    list.set(s.site, { land, taken: "taken" in s && s.taken === true });
  }
  return list;
}

/** What a free site's land came to: its land and the records taken for it, or Leaf still working its town's sites out, to be asked again in so many milliseconds. */
export type FreeLand = { readonly land: Land; readonly ids: readonly string[] } | { readonly comingIn: number };

/** Where a free site's land comes from. */
export interface FreeSource {
  /** A free site's natural land and the records taken for it, or when to ask again while Leaf works it out; null where Leaf has none yet, the site is taken, or it did not come (nothing kept then). */
  landOf(site: Parcel): Promise<FreeLand | null>;
  /** Records taken for a free site, given back as it is let go. */
  give(ids: readonly string[]): void;
}

/** What the page asks of Leaf for free sites: its answers, a record taken and read (null where it did not come: taken all the same), and records given back. */
export interface FreeNet {
  ask(path: string): Promise<Answer>;
  take(id: string): Promise<Land | null>;
  give(ids: readonly string[]): void;
}

/** In how many seconds Leaf says to ask again while it works a town's sites out (`202`, its `seconds`). */
const comingIn = (body: unknown): number => {
  const seconds = typeof body === "object" && body !== null && "seconds" in body ? body.seconds : null;
  return typeof seconds === "number" && seconds > 0 ? seconds : 2;
};

/**
 * Free sites' lands from Leaf: each town's list asked at most once a `LIST_EVERY` (by `clock`,
 * milliseconds), or as soon as Leaf says while it works the town's sites out; each record taken
 * while held.
 */
export function fromLeaf(net: FreeNet, clock: () => number): FreeSource {
  /** Each town's list as last asked, and when it may be asked again; `coming` while Leaf works it out. */
  const towns = new Map<number, { next: number; coming: boolean; list: Promise<Map<number, Listed> | null> }>();
  const listed = (town: number) => {
    const had = towns.get(town);
    if (had && clock() < had.next) return had;
    const asked = {
      next: clock() + LIST_EVERY,
      coming: false,
      list: Promise.resolve<Map<number, Listed> | null>(null),
    };
    asked.list = net.ask(townLandsPath(town)).then((a) => {
      if (a.status === 202) Object.assign(asked, { next: clock() + comingIn(a.body) * 1000, coming: true });
      return a.status === 200 ? listOf(a.body) : null;
    });
    towns.set(town, asked);
    return asked;
  };
  return {
    landOf: async (p) => {
      const town = listed(p.town);
      const site = (await town.list)?.get(p.n);
      // "Coming, ask again in so many seconds" is its own answer: the site is asked for again then.
      if (town.coming) return { comingIn: Math.max(0, town.next - clock()) };
      if (site === undefined || site.taken || site.land === null) return null;
      const land = await net.take(site.land);
      if (land === null) net.give([site.land]);
      return land === null ? null : { land, ids: [site.land] };
    },
    give: (ids) => net.give(ids),
  };
}

/** A free site held: its box, its land, the records it took, when last wanted. */
export interface Free {
  readonly site: SiteBox;
  readonly land: Land;
  readonly ids: readonly string[];
  usedAt: number;
}

export class FreeLands {
  readonly #source: FreeSource;
  readonly #held = new Map<number, Free>();
  /** Sites whose land is on its way, each by its asking: an answer whose asking has gone is given back. */
  readonly #asking = new Map<number, object>();
  /** Sites Leaf had no land for, each by when it may be asked again: `LIST_EVERY` on, or when Leaf said while it works them out. */
  readonly #none = new Map<number, number>();

  constructor(source: FreeSource) {
    this.#source = source;
  }

  /** A frame at `now`: the nearest `FREE_HELD` free sites in reach (`sites`, nearest first) are wanted, each one's land asked for once; past the bound the least recently wanted let go. */
  want(sites: readonly Parcel[], now: number): void {
    for (const [n, again] of this.#none) if (now >= again) this.#none.delete(n);
    for (const p of sites.slice(0, FREE_HELD)) {
      const had = this.#held.get(p.n);
      if (had) had.usedAt = now;
      else if (!this.#asking.has(p.n) && !this.#none.has(p.n)) void this.#ask(p, now);
    }
    this.#bound();
  }

  /** Every site held or on its way that somebody now holds (`taken`, the sites the claims you hear name) is let go at once: it is a still from then. */
  keep(taken: ReadonlySet<number>): void {
    for (const f of this.#held.values()) if (taken.has(f.site.n)) this.#let(f);
    for (const n of this.#asking.keys()) if (taken.has(n)) this.#asking.delete(n);
  }

  /** Every free site held. */
  all(): Free[] {
    return [...this.#held.values()];
  }

  /** Lets every free site go, and every answer still on its way. */
  clear(): void {
    for (const f of this.#held.values()) this.#let(f);
    this.#asking.clear();
  }

  /** Lets the least recently wanted go, past the bound: as a frame wants, and as each answer comes. */
  #bound(): void {
    if (this.#held.size <= FREE_HELD) return;
    for (const f of [...this.#held.values()]
      .toSorted((a, b) => a.usedAt - b.usedAt)
      .slice(0, this.#held.size - FREE_HELD))
      this.#let(f);
  }

  #let(f: Free): void {
    this.#held.delete(f.site.n);
    this.#source.give(f.ids);
  }

  async #ask(p: Parcel, now: number): Promise<void> {
    const asking = {};
    this.#asking.set(p.n, asking);
    const got = await this.#source.landOf(p);
    if (this.#asking.get(p.n) !== asking) {
      if (got !== null && "ids" in got) this.#source.give(got.ids);
      return;
    }
    this.#asking.delete(p.n);
    if (got === null || "comingIn" in got) {
      this.#none.set(p.n, now + (got?.comingIn ?? LIST_EVERY));
      return;
    }
    this.#held.set(p.n, {
      site: { n: p.n, x: p.x, y: p.y, w: p.w, h: p.h },
      land: got.land,
      ids: got.ids,
      usedAt: now,
    });
    this.#bound();
  }
}

/** The free home sites round a view (tiles of the country; an outpost stands on a home site of another town), nearest first: those no claim names. */
export function freeSites(
  region: Region,
  claimed: ReadonlySet<number>,
  view: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  reach: number,
): Parcel[] {
  const [mx, my] = [view.x + view.w / 2, view.y + view.h / 2];
  const away = (s: Parcel): number => Math.hypot(s.x + s.w / 2 - mx, s.y + s.h / 2 - my);
  return region.layout
    .sitesIn(view.x - reach, view.y - reach, view.x + view.w + reach, view.y + view.h + reach)
    .filter((s) => s.kind === "home" && !claimed.has(s.n))
    .toSorted((a, b) => away(a) - away(b));
}
