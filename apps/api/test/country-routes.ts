/**
 * The play server's routes for the Works' page in the country: the site a member's yard was last
 * placed on (`stage-site.ts`). A town's sites' lands are Leaf's own route (`country/natural.ts`).
 * And cart routes staged in the country's room (`stageCountry`), for the carts on the page.
 */
import { TILE_UNITS } from "@sequoia-leaf/core";
import { legsOf, routeLength } from "@sequoia-leaf/country";
import { Effect } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { markKey } from "../src/country/marks.ts";
import { CountryRoom } from "../src/live/country.ts";
import { capitalIn, lastPlaced } from "./stage-site.ts";

/** The country's routes: `asking` says who a request is from. */
export const countryRoutes = (asking: (request: HttpServerRequest.HttpServerRequest) => { readonly id: string }) =>
  HttpRouter.add(
    "GET",
    "/test/play/works/site",
    Effect.gen(function* () {
      const site = lastPlaced.get(asking(yield* HttpServerRequest.HttpServerRequest).id);
      return site === undefined ? HttpServerResponse.empty({ status: 404 }) : HttpServerResponse.jsonUnsafe(site);
    }),
  );

/** The sites whose marks were staged, for `clear`. */
const STAGED = new Set<number>();

/** A route staged: its two sites, its carts, and how long before now its carts began (milliseconds). */
interface Staged {
  readonly from: number;
  readonly to: number;
  readonly carts: number;
  readonly ago: number;
}

const num = (v: unknown, or: number): number => (typeof v === "number" && Number.isFinite(v) ? v : or);
const field = (v: unknown, k: string): unknown => (typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined);

/**
 * Cart routes staged in the country's room, until a page can join two docks itself (the E2 brief's
 * part B), as Leaf marks a route (`country/marks.ts`): each at its first site's gate, in a mark of that
 * site saying its owner and its routes, each route's length the plan's (`routeLength`), its legs and
 * towns (`legsOf`), and the moment its carts began on Leaf's clock. Marks of sites nobody holds, so Leaf's own refresh leaves
 * them. Owned by `owners` in turn.
 *
 * - `{ "busy": { "routes": n, "carts": c, "near": { x, y }, "sites": s } }`: n routes between the
 *   capital's home sites, of the 4(n + s) nearest its square: from the s sites nearest `near` in turn
 *   (tiles; the square where not given; 4 sites where not given), so a page standing there hears
 *   their marks, to the k-th furthest from it, so their ways cross the town; each of c carts begun a
 *   moment of its own ago.
 * - `{ "route": { "from": site, "to": site, "carts": c, "ago": ms } }`: one route.
 * - `{ "clear": true }`: the marks staged so far are taken out of the room.
 *
 * Says the routes marked: their sites, lengths and carts.
 */
export const stageCountry = (
  ops: readonly unknown[],
  dir: string,
  now: number,
  owners: readonly { readonly id: string; readonly name: string }[],
) =>
  Effect.gen(function* () {
    const room = yield* CountryRoom;
    const region = capitalIn(dir);
    const plan = region.layout;
    const staged: Staged[] = [];
    for (const op of ops) {
      if (field(op, "clear") === true) {
        for (const site of STAGED) room.unmark(markKey(site));
        STAGED.clear();
      }
      const busy = field(op, "busy");
      if (busy !== undefined) {
        const [n, carts] = [num(field(busy, "routes"), 40), num(field(busy, "carts"), 5)];
        const square = plan.towns[0] ?? { x: 0, y: 0 };
        const near = field(busy, "near");
        const at = { x: num(field(near, "x"), square.x), y: num(field(near, "y"), square.y) };
        const far = (p: { readonly gate: { x: number; y: number } | null; readonly cut: { x: number; y: number } }) =>
          Math.hypot((p.gate ?? p.cut).x - at.x, (p.gate ?? p.cut).y - at.y);
        const sites = Math.max(1, num(field(busy, "sites"), 4));
        const homes = plan.homes(0, 4 * (n + sites)).toSorted((a, b) => far(a) - far(b));
        for (let k = 0; k < n && homes.length - 1 - k > sites; k++) {
          const [a, b] = [homes[k % sites], homes[homes.length - 1 - k]];
          if (a !== undefined && b !== undefined)
            staged.push({ from: a.n, to: b.n, carts, ago: (k * 7_919) % 600_000 });
        }
      }
      const one = field(op, "route");
      if (one !== undefined)
        staged.push({
          from: num(field(one, "from"), -1),
          to: num(field(one, "to"), -1),
          carts: num(field(one, "carts"), 5),
          ago: num(field(one, "ago"), 0),
        });
    }
    const bySite = new Map<number, Record<string, unknown>[]>();
    for (const r of staged) {
      const [length, legs] = [routeLength(plan, r.from, r.to), legsOf(plan, r.from, r.to)];
      if (length === null || legs === null) continue;
      const route = { to: r.to, length, carts: r.carts, since: now - r.ago, legs: legs.legs, towns: legs.towns };
      bySite.set(r.from, [...(bySite.get(r.from) ?? []), route]);
    }
    const marked = [...bySite.entries()].flatMap(([site, routes], k) => {
      const gate = plan.site(site)?.gate;
      const owner = owners[k % Math.max(1, owners.length)];
      if (gate === undefined || gate === null || owner === undefined) return [];
      const [x, y] = [gate.x * TILE_UNITS + TILE_UNITS / 2, gate.y * TILE_UNITS + TILE_UNITS / 2];
      STAGED.add(site);
      room.mark(markKey(site), x, y, {
        site,
        kind: "home",
        owner: owner.id,
        name: owner.name,
        land: `staged-${site}`,
        routes,
      });
      return routes.map((r) => ({ from: site, gate, ...r, owner: owner.name }));
    });
    return { routes: marked };
  });
