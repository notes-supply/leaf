/**
 * The cart routes the page knows of (`docs/COUNTRY.md` 10): today, those the claims' marks it hears
 * say (`apps/api`'s `country/marks.ts`), each mark at the site the route leaves from saying where it
 * goes, its length, its carts and the moment of Leaf's clock they began, and whose it is. A mark
 * changed is a new mark, so each is read once (`READ`).
 *
 * The page hears a mark only near its site (the room's cells of hearing), so a route is known only
 * near the site it leaves from: the routes are this module's to give, and where they come from may
 * change without the carts' drawing knowing.
 */
import type { Mark } from "@sequoia-leaf/kit/country.ts";

/**
 * A cart route as the page knows it: whose (their name, none while Leaf knows none), between which two
 * sites, how long in road tiles and how many carts, and when its carts began (Leaf's clock,
 * milliseconds); and its three legs' lengths in whole tiles (out, the roads, in) and the towns at its
 * ends, none while Leaf is still working them out (a minute at most), when its carts are not drawn.
 */
export interface KnownRoute {
  readonly owner: string | null;
  readonly from: number;
  readonly to: number;
  readonly length: number;
  readonly carts: number;
  readonly since: number;
  readonly legs: readonly [number, number, number] | null;
  readonly towns: readonly [number, number] | null;
}

const READ = new WeakMap<Mark, readonly KnownRoute[]>();

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A route's legs as a mark says them: three whole lengths adding up to its length; none for anything else. */
function legsOf(v: unknown, length: number): readonly [number, number, number] | null {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const [o, m, i]: unknown[] = v;
  if (!isNumber(o) || !isNumber(m) || !isNumber(i) || o < 0 || m < 0 || i < 0 || o + m + i !== length) return null;
  return [o, m, i];
}

/** The towns at a route's ends as a mark says them; none for anything else. */
function townsOf(v: unknown): readonly [number, number] | null {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const [a, b]: unknown[] = v;
  return isNumber(a) && isNumber(b) ? [a, b] : null;
}

/** A route as a mark says it, leaving `from`: null for one that does not read. */
function routeOf(v: unknown, from: number, owner: string | null): KnownRoute | null {
  if (typeof v !== "object" || v === null) return null;
  const r: Record<string, unknown> = { ...v };
  const { to, length, carts, since } = r;
  if (!isNumber(to) || !isNumber(length) || !isNumber(carts) || !isNumber(since) || length <= 0 || carts < 1)
    return null;
  return {
    owner,
    from,
    to,
    length,
    carts: Math.floor(carts),
    since,
    legs: legsOf(r.legs, length),
    towns: townsOf(r.towns),
  };
}

/** The routes a mark says leave its site: none for a mark of anything else, or of a site with none. */
export function routesOf(mark: Mark): readonly KnownRoute[] {
  const had = READ.get(mark);
  if (had !== undefined) return had;
  const b = mark.body;
  const body: Record<string, unknown> = typeof b === "object" && b !== null ? { ...b } : {};
  const { site, name, routes } = body;
  const read =
    mark.key.startsWith("site:") && isNumber(site) && Array.isArray(routes)
      ? routes.flatMap((r: unknown) => routeOf(r, site, typeof name === "string" ? name : null) ?? [])
      : [];
  READ.set(mark, read);
  return read;
}

/** The marks last read, in order, and the routes they said. */
const last: { marks: readonly Mark[]; routes: readonly KnownRoute[] } = { marks: [], routes: [] };

/** The routes the marks heard say (the room's, by key): the same list as last frame's while every mark is the one it was. */
export function heardRoutes(marks: ReadonlyMap<string, Mark>): readonly KnownRoute[] {
  let k = 0;
  for (const m of marks.values()) {
    if (last.marks[k] !== m) return readAll(marks);
    k++;
  }
  return k === last.marks.length ? last.routes : readAll(marks);
}

/** Reads the marks' routes afresh, and keeps them as the last read. */
function readAll(marks: ReadonlyMap<string, Mark>): readonly KnownRoute[] {
  last.marks = [...marks.values()];
  last.routes = last.marks.flatMap((m) => routesOf(m));
  return last.routes;
}
