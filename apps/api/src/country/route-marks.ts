/**
 * The cart routes the country's marks say (`marks.ts`): read, as the marks are refreshed, from the
 * stored states of the players who hold an outpost (only they have routes), each by the site its
 * loading dock stands on, with the site it goes to, its length, its carts, and the moment of Leaf's
 * clock its carts began (its `since` tick, by the state's own clock); and its legs, as Leaf has them.
 */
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
      for (const r of Array.isArray(routes) ? routes : []) {
        const [from, to] = [field(r, "from"), field(r, "to")];
        const route = {
          to: typeof to === "number" ? to : home,
          length: num(field(r, "length")),
          carts: num(field(r, "carts")),
          since: at + (num(field(r, "since")) - tick) * 100,
        };
        const site = typeof from === "number" ? from : home;
        const legs = yield* legsOf(site, route.to);
        const whole = legs !== null && legs.legs[0] + legs.legs[1] + legs.legs[2] === route.length;
        out.set(site, [...(out.get(site) ?? []), whole ? { ...route, ...legs } : route]);
      }
    }
    return out;
  });
