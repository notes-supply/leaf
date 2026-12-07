/**
 * A few sites for a player who does not want to study a map: the free sites nearest the square (and,
 * where Leaf offers them, the larger sites nearest it), one by water, one wooded and the one with the
 * most room, no site twice; and "near a friend": the free sites next door to one taken by somebody
 * whose name the player types. Each heading is true of every site it can stand over, whatever is
 * free: "Nearest the square" says nothing of how near (they may be 900 tiles out), and "Most room"
 * is the free site with the most room of all, said only where no heading came first.
 */
import type { Mark, SiteFacts } from "./sites.ts";

/** Why a site is suggested, as the list says it. */
export type Why = "Nearest the square" | "A larger site" | "By the water" | "Wooded" | "Most room";

export interface Suggestion {
  readonly why: Why;
  readonly site: SiteFacts;
}

/** How many of the free sites nearest the square are suggested. */
export const NEAREST = 3;
/** Least water texels by a site (within 48 tiles of it), and share of wood in it, for it to be "by the water" or "wooded". */
const WATER_LEAST = 4;
const WOOD_LEAST = 0.3;

/** The best of some sites by a score, the highest first; none where none scores over `least`. */
function best(sites: readonly SiteFacts[], score: (f: SiteFacts) => number, least: number): SiteFacts | null {
  let found: SiteFacts | null = null;
  for (const f of sites) if (score(f) > least && (found === null || score(f) > score(found))) found = f;
  return found;
}

/** The suggestions among a town's sites (in their order: the nearest the square first) for the marks this player has. */
export function suggest(facts: readonly SiteFacts[], marks: ReadonlyMap<number, Mark>): Suggestion[] {
  const free = facts.filter((f) => marks.get(f.site)?.is === "free");
  const out: Suggestion[] = [
    ...free
      .filter((f) => !f.larger)
      .slice(0, NEAREST)
      .map((site) => ({ why: "Nearest the square" as const, site })),
    // The larger sites Leaf offers a yard few home sites hold: the nearest the square.
    ...free
      .filter((f) => f.larger)
      .slice(0, NEAREST)
      .map((site) => ({ why: "A larger site" as const, site })),
  ];
  const left = (): SiteFacts[] => free.filter((f) => !out.some((s) => s.site.site === f.site));
  const water = best(left(), (f) => f.water, WATER_LEAST - 1);
  if (water) out.push({ why: "By the water", site: water });
  const wood = best(left(), (f) => f.wood, WOOD_LEAST);
  if (wood) out.push({ why: "Wooded", site: wood });
  // The most room of every free site: of those left, it would be the most of what is left, which no heading says.
  const room = best(free, (f) => f.area, 0);
  if (room && left().includes(room)) out.push({ why: "Most room", site: room });
  return out;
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
