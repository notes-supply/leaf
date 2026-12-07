/**
 * Neighbours' yards, held still (`docs/COUNTRY.md` 8 and 11). Round a yard on its site, every other
 * claimed site within `STILL_REACH` tiles of the view holds a yard that the page draws as Leaf last
 * kept it: fetched, never run, and asked again each minute, when Leaf answers only what changed.
 *
 * Which sites: the claims you hear (the country room's marks, `figure/claims.ts`), each on its box
 * in the plan, nearest the view first (`wantedSites`). Your own site and the site of the yard that
 * runs are drawn by the page's own yard, and are never asked for.
 *
 * Asking: one call at a time, of at most `STILLS_AT_ONCE` sites (`GET /v1/game/country/stills`), each
 * with the tag of the still the page holds, so a still that has not moved on comes back as "the same"
 * and nothing more. A site with no yard (its home moved, or none yet) is held as none, and asked
 * again in a minute like any other. A still whose yard the page cannot read is none too.
 *
 * Bound: at most `STILLS_HELD` sites are held, the least recently wanted let go first, with the land
 * records only they read (`net.drop`). A still is a decoded yard and its land: about 0.3 MB for a
 * guild-sized yard, a few MB for the largest site, so twelve held are at most some tens of MB, and a
 * phone among eight neighbours holds what it draws.
 */
import type { Yard } from "@sequoia-leaf/factory";
import type { Answer } from "@sequoia-leaf/kit/net.ts";

/** How far round the view a claimed site's yard is held still, in tiles of the country. */
export const STILL_REACH = 96;
/** The most sites held at once, stills or none: the least recently wanted are let go past it. */
export const STILLS_HELD = 12;
/** How long a still is held before it is asked again, in milliseconds. */
export const STILL_EVERY = 60_000;
/** The most sites one call asks for (Leaf's `STILLS_AT_ONCE`). */
export const STILLS_AT_ONCE = 16;

/** A site's box in the plan, in tiles of the country: its id, its corner and its size. */
export interface SiteBox {
  readonly n: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A neighbour's yard, held still: its site and box, its tag (Leaf's word for this still), the yard as read, and the land records it took. */
export interface Still {
  readonly site: SiteBox;
  readonly tag: string;
  readonly yard: Yard;
  readonly lands: readonly string[];
}

/** What the store asks of the page: Leaf's answers, a still's state read with its land records, and those records given back. */
export interface StillsNet {
  ask(path: string): Promise<Answer>;
  /**
   * The yard a still's state is (the form a visit is given: `{ yard, clock }`), read with the land
   * records it names, fetched and taken for it; null where it does not read, and then nothing is kept.
   */
  read(state: unknown): Promise<{ readonly yard: Yard; readonly lands: readonly string[] } | null>;
  /** A still is let go, however: the land records it took are given back, and what its frame made. */
  drop(still: Pick<Still, "lands" | "yard">): void;
  /** Whether a new still of a site leaves the yard held for it as it is (one that runs, the same in its owner's hand: `run.ts`). */
  keeps(held: Yard, next: Yard): boolean;
}

/** A site the store holds: its still (or none), whether Leaf said it holds no yard (`none`), when it was last asked for, when it was last wanted. */
interface Held {
  site: SiteBox;
  still: Still | null;
  none: boolean;
  tag: string;
  askedAt: number;
  usedAt: number;
}

/** One site of Leaf's answer: a still, the same as the tag held, or none. */
type Told =
  | { readonly site: number; readonly state: unknown; readonly tag: string }
  | { readonly site: number; readonly same: true }
  | { readonly site: number; readonly none: true };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Leaf's answer to a call of several sites, each as told; null for anything else. */
export function toldOf(body: unknown): Told[] | null {
  if (!isRecord(body) || !Array.isArray(body.stills)) return null;
  const out: Told[] = [];
  for (const s of body.stills) {
    if (!isRecord(s) || typeof s.site !== "number") return null;
    if (s.none === true) out.push({ site: s.site, none: true });
    else if (s.same === true) out.push({ site: s.site, same: true });
    else if (typeof s.tag === "string" && "state" in s) out.push({ site: s.site, state: s.state, tag: s.tag });
    else return null;
  }
  return out;
}

export class Stills {
  readonly #net: StillsNet;
  readonly #held = new Map<number, Held>();
  /** Whether a call is on its way: one at a time. */
  #asking = false;

  constructor(net: StillsNet) {
    this.#net = net;
  }

  /**
   * A frame at `now` (the page's clock, in milliseconds): the sites (nearest first, the nearest
   * `STILLS_HELD` of them) are wanted. Those
   * not held, or held a minute, are asked for, sixteen at a time; past the bound, the least recently
   * wanted are let go.
   */
  want(all: readonly SiteBox[], now: number): void {
    // Never more than are held: the nearest.
    const sites = all.slice(0, STILLS_HELD);
    for (const site of sites) {
      const had = this.#held.get(site.n);
      if (had === undefined)
        this.#held.set(site.n, { site, still: null, none: false, tag: "", askedAt: -Infinity, usedAt: now });
      else had.usedAt = now;
    }
    this.#bound();
    if (this.#asking) return;
    const due = sites
      .flatMap((s) => this.#held.get(s.n) ?? [])
      .filter((h) => now - h.askedAt >= STILL_EVERY)
      .slice(0, STILLS_AT_ONCE);
    if (due.length > 0) void this.#ask(due, now);
  }

  /**
   * Puts a still the page fetched itself in a site's place (the yard you walked into, fetched fresh as
   * the watch began, `watched.ts`), the one held before let go; gives back whether it is held (a site
   * not wanted is not: the still is let go).
   */
  put(site: number, still: Omit<Still, "site">, now: number): boolean {
    const h = this.#held.get(site);
    if (h === undefined) {
      this.#net.drop(still);
      return false;
    }
    const was = h.still;
    Object.assign(h, { still: { site: h.site, ...still }, none: false, tag: still.tag, askedAt: now });
    if (was && was !== h.still) this.#net.drop(was);
    return true;
  }

  /**
   * A site's still's yard replaced by the same yard brought on to now (`now.ts`), its tag and land
   * records kept; false where the site holds another still by now (replaced or let go since), and
   * nothing changes.
   */
  swap(site: number, from: Yard, to: Yard): boolean {
    const h = this.#held.get(site);
    if (h?.still?.yard !== from) return false;
    h.still = { ...h.still, yard: to };
    return true;
  }

  /** The stills held whose box meets `box` (tiles of the country). */
  in(box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }): Still[] {
    const out: Still[] = [];
    for (const { still } of this.#held.values()) {
      const s = still?.site;
      if (s && s.x < box.x + box.w && s.y < box.y + box.h && s.x + s.w > box.x && s.y + s.h > box.y && still)
        out.push(still);
    }
    return out;
  }

  /**
   * Whether Leaf's last word on a site is that it holds no yard (or one the page cannot read): a site
   * not asked yet, or whose still has come, holds one, coming or drawn (`awaited.ts`).
   */
  noYard(site: number): boolean {
    return this.#held.get(site)?.none === true;
  }

  /** Every still held. */
  all(): Still[] {
    return [...this.#held.values()].flatMap((h) => h.still ?? []);
  }

  /**
   * What is shown is what is claimed now: every site held whose claim has gone (`claimed`, the sites
   * claimed for a home that the page hears) is let go at once, its land with it.
   */
  keep(claimed: ReadonlySet<number>): void {
    for (const [n, h] of this.#held) {
      if (claimed.has(n)) continue;
      this.#held.delete(n);
      if (h.still) this.#net.drop(h.still);
    }
  }

  /** How many sites are held, stills or none. */
  get size(): number {
    return this.#held.size;
  }

  /** Lets every still go: the page leaves the country, or the store is put away. */
  clear(): void {
    for (const h of this.#held.values()) if (h.still) this.#net.drop(h.still);
    this.#held.clear();
  }

  /** Lets the least recently wanted go, past the bound. */
  #bound(): void {
    if (this.#held.size <= STILLS_HELD) return;
    const oldest = [...this.#held.values()].toSorted((a, b) => a.usedAt - b.usedAt);
    for (const h of oldest.slice(0, this.#held.size - STILLS_HELD)) {
      this.#held.delete(h.site.n);
      if (h.still) this.#net.drop(h.still);
    }
  }

  /** Asks Leaf for these sites, each with the tag held, and takes what it says. */
  async #ask(due: readonly Held[], now: number): Promise<void> {
    this.#asking = true;
    for (const h of due) h.askedAt = now;
    try {
      const sites = due.map((h) => h.site.n).join(",");
      const tags = due.map((h) => h.tag).join(",");
      const answer = await this.#net.ask(`/v1/game/country/stills?sites=${sites}&held=${tags}`);
      const told = answer.status === 200 ? toldOf(answer.body) : null;
      // No answer: each is asked again in a minute, as it was.
      await Promise.all((told ?? []).map((t) => this.#take(t)));
    } finally {
      this.#asking = false;
    }
  }

  /** Takes one site's answer, if the site is still held. */
  async #take(t: Told): Promise<void> {
    const h = this.#held.get(t.site);
    if (h === undefined || "same" in t) return;
    const was = h.still;
    if ("none" in t) Object.assign(h, { still: null, none: true, tag: "" });
    else {
      const read = await this.#net.read(t.state);
      // Let go while it was read: nothing is kept.
      if (this.#held.get(t.site) !== h) {
        if (read) this.#net.drop(read);
        return;
      }
      // A yard that runs, the same in its owner's hand, runs on; Leaf's tag is held, so that it says the same next time.
      if (read && was && this.#net.keeps(was.yard, read.yard)) {
        h.tag = t.tag;
        this.#net.drop(read);
        return;
      }
      Object.assign(
        h,
        read
          ? { still: { site: h.site, tag: t.tag, ...read }, none: false, tag: t.tag }
          : { still: null, none: true, tag: "" },
      );
    }
    if (was && was !== h.still) this.#net.drop(was);
  }
}

/** The sites claimed for a home, which hold a yard: an outpost's holds its house (`docs/COUNTRY.md` 10), and has no still. */
export const homesOf = (claims: readonly { readonly site: number; readonly kind: string }[]): Set<number> =>
  new Set(claims.flatMap((k) => (k.kind === "home" ? [k.site] : [])));

/**
 * The claimed sites whose box lies within `STILL_REACH` tiles of `view` (tiles of the country),
 * nearest first, but those in `skip` (your own, the running yard's): the sites to hold still.
 * `sitesIn` is the plan's (`region.layout.sitesIn`), `claimed` the sites the claims you hear name.
 */
export function wantedSites(
  sitesIn: (x0: number, y0: number, x1: number, y1: number) => readonly SiteBox[],
  claimed: ReadonlySet<number>,
  view: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  skip: ReadonlySet<number>,
): SiteBox[] {
  const r = STILL_REACH;
  const [mx, my] = [view.x + view.w / 2, view.y + view.h / 2];
  const away = (s: SiteBox): number => Math.hypot(s.x + s.w / 2 - mx, s.y + s.h / 2 - my);
  return sitesIn(view.x - r, view.y - r, view.x + view.w + r, view.y + view.h + r)
    .filter((s) => claimed.has(s.n) && !skip.has(s.n))
    .map((s) => ({ n: s.n, x: s.x, y: s.y, w: s.w, h: s.h }))
    .toSorted((a, b) => away(a) - away(b));
}
