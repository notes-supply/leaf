/**
 * The play server's routes for the Works' page in the country: the site a member's yard was last
 * placed on (`stage-site.ts`). A town's sites' lands are Leaf's own route (`country/natural.ts`).
 * And cart routes staged in the country's room (`stageCountry`), for the carts on the page.
 */
import { monitorEventLoopDelay } from "node:perf_hooks";

import { parsePlayerId, type PlayerId, TILE_UNITS } from "@sequoia-leaf/core";
import { homeRule, legsOf, routeLength, siteLand } from "@sequoia-leaf/country";
import { landText } from "@sequoia-leaf/factory";
import { Duration, Effect } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { SqlClient } from "effect/sql";

import { Claims, type Kept } from "../src/country/claims.ts";
import { Homes } from "../src/country/homes.ts";
import { markKey } from "../src/country/marks.ts";
import { CountrySites, type Sites } from "../src/country/sites.ts";
import { CountryRoom } from "../src/live/country.ts";
import { LandRecords } from "../src/play/lands.ts";
import { capitalIn, lastPlaced, townsFor } from "./stage-site.ts";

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

/**
 * The serving thread's longest hold over a while (`[{ "watch": ms }]`, five seconds where not given),
 * for a review that loads Leaf meanwhile (everybody asking for the list at once): the longest and the
 * 99th hundredth of its holds, in milliseconds, as Bun samples them every millisecond.
 */
export const watchHold = (ops: readonly unknown[]) =>
  Effect.gen(function* () {
    const held = monitorEventLoopDelay({ resolution: 1 });
    held.enable();
    yield* Effect.sleep(Duration.millis(num(field(ops[0], "watch"), 5000)));
    held.disable();
    return { longestMs: Math.round(held.max / 1e5) / 10, p99Ms: Math.round(held.percentile(99) / 1e5) / 10 };
  });

/** The sites whose marks were staged, for `clear`. */
const STAGED = new Set<number>();

/**
 * The states of the players whose routes were staged (`stageCountry`), as Leaf reads a player's routes
 * from their state (`route-marks.ts`, `routesOf`): their clock (`tick`, `at`) and their routes. The
 * play server reads a staged player's state from here (`play.ts`'s store), so Leaf's own list of every
 * route (`GET /v1/game/country/routes`) lists them, as it would a player's who joined two docks.
 */
export const STAGED_STATES = new Map<string, string>();
/** The claims kept for the staged players' routes, for `clear`: site and player. */
const STAGED_CLAIMS: { site: number; player: PlayerId; kind: "home" | "outpost" }[] = [];

/** A route staged: its two sites, its carts, and how long before now its carts began (milliseconds). */
interface Staged {
  readonly from: number;
  readonly to: number;
  readonly carts: number;
  readonly ago: number;
}

const num = (v: unknown, or: number): number => (typeof v === "number" && Number.isFinite(v) ? v : or);

/** A town laid on Leaf's sites' thread (its sites for outposts asked for until kept), as an outpost taken there lays it. */
const laid = (sites: Sites, town: number) =>
  Effect.gen(function* () {
    for (let k = 0; k < 60; k++) {
      const got = yield* sites.outposts(town);
      if (got.is === "kept") return;
      yield* Effect.sleep(`${Math.max(1, got.seconds)} seconds`);
    }
  });

/** A claim kept for a staged player at a site: its box, town and gate as the plan has them. */
const keepClaim = (
  claims: Claims["Service"],
  region: ReturnType<typeof capitalIn>,
  player: string,
  site: number,
  kind: "home" | "outpost",
  now: number,
) =>
  Effect.gen(function* (): Effect.fn.Return<Kept | "no_site", never, LandRecords> {
    const [p, playerId] = [region.layout.site(site), parsePlayerId(player)];
    if (p === undefined || p.gate === null || playerId === undefined) return "no_site";
    // Its land, the site's natural land, kept as a record as Leaf keeps a claim's.
    const landId = yield* (yield* LandRecords).keep(landText(siteLand(region, p, homeRule())), now);
    const kept = yield* claims.keep({
      site,
      playerId,
      kind,
      town: p.town,
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
      gateX: p.gate.x,
      gateY: p.gate.y,
      landId,
      takenAt: now,
      movedAt: null,
    });
    // Only a claim staging made is let go again (`clear`): one the player held before is theirs still.
    if (kept === "kept") STAGED_CLAIMS.push({ site, player: playerId, kind });
    return kept;
  });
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
 *   their marks, to the others, each the next time round one further on, so their ways cross the
 *   town and every pair is another (up to s times the others); each of c carts begun a moment of its
 *   own ago. With `state`, each owner's state is made that many bytes larger, as a yard's is.
 * - `{ "route": { "from": site, "to": site, "carts": c, "ago": ms } }`: one route, between any two
 *   sites of any towns (the parts of the towns its sites lie in are read for its legs, none more).
 * - `{ "clear": true }`: the marks staged so far are taken out of the room, and the claims staging
 *   made let go; a claim a player held before is theirs still.
 *
 * Each owner is given a home claim at the first site their routes leave from, an outpost claim at each
 * later one and at the first's far end, and a state holding the routes (`STAGED_STATES`), and Leaf
 * marks and lists them (`Homes.mark`): its list of every route then has them, as a page anywhere reads
 * it. The owners are players with no yard of their own (the play server's `--crowd`). Their Works
 * states as Leaf reads them are stand-ins holding their routes alone (`play.ts`'s store): stage with
 * `--crowd` where the owners' own yards matter, for without it the routes go to members who have yards.
 *
 * Says the routes marked: their sites, lengths and carts; and each claim not kept (`refused`), with why.
 */
export const stageCountry = (
  ops: readonly unknown[],
  dir: string,
  now: number,
  owners: readonly { readonly id: string; readonly name: string }[],
) =>
  Effect.gen(function* () {
    const room = yield* CountryRoom;
    const [claims, homes, sites] = [yield* Claims, yield* Homes, yield* CountrySites];
    // The parts of the towns a `route`'s sites lie in, so its legs are known (none more); the capital's alone for `busy`.
    const asked = ops.flatMap((op) => {
      const one = field(op, "route");
      return one === undefined ? [] : [num(field(one, "from"), -1), num(field(one, "to"), -1)];
    });
    const region = asked.length > 0 ? townsFor(dir, asked) : capitalIn(dir);
    const plan = region.layout;
    const staged: Staged[] = [];
    // How large each owner's state is made beyond its routes, in bytes (`busy`'s `state`): as a yard's is, for Leaf's reading of them.
    let filler = 0;
    for (const op of ops) {
      if (field(op, "clear") === true) {
        for (const site of STAGED) room.unmark(markKey(site));
        STAGED.clear();
        // An outpost let go as Leaf lets one go; a home, which Leaf never lets go, taken out of the claims here: only those staging made.
        const sql = yield* SqlClient.SqlClient;
        for (const c of STAGED_CLAIMS.splice(0))
          if (c.kind === "outpost") yield* claims.release(c.site, c.player);
          else
            yield* sql`DELETE FROM world_claims WHERE site = ${c.site} AND player_id = ${c.player} AND kind = 'home'`;
        STAGED_STATES.clear();
      }
      const busy = field(op, "busy");
      if (busy !== undefined) {
        const [n, carts] = [num(field(busy, "routes"), 40), num(field(busy, "carts"), 5)];
        filler = num(field(busy, "state"), 0);
        const square = plan.towns[0] ?? { x: 0, y: 0 };
        const near = field(busy, "near");
        const at = { x: num(field(near, "x"), square.x), y: num(field(near, "y"), square.y) };
        const far = (p: { readonly gate: { x: number; y: number } | null; readonly cut: { x: number; y: number } }) =>
          Math.hypot((p.gate ?? p.cut).x - at.x, (p.gate ?? p.cut).y - at.y);
        const nearest = Math.max(1, num(field(busy, "sites"), 4));
        const sorted = plan.homes(0, 4 * (n + nearest)).toSorted((a, b) => far(a) - far(b));
        // Each of the near sites in turn to the far ones, the j-th time round one further on: every pair a new one while n is no more than near times far.
        const rest = sorted.length - nearest;
        const most = rest > 0 ? Math.min(n, nearest * rest) : 0;
        for (let k = 0; k < most; k++) {
          const [i, j] = [k % nearest, Math.floor(k / nearest)];
          const [a, b] = [sorted[i], sorted[nearest + ((i + j) % rest)]];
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
    // The towns the routes go to laid on Leaf's sites' thread, as an outpost taken there lays them: Leaf works out their legs then.
    if (sites !== null)
      for (const town of new Set(
        staged.flatMap((r) => [region.layout.site(r.from)?.town, region.layout.site(r.to)?.town]),
      ))
        if (town !== undefined && town > 0) yield* laid(sites, town);
    const marked: Record<string, unknown>[] = [];
    const theirs = new Map<string, Record<string, unknown>[]>();
    const taken = new Set<number>();
    // Each owner's first origin is their home, any later one an outpost (a player holds one home); a claim not kept is said.
    const homed = new Set<string>();
    const refused: { site: number; kind: string; owner: string; kept: string }[] = [];
    const claim = (owner: string, site: number, kind: "home" | "outpost") =>
      Effect.map(keepClaim(claims, region, owner, site, kind, now), (kept) => {
        if (kept === "kept") return true;
        refused.push({ site, kind, owner, kept });
        return false;
      });
    for (const [k, [site, routes]] of [...bySite.entries()].entries()) {
      const gate = plan.site(site)?.gate;
      const owner = owners[k % Math.max(1, owners.length)];
      if (gate === undefined || gate === null || owner === undefined) continue;
      // The origin claimed first: its routes staged only once the owner holds it, and a home counted only once kept.
      const kind = homed.has(owner.id) ? "outpost" : "home";
      if (!(yield* claim(owner.id, site, kind))) continue;
      if (kind === "home") homed.add(owner.id);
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
      // Leaf's own list: the owner's claims and a state of these routes, as a player who joined them would have.
      // An outpost of their own at a far end nobody's staged outpost holds yet: Leaf reads the routes of a player with one.
      const far = routes.map((r) => r["to"]).find((t): t is number => typeof t === "number" && !taken.has(t));
      if (far !== undefined && !theirs.has(owner.id)) {
        taken.add(far);
        yield* claim(owner.id, far, "outpost");
      }
      // Each from a loading dock of its own (one dock, one route), in the home (none, as a state holds it) or the outpost.
      const states = routes.map((r, i) =>
        Object.assign({}, r, {
          from: kind === "home" ? null : site,
          load: i,
          since: (num(r["since"], now) - now) / 100,
        }),
      );
      theirs.set(owner.id, [...(theirs.get(owner.id) ?? []), ...states]);
      marked.push(...routes.map((r) => Object.assign({ from: site, gate }, r, { owner: owner.name })));
    }
    // A yard's worth of numbers beside the routes, as a state holds its yard: about `filler` bytes of JSON.
    const yard = Array.from({ length: Math.ceil(filler / 6) }, (_, k) => (k * 7_919) % 10_000);
    for (const [owner, routes] of theirs) STAGED_STATES.set(owner, JSON.stringify({ tick: 0, at: now, routes, yard }));
    // Leaf's own refresh of its marks and list, timed: how long it took, and the serving thread's longest hold meanwhile.
    const held = monitorEventLoopDelay({ resolution: 1 });
    held.enable();
    const began = performance.now();
    yield* homes.mark;
    const took = performance.now() - began;
    held.disable();
    return { routes: marked, refused, mark: { ms: Math.round(took), longestHoldMs: Math.round(held.max / 1e6) } };
  });
