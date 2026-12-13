// Members' rides over the world's ways, as Leaf keeps them: the latest each member sent, in memory only and never
// written, a pure value of route and start (`@sequoia-leaf/world/ride`) that each page draws on its own clock. A ride
// goes over the wire as how long ago it left, never a time of day, so no two devices' clocks need agree.
import type { PlayerId } from "@sequoia-leaf/core";
import { edgeLength, type World } from "@sequoia-leaf/world";
import { type Ride, seconds } from "@sequoia-leaf/world/ride";
import { Context, Effect, Layer } from "effect";
import type { SqlClient } from "effect/sql";

import { WorldRegions } from "./regions.ts";

/** Only the latest stop is needed by a shopkeeper. A ride resumed after a reload keeps its original
 * arrival. A turn towards any other node changes the destination immediately (-1 off the squares). */
export function marketStop(sql: SqlClient.SqlClient, player: PlayerId, town: number, arrival: number) {
  return sql`
    INSERT INTO market_stop (player_id, town, arrives_at) VALUES (${player}, ${town}, ${arrival})
    ON CONFLICT (player_id) DO UPDATE SET town = excluded.town,
      arrives_at = CASE WHEN town = excluded.town THEN min(arrives_at, excluded.arrives_at) ELSE excluded.arrives_at END
  `;
}

/** A ride as it is sent and read: where it leaves from (on a way, going which way how fast), the node it goes to, and seconds since it left. */
export interface RideWire {
  readonly from: {
    readonly edge: number;
    readonly s: number;
    readonly dir: number;
    readonly speed: number;
    readonly heading: number;
  };
  readonly to: number;
  readonly ago: number;
}

/** A member's ride as another page draws it: whose, their name, which of their rides (up with each sent), and the ride. */
export interface RideShown extends RideWire {
  readonly player: PlayerId;
  readonly name: string;
  readonly n: number;
}

/** The longest a ride may have gone and may go, in seconds: the longest gate-to-gate ride is some 101 s. */
export const LONGEST = 600;
/** The fastest a trap leaves, tiles a second: a road's pace (72), with room. */
const FASTEST = 100;

/** A ride checked: the ride on Leaf's clock (`left` in its seconds), and when it is over (ms). */
interface Checked {
  readonly ride: Ride;
  readonly ends: number;
}
/** A ride kept: checked, whose, and its number (each ride sent another, so a page knows a new ride by it alone). */
interface Kept extends Checked {
  readonly name: string;
  readonly n: number;
}

/** How long a ride takes, in seconds; NaN where the planner finds no way to where it goes. */
function followed(world: World, ride: Ride): number {
  try {
    return seconds(world, ride);
  } catch {
    return NaN;
  }
}

/**
 * A ride sent, checked against the world's graph and set on Leaf's clock (`now`, ms): where it leaves from must lie on
 * a way of the world, going one way or the other no faster than a road, to a node of the world; it may have left no
 * more than `LONGEST` ago, and its route must be one Leaf can follow, no longer. Why not, where it is refused.
 */
export function checkRide(world: World, wire: RideWire, now: number): Checked | { readonly refused: string } {
  const { from, to, ago } = wire;
  const edge = Number.isInteger(from.edge) ? world.edges[from.edge] : undefined;
  if (edge === undefined) return { refused: "It leaves from no way of the world" };
  if (!(from.s >= 0 && from.s <= edgeLength(edge) + 1e-6)) return { refused: "It leaves from off its way" };
  if (from.dir !== 1 && from.dir !== -1) return { refused: "It goes neither way along its way" };
  if (!(from.speed >= 0 && from.speed <= FASTEST)) return { refused: "It goes faster than any trap" };
  if (!(Math.abs(from.heading) <= 4 * Math.PI)) return { refused: "It heads no way" };
  if (!Number.isInteger(to) || world.nodes[to] === undefined) return { refused: "It goes to no place of the world" };
  if (!(ago >= 0 && ago <= LONGEST)) return { refused: `It left more than ${LONGEST} seconds ago, or has not yet` };
  const ride: Ride = {
    from: { edge: from.edge, s: from.s, dir: from.dir, speed: from.speed, heading: from.heading },
    to,
    left: now / 1000 - ago,
  };
  const long = followed(world, ride);
  if (!(long <= LONGEST)) return { refused: "It is no ride Leaf can follow" };
  return { ride, ends: now + (long - ago) * 1000 };
}

/**
 * The rides the members are on (`ride.ts`), each the latest its member sent: kept in memory only, never written, and
 * shown to others only while it goes on and its member is present. Checked against the world as it is when sent
 * (`WorldRegions`), only while the world is open.
 */
export class Rides extends Context.Service<
  Rides,
  {
    /** The world's graph the rides go over as it is now, while it is open; null while shut. */
    readonly world: () => World | null;
    /** Keeps a member's ride, or forgets it (null: arrived or stopped); why not, where the ride does not read. */
    readonly keep: (
      player: PlayerId,
      name: string,
      wire: RideWire | null,
      now: number,
    ) => string | null | { readonly arrival: number };
    /** Every ride but `caller`'s, of members `present`, not over by `now`: with how long ago each left. */
    readonly shown: (caller: PlayerId, present: ReadonlySet<string>, now: number) => readonly RideShown[];
  }
>()("leaf/Rides") {
  static readonly layer = Layer.effect(
    Rides,
    Effect.gen(function* () {
      // The world as it is when each ride is sent: it grows, and every way of it is numbered as it was.
      const regions = yield* WorldRegions;
      const world = (): World | null => regions.now()?.world ?? null;
      const kept = new Map<PlayerId, Kept>();
      // Every ride sent takes the next number, so each member's go up with each ride they send.
      const sent = { n: 0 };
      const over = (now: number): void => {
        for (const [player, k] of kept) if (k.ends <= now) kept.delete(player);
      };
      return Rides.of({
        world,
        keep: (player, name, wire, now) => {
          over(now);
          const w = world();
          if (wire === null || w === null) {
            kept.delete(player);
            return null;
          }
          const checked = checkRide(w, wire, now);
          if ("refused" in checked) return checked.refused;
          sent.n += 1;
          kept.set(player, { ...checked, name, n: sent.n });
          // The age on the wire helps other pages draw the trap. It cannot shorten a first visit.
          return { arrival: Math.ceil(checked.ends + wire.ago * 1000) };
        },
        shown: (caller, present, now) => {
          over(now);
          const out: RideShown[] = [];
          for (const [player, { ride, name, n }] of kept) {
            if (player === caller || !present.has(player)) continue;
            out.push({ player, name, n, from: ride.from, to: ride.to, ago: now / 1000 - ride.left });
          }
          return out;
        },
      });
    }),
  );
}
