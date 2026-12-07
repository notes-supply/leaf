import { mix } from "@sequoia-leaf/core";
/**
 * A few sites for a player who does not want to study a map, drawn for them (`drawnOf`, their id the
 * seed) so that members arriving together are rarely offered the same ones, and one member is offered
 * the same ones each time: three of the twelve free sites nearest the square (and, where Leaf offers
 * them, the larger sites nearest it); one of the few best by water, one of the few most wooded, and
 * one of the few roomiest; no site twice. And "near a friend": the free sites next door to one taken
 * by somebody whose name the player types. Each heading is true of every site it can stand over,
 * whatever is free: "Among the nearest to the square" says nothing of how near (they may be 900 tiles
 * out), and "Among the roomiest" is said only of one of the few free sites with the most room of all,
 * and only where no heading came first for it.
 */
import { drawnOf, FEW, NEAREST, NEAREST_FROM } from "@sequoia-leaf/country";

import type { Mark, SiteFacts } from "./sites.ts";

/** Why a site is suggested, as the list says it. */
export type Why =
  "Among the nearest to the square" | "A larger site" | "By the water" | "Wooded" | "Among the roomiest";

export interface Suggestion {
  readonly why: Why;
  readonly site: SiteFacts;
}

/** Least water texels by a site (within 48 tiles of it), and share of wood in it, for it to be "by the water" or "wooded". */
const WATER_LEAST = 4;
const WOOD_LEAST = 0.3;

/** The best few of some sites by a score, the highest first; none that scores `least` or under. */
const bestFew = (sites: readonly SiteFacts[], score: (f: SiteFacts) => number, least: number): SiteFacts[] =>
  sites
    .filter((f) => score(f) > least)
    .toSorted((a, b) => score(b) - score(a))
    .slice(0, FEW);

/**
 * The suggestions among a town's sites (in their order: the nearest the square first) for the marks
 * this player has, drawn with their seed (`seedOf` their id): each heading's own draw.
 */
export function suggest(facts: readonly SiteFacts[], marks: ReadonlyMap<number, Mark>, seed: number): Suggestion[] {
  const free = facts.filter((f) => marks.get(f.site)?.is === "free");
  const nearest = free.filter((f) => !f.larger).slice(0, NEAREST_FROM);
  const out: Suggestion[] = [
    ...drawnOf(nearest, NEAREST, mix(seed, 0)).map((site) => ({
      why: "Among the nearest to the square" as const,
      site,
    })),
    // The larger sites Leaf offers a yard few home sites hold, the nearest the square: few are offered them.
    ...free
      .filter((f) => f.larger)
      .slice(0, NEAREST)
      .map((site) => ({ why: "A larger site" as const, site })),
  ];
  const left = (): SiteFacts[] => free.filter((f) => !out.some((s) => s.site.site === f.site));
  const [water] = drawnOf(
    bestFew(left(), (f) => f.water, WATER_LEAST - 1),
    1,
    mix(seed, 1),
  );
  if (water) out.push({ why: "By the water", site: water });
  const [wood] = drawnOf(
    bestFew(left(), (f) => f.wood, WOOD_LEAST),
    1,
    mix(seed, 2),
  );
  if (wood) out.push({ why: "Wooded", site: wood });
  // One of the few roomiest of every free site: said only where no heading came first for it.
  const [room] = drawnOf(
    bestFew(free, (f) => f.area, 0),
    1,
    mix(seed, 3),
  );
  if (room && left().includes(room)) out.push({ why: "Among the roomiest", site: room });
  return out;
}

/**
 * The suggestion pressed in place of the site whose card was open (`picked`) when somebody else took
 * it: of the list as it is now, the one of that site's heading the list before did not hold (the one
 * that came in for it), else that heading's first, else the first; none where there is none.
 */
export function nextAfter(before: readonly Suggestion[], now: readonly Suggestion[], picked: number): number | null {
  const heading = before.find((g) => g.site.site === picked)?.why;
  const held = new Set(before.map((g) => g.site.site));
  const next =
    now.find((g) => g.why === heading && !held.has(g.site.site)) ?? now.find((g) => g.why === heading) ?? now[0];
  return next?.site.site ?? null;
}

/** A name as it is compared: in small letters, without spaces round it. */
const plain = (name: string): string => name.trim().toLowerCase();

/**
 * The free sites next door to a friend's: the claims whose owner's name is the one typed (whole, in
 * any case; else the only one that begins with it), and the free sites beside theirs, the nearest
 * the square first. Null where no owner has that name.
 */
export function nearFriend(
  facts: readonly SiteFacts[],
  marks: ReadonlyMap<number, Mark>,
  typed: string,
): { readonly friend: string; readonly theirs: SiteFacts; readonly free: readonly SiteFacts[] } | null {
  const want = plain(typed);
  if (want === "") return null;
  const owned = facts.flatMap((f) => {
    const m = marks.get(f.site);
    return m?.is === "taken" && m.name !== null ? [{ f, name: m.name }] : [];
  });
  const begun = owned.filter((o) => plain(o.name).startsWith(want));
  const theirs =
    owned.find((o) => plain(o.name) === want) ?? (new Set(begun.map((o) => o.name)).size === 1 ? begun[0] : undefined);
  if (theirs === undefined) return null;
  const byId = new Map(facts.map((f) => [f.site, f]));
  const free = theirs.f.next
    .flatMap((id) => byId.get(id) ?? [])
    .filter((f) => marks.get(f.site)?.is === "free")
    .toSorted((a, b) => a.number - b.number);
  return { friend: theirs.name, theirs: theirs.f, free };
}
