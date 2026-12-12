/**
 * The world's home sites on the play server (`play.ts`): whoever asks takes a home, moves it or gives it up
 * (`POST /test/play/world`), is made a founder or sent on a ride, and `--world <n>` seeds neighbours with homes over
 * every town and a staged yard each. A home is taken as the claim route takes it (`homes`, `take.ts`): the yard placed
 * on its site's land.
 */
import { readFileSync } from "node:fs";

import { parsePlayerId, type PlayerId } from "@sequoia-leaf/core";
import { readWorld } from "@sequoia-leaf/world";
import { go } from "@sequoia-leaf/world/ride";
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";

import { PlayerNames } from "../src/game/names.ts";
import { WorldClaims, WorldFile } from "../src/world/claims.ts";
import { WorldRegions } from "../src/world/regions.ts";
import { Rides } from "../src/world/rides.ts";
import { homes } from "../src/world/take.ts";
import { stageWorks } from "./stage-works.ts";

/** The staged yards neighbours are given in turn, small to large. */
const SIZES = ["small", "short", "mid", "hall", "study", "gate", "large"] as const;

/** Each town's home sites, by id, towns in the map's order (the capital first). */
/** Each town's home sites, in every region grown so far (the first region's alone while the world is shut). */
const homesByTown = Effect.gen(function* () {
  const world = (yield* WorldRegions).now()?.world ?? readWorld(readFileSync(yield* WorldFile, "utf8"));
  return world.towns.map((t) => world.sites.filter((s) => s.town === t.id && s.kind === "home").map((s) => s.id));
});

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/**
 * Stages the asker's home: `{ "home": <site> }` takes or moves it there, `{ "home": { "town": <id> } }`
 * to that town's first free home site, `{ "home": null }` gives it up. `{ "founder": true }` makes them a founder, as
 * the re-lay of a yard of before the world does (`works_relaid`, `world/relay.ts`), `{ "refund": <coins> }` gives them a land refund to be told, and `{ "ride": { "from": <node>,
 * "to": <node> } }` sends their trap from one node of the world to another now, as their page would (another member's,
 * with `"by": <player id>, "name": <name>`). Answers what the last claim came to.
 */
export const stageWorld = (who: { readonly id: PlayerId; readonly name: string }, ops: readonly unknown[]) =>
  Effect.gen(function* () {
    const claims = yield* WorldClaims;
    const { take } = yield* homes;
    const sql = yield* SqlClient.SqlClient;
    const rides = yield* Rides;
    const player = who.id;
    const member = { playerId: player, guest: false };
    const now = yield* Clock.currentTimeMillis;
    let said: unknown = null;
    for (const op of ops) {
      if (!isRecord(op)) continue;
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
      const world = rides.world();
      const ride = op.ride;
      if (isRecord(ride) && typeof ride.from === "number" && typeof ride.to === "number" && world !== null) {
        const by = typeof ride.by === "string" ? parsePlayerId(ride.by) : undefined;
        const [rider, name] =
          by === undefined ? [player, who.name] : [by, typeof ride.name === "string" ? ride.name : ""];
        rides.keep(rider, name, { from: go(world, ride.from, ride.to, now / 1000).from, to: ride.to, ago: 0 }, now);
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
export const seedNeighbours = (neighbours: readonly { readonly id: PlayerId; readonly name: string }[]) =>
  Effect.gen(function* () {
    const towns = yield* homesByTown;
    const { take } = yield* homes;
    const names = yield* PlayerNames;
    const now = yield* Clock.currentTimeMillis;
    for (const [n, who] of neighbours.entries()) {
      const site = towns[n % towns.length]?.[1 + 3 * Math.floor(n / towns.length)];
      if (site === undefined) continue;
      yield* names.remember(who.id, who.name, now);
      yield* stageWorks(who.id, [{ yard: SIZES[n % SIZES.length] }], []);
      const taken = yield* take({ playerId: who.id, guest: false }, site, now);
      if (taken.is !== "held")
        yield* Effect.logWarning(`Neighbour ${who.name} has no home on site ${site}: ${JSON.stringify(taken)}`);
    }
  });
