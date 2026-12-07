/**
 * The cart routes the country's marks say (`marks.ts`): read, as the marks are refreshed, from the
 * stored states of the players who hold an outpost (only they have routes), each by the site its
 * loading dock stands on, with its own name (with its owner, the route's identity, the name a cart is
 * bought by) and its dock (where it loads), the site it goes to, its length, its carts, and the moment
 * of Leaf's clock its carts began (its `since` tick, by the state's own clock); and its legs, as Leaf
 * has them.
 */
import { createHash } from "node:crypto";

import { routeSince } from "@sequoia-leaf/factory";
import { Effect, Option } from "effect";

import { GAMES } from "../play/games.ts";
import type { PlayStore } from "../play/store.ts";
import type { Claim } from "./claims.ts";
import type { MarkLegs, MarkRoute } from "./marks.ts";

/** A field of something read off JSON. */
const field = (v: unknown, k: string): unknown => (typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/**
 * The routes of the players who hold an outpost, by the site each leaves from; each with its legs
 * (`legsOf`, by its two sites: none while they are being worked out), where they add up to its length.
 */
export const routesOf = (
  store: PlayStore["Service"],
  claims: readonly Claim[],
  legsOf: (from: number, to: number) => Effect.Effect<MarkLegs | null> = () => Effect.succeed(null),
) =>
  Effect.gen(function* () {
    const out = new Map<number, MarkRoute[]>();
    const players = new Set(claims.filter((c) => c.kind === "outpost").map((c) => c.playerId));
    for (const player of players) {
      const home = claims.find((c) => c.playerId === player && c.kind === "home")?.site;
      const found = yield* store.read(player, GAMES.works.id);
      if (home === undefined || Option.isNone(found)) continue;
      let raw: unknown = null;
      try {
        raw = JSON.parse(found.value.state);
      } catch {
        continue;
      }
      const [tick, at] = [num(field(raw, "tick")), num(field(raw, "at"))];
      const routes: unknown = field(raw, "routes");
      for (const [place, r] of (Array.isArray(routes) ? routes : []).entries()) {
        const [from, to] = [field(r, "from"), field(r, "to")];
        const route = {
          // Its loading dock, with its owner the route's identity: the yard (an outpost's site, none for the home, which may move) and its tile.
          dock: { site: typeof from === "number" ? from : null, tile: num(field(r, "load")) },
          // Its own name, as the rules read it: version 22 kept none, and named each by its place.
          route: typeof field(r, "id") === "number" ? num(field(r, "id")) : place,
          to: typeof to === "number" ? to : home,
          length: num(field(r, "length")),
          carts: num(field(r, "carts")),
          since: routeSince({ at, tick }, num(field(r, "since"))),
        };
        const site = typeof from === "number" ? from : home;
        const legs = yield* legsOf(site, route.to);
        const whole = legs !== null && legs.legs[0] + legs.legs[1] + legs.legs[2] === route.length;
        out.set(site, [...(out.get(site) ?? []), whole ? { ...route, ...legs } : route]);
      }
    }
    return out;
  });

/** Every cart route in the country as `GET /v1/game/country/routes` sends it (`listOf`), and its tag. */
export interface RoutesList {
  readonly json: string;
  readonly tag: string;
}

/**
 * The routes the marks say (`routesOf`), as one list for anybody: each with the site it leaves from,
 * whose it is (its site's claim's player) and their name as a mark shows it, by the site it leaves
 * from and then in the player's own order. Its tag is 16 hex of the hash of its routes as sent, so it
 * moves exactly when a route's name, dock, ends, length, carts, start, legs or owner's name do.
 */
export function listOf(
  routes: ReadonlyMap<number, readonly MarkRoute[]>,
  claims: readonly Claim[],
  names: ReadonlyMap<string, string>,
): RoutesList {
  const rows = [...routes]
    .toSorted(([a], [b]) => a - b)
    .flatMap(([from, theirs]) => {
      const owner = claims.find((c) => c.site === from)?.playerId;
      return owner === undefined ? [] : theirs.map((r) => ({ from, ...r, owner, name: names.get(owner) ?? null }));
    });
  const listed = JSON.stringify(rows);
  const tag = createHash("sha256").update(listed).digest("hex").slice(0, 16);
  return { json: `{"tag":"${tag}","routes":${listed}}`, tag };
}

/** The list before Leaf has read any route. */
export const NO_ROUTES: RoutesList = listOf(new Map(), [], new Map());
