import { readFileSync } from "node:fs";

import { parsePlayerId, type PlayerId, playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { crowdName } from "@sequoia-leaf/factory/test/crowd.ts";
import { must, staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";
import { Clock, Effect, Option } from "effect";
import { SqlClient } from "effect/sql";

import { PlayerNames } from "../src/game/names.ts";
import { PlayStore } from "../src/play/store.ts";
import { landWorkers } from "../src/workers/land.ts";
import { WorldClaims, WorldFile } from "../src/world/claims.ts";
import { landsOf } from "../src/world/land.ts";
import { outposts } from "../src/world/outposts.ts";
import { WorldRegions } from "../src/world/regions.ts";
import { homes } from "../src/world/take.ts";
import { keepStaged } from "./stage-kept.ts";
import { stageWorks } from "./stage-works.ts";

/** The staged yards neighbours are given in turn, small to large. */
const SIZES = ["small", "short", "mid", "hall", "study", "gate", "large"] as const;

/** Each town's home sites, in every region grown so far (the first region's alone while the world is shut). */
const homesByTown = Effect.gen(function* () {
  const world = (yield* WorldRegions).now()?.world ?? readWorld(readFileSync(yield* WorldFile, "utf8"));
  return world.towns.map((t) => world.sites.filter((s) => s.town === t.id && s.kind === "home").map((s) => s.id));
});

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export const stageWorld = (who: { readonly id: PlayerId; readonly name: string }, ops: readonly unknown[]) =>
  Effect.gen(function* () {
    const claims = yield* WorldClaims;
    const { take } = yield* homes;
    const sql = yield* SqlClient.SqlClient;
    const outpost = yield* outposts;
    const player = who.id;
    const member = { playerId: player, guest: false };
    const now = yield* Clock.currentTimeMillis;
    let said: unknown = null;
    for (const op of ops) {
      if (!isRecord(op)) continue;
      if (typeof op.neighbours === "number" && typeof op.total === "number") {
        said = yield* populate(player, op.neighbours, op.total);
        continue;
      }
      if (op.founder === true)
        yield* sql`
          INSERT INTO works_relaid (player_id, state, housed, returned, at) VALUES (${player}, '', 0, '[]', ${now})
          ON CONFLICT (player_id) DO NOTHING
        `;
      // A land refund paid and not yet said, as `landRefund` keeps one (`world/land-refund.ts`).
      if (typeof op.refund === "number")
        yield* sql`
          INSERT INTO works_land_refunds (player_id, coins, at) VALUES (${player}, ${op.refund}, ${now})
          ON CONFLICT (player_id) DO UPDATE SET coins = excluded.coins, told_at = NULL
        `;
      if (typeof op.outpostRefund === "number")
        yield* sql`
          INSERT INTO works_outpost_refunds (player_id, coins, at) VALUES (${player}, ${op.outpostRefund}, ${now})
          ON CONFLICT (player_id) DO UPDATE SET coins = excluded.coins, told_at = NULL
        `;
      // Sold to a town's building, as a keep counts it (`world/orders.ts`).
      const built = op.built;
      if (isRecord(built) && typeof built.town === "number" && isRecord(built.sold)) {
        const by = (typeof built.by === "string" ? parsePlayerId(built.by) : undefined) ?? player;
        for (const [thing, sold] of Object.entries(built.sold))
          if (typeof sold === "number")
            yield* sql`
              INSERT INTO town_built (town, thing, player_id, sold, at) VALUES (${built.town}, ${thing}, ${by}, ${sold}, ${now})
              ON CONFLICT (town, thing, player_id) DO UPDATE SET sold = excluded.sold
            `;
      }
      // A gate taken as Leaf takes one (`world/outposts.ts`), at the price given, by the asker or another member (`by`).
      if (typeof op.outpost === "number") {
        const by = typeof op.by === "string" ? parsePlayerId(op.by) : undefined;
        const price = typeof op.price === "number" ? op.price : F.OUTPOST_FIRST;
        said = yield* outpost.take({ playerId: by ?? player, guest: false }, op.outpost, price, now);
        // Staging can buy nine gates back to back. Finish each worker's
        // cleanup before starting the next take's two-second queue wait.
        yield* landWorkers.drained;
        continue;
      }
      if (op.olderRoute === true) {
        const store = yield* PlayStore;
        const { state } = Option.getOrThrow(yield* store.read(player, "works"));
        const y = F.decode(state, landsOf(state, yield* store.lands(F.landsNamed(state))));
        const post = y?.outposts[0];
        const way = (yield* claims.towns(player))?.between?.[0];
        if (!y || !post || !way) throw Error("No road home");
        const load = post.kind.findIndex(
          (k, i) =>
            k === F.NONE && F.refusal(post, F.LOADING, i % post.land.w, Math.floor(i / post.land.w), Infinity) === null,
        );
        const [x, z] = y.land.depot;
        must(y, {
          do: "build",
          kind: "loading",
          site: post.site,
          x: load % post.land.w,
          y: Math.floor(load / post.land.w),
          dir: 0,
        });
        must(y, { do: "build", kind: "cartdock", x: x - 2, y: z, dir: 0 });
        const why = F.joinDocks(y, { from: post.site, load, to: null, drop: F.at(y, x - 2, z) }, way.length);
        const route = y.routes[0];
        if (why || !route) throw Error(why ?? "No route home");
        delete route.queued;
        yield* keepStaged(player, "works", F.encode(y), F.postcard(y), now);
        continue;
      }
      if (!("home" in op)) continue;
      const home = op.home;
      if (home === null) {
        yield* claims.giveUp(player);
        said = { is: "free" };
      } else if (typeof home === "number") said = yield* take(member, home, now);
      else if (isRecord(home) && typeof home.town === "number") {
        const held = new Set((yield* claims.all).map((c) => c.site));
        const site = ((yield* homesByTown)[home.town] ?? []).find((s) => !held.has(s));
        said = site === undefined ? { is: "town_full" } : yield* take(member, site, now);
      }
    }
    return said;
  });

/**
 * Neighbours with homes: the nth takes a home site of town n mod the towns' count, three sites apart
 * within the town and never its first (which `{ "town" }` leaves for the asker), with the nth staged
 * yard size on it, and their name kept for its plate.
 */
export const seedNeighbours = (
  neighbours: readonly { readonly id: PlayerId; readonly name: string }[],
  sizes: readonly (typeof SIZES)[number][] = SIZES,
) =>
  Effect.gen(function* () {
    const towns = yield* homesByTown;
    const { take } = yield* homes;
    const names = yield* PlayerNames;
    const now = yield* Clock.currentTimeMillis;
    for (const [n, who] of neighbours.entries()) {
      const site = towns[n % towns.length]?.[1 + 3 * Math.floor(n / towns.length)];
      if (site === undefined) continue;
      yield* names.remember(who.id, who.name, now);
      yield* stageWorks(who.id, [{ yard: sizes[n % sizes.length] }], []);
      const taken = yield* take({ playerId: who.id, guest: false }, site, now);
      if (taken.is !== "held")
        yield* Effect.logWarning(`Neighbour ${who.name} has no home on site ${site}: ${JSON.stringify(taken)}`);
    }
  });

/**
 * The cost run stages the population in batches. Give each neighbour a share of the sites to try,
 * in map order, leaving Tester's capital estate alone. The first is a visit to a working mid yard.
 */
const populate = (player: PlayerId, count: number, total: number) =>
  Effect.gen(function* () {
    const claims = yield* WorldClaims;
    const mine = yield* claims.mine(player);
    const held = (yield* claims.all).length;
    const sites = (yield* homesByTown).flat().filter((s) => s !== mine);
    if (sites.length < total - 1) return { is: "full", sites: sites.length, total };
    const { take } = yield* homes;
    const names = yield* PlayerNames;
    const now = yield* Clock.currentTimeMillis;
    const sizes = [F.encode(staged("small")), F.encode(staged("short"))];
    const start = (i: number) => Math.floor((i * sites.length) / (total - 1));
    for (let n = held; n < held + count; n++) {
      const id = playerId(`50000000-0000-4000-8000-${String(n).padStart(12, "0")}`);
      yield* names.remember(id, crowdName(n), now);
      yield* stageWorks(id, [n === 1 ? { yard: "mid" } : { text: sizes[n % sizes.length] }], []);
      const tried = sites.slice(start(n - 1), start(n));
      for (const site of tried) {
        const result = yield* take({ playerId: id, guest: false }, site, now);
        if (result.is === "held") break;
        if (result.is !== "refused") return result;
      }
      if ((yield* claims.mine(id)) === null) return { is: "no_room", neighbour: n, tried };
    }
    return { is: "held" };
  });
