/**
 * Every Works yard of before the world laid again round what it built (12-10, `relaid` in `land.ts`): on its home site's
 * land where it holds one; a yard with no home housed first, on the home suggested for it that has room (`houseFor`), taken in
 * the same transaction; and only where no free home fits it, on ground of its own off the world. Each yard's land is made
 * in a worker (`layInWorker`), one yard at a time: a sweep lays a few yards (`sweep`, every few seconds), and a yard
 * opened before its turn goes first in line, its page told it is catching up meanwhile (`opening`). Each re-lay is one
 * placing in the yard's lane, and in its transaction the yard's text as it stood is kept (`works_relaid`), so it can be
 * put back by hand. The worker gates each re-lay (`gateOf`): one that would lose any progress is held, nothing written.
 * Counted in `leaf_works_relaid_total` by result (`relaid`, `housed`, `off_world`, `held`, or why not), what a held one
 * would have lost in `leaf_works_relay_held_total` by kind, and
 * `leaf_works_old_yards` says how many are left.
 *
 * Once no old yard is left to look at, the sweep looks at one yard of the world at a time whose land it has not (13-12,
 * `holes.ts`): a land that left ground inside its home's outline on no plot has its holes filled in the worker, gated,
 * and the yard as it was kept (`works_filled`); a whole land is marked looked at. Counted in the same series as
 * `filled`, `whole` or `held`.
 */
import type { PlayerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { Clock, Context, Deferred, Effect, Exit, Layer, Metric, Option, Schema, Semaphore } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { worksOldYards, worksRelaid, worksRelayHeld } from "../metrics.ts";
import type { Behind } from "../play/catching.ts";
import { type Bodies, GAMES } from "../play/games.ts";
import { Play, type Playing, Unheld } from "../play/service.ts";
import { PlayStore } from "../play/store.ts";
import { PlayerUuid } from "../wire.ts";
import { homesSent, laidInWorker } from "../workers/relaying.ts";
import { WorldClaims } from "./claims.ts";
import { homePlots, homesFor, landsOf, preWorld } from "./land.ts";
import { WorldRegions } from "./regions.ts";

/** Pieces of a kind given back as a yard was laid again, by the kind's name. */
export interface Given {
  readonly piece: string;
  readonly count: number;
}

/** The pieces given back as kept, or none for what does not read as them. */
function returnedOf(text: string | undefined): Given[] {
  try {
    const v: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(v)
      ? v.flatMap((g: unknown) =>
          typeof g === "object" &&
          g !== null &&
          typeof Reflect.get(g, "piece") === "string" &&
          typeof Reflect.get(g, "count") === "number"
            ? [{ piece: String(Reflect.get(g, "piece")), count: Number(Reflect.get(g, "count")) }]
            : [],
        )
      : [];
  } catch {
    return [];
  }
}

/**
 * What a re-lay made, as its worker said: the yard as it stood, the pieces given back, the home picked, whether it is on
 * a home, and what it would have lost, by kind, where the worker held it (`gateOf`).
 */
interface Made {
  was: string;
  returned: readonly F.Returned[];
  picked: number | null;
  home: boolean;
  held: readonly string[];
}

/** Yards a sweep lays again, at most. */
export const RELAYS_A_RUN = 4;

const Row = Schema.Struct({ playerId: PlayerUuid, guest: Schema.Int });

export class Relays extends Context.Service<
  Relays,
  {
    /** Lays the player's yard again now, if it is of before the world and this Leaf has not looked at it yet; done when it is. */
    readonly due: (playing: Playing) => Effect.Effect<void>;
    /**
     * As `due`, for a page that takes `catching_up`: a yard to be laid again is put first in line and said to be catching
     * up (the yards ahead of it), and the page asks again; null when there is nothing to wait for.
     */
    readonly opening: (playing: Playing) => Effect.Effect<Behind | null>;
    /** Lays a few yards of before the world again; "idle" when none is left to look at. */
    readonly sweep: Effect.Effect<"done" | "idle">;
    /** Whether Leaf picked the player's home as it laid their yard again, and the pieces it gave back. */
    readonly housed: (
      player: PlayerId,
    ) => Effect.Effect<{ readonly picked: boolean; readonly returned: readonly Given[] }>;
  }
>()("leaf/Relays") {
  static readonly layer = Layer.effect(
    Relays,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const claims = yield* WorldClaims;
      const regions = yield* WorldRegions;
      const play = yield* Play;
      const store = yield* PlayStore;
      const scope = yield* Effect.scope;
      /** Players this Leaf has looked at: laid again, found of the world already, or refused (said once, in the count). */
      const looked = new Set<PlayerId>();
      /** Players whose yard is of before the world and could not be laid again. */
      const stuck = new Set<PlayerId>();
      /** Yards in line to be laid again, first first, each done when laid (or refused). */
      const inLine = new Map<PlayerId, Deferred.Deferred<void>>();
      /** One yard laid at a time: the worker's half a core is all a re-lay takes. */
      const oneAtATime = yield* Semaphore.make(1);
      const works = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Row,
        execute: () =>
          sql`SELECT player_id AS playerId, guest FROM play_state WHERE game = 'works' AND player_id NOT IN (SELECT player_id FROM works_relaid)`,
      });
      const unfilled = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Row,
        execute: () => sql`
          SELECT s.player_id AS playerId, s.guest FROM play_state s JOIN world_homes h ON h.player_id = s.player_id
          WHERE s.game = 'works' AND s.player_id NOT IN (SELECT player_id FROM works_filled) ORDER BY s.player_id
        `,
      });
      /** Players whose land this Leaf has looked at for holes: filled, found whole, or held (looked at again on a later release). */
      const holesLooked = new Set<PlayerId>();
      const filledAs = (player: PlayerId, state: string | null, at: number) =>
        sql`INSERT INTO works_filled (player_id, state, at) VALUES (${player}, ${state}, ${at}) ON CONFLICT (player_id) DO NOTHING`.pipe(
          Effect.asVoid,
          Effect.orDie,
        );

      /** The player's land's holes filled, in its lane, its land made in a worker from the yard as it stands (`holes.ts`). */
      const fill = (playing: Playing) =>
        Effect.gen(function* () {
          const player = playing.playerId;
          const country = regions.now();
          const mine = yield* claims.mine(player);
          const sited = mine === null ? undefined : regions.site(mine);
          if (country === null || sited === undefined) return;
          const now = yield* Clock.currentTimeMillis;
          const made: { was: string; held: readonly string[] } = { was: "", held: [] };
          const placed = yield* play.place(
            playing,
            GAMES.works,
            (standing, records) =>
              Effect.map(
                laidInWorker({
                  kind: "holes",
                  text: standing,
                  bodies: [...records],
                  ...homesSent(country.regions, [sited]),
                  ways: [],
                }),
                ({ laid, held }) => {
                  Object.assign(made, { was: standing, held });
                  return laid;
                },
              ),
            Effect.suspend(() => filledAs(player, made.was, now)),
          );
          const result =
            placed.status === "placed"
              ? "filled"
              : placed.status === "refused"
                ? placed.code === "unchanged"
                  ? "whole"
                  : placed.code
                : "unreadable";
          if (result === "whole") yield* filledAs(player, null, now);
          // A worker that failed is looked at again on a later sweep.
          if (result === "not_laid") holesLooked.delete(player);
          yield* Metric.update(worksRelaid({ result: `holes_${result}` }), 1);
          for (const reason of made.held) yield* Metric.update(worksRelayHeld({ reason }), 1);
          if (result !== "filled" && result !== "whole") {
            const stored = yield* store.read(player, GAMES.works.id);
            const land = Option.isSome(stored) ? (F.landsNamed(stored.value.state)[0] ?? "") : "";
            yield* Effect.logWarning("works_fill_held").pipe(
              Effect.annotateLogs({ result, held: made.held.join(","), land: land.slice(0, 8) }),
            );
          }
        });

      const kept = (player: PlayerId, state: string, housed: boolean, returned: string, at: number) =>
        sql`INSERT INTO works_relaid (player_id, state, housed, returned, at) VALUES (${player}, ${state}, ${housed ? 1 : 0}, ${returned}, ${at}) ON CONFLICT (player_id) DO NOTHING`.pipe(
          Effect.asVoid,
          Effect.orDie,
        );

      /** The player's yard laid again, in its lane: its land made in a worker from the yard as it stands. */
      const relay = (playing: Playing, text: string, bodies: Bodies) =>
        Effect.gen(function* () {
          const player = playing.playerId;
          const country = regions.now();
          if (country === null) return;
          const mine = yield* claims.mine(player);
          // A yard with no home is housed: the homes suggested for what it needs, the first with room for it taken in
          // the re-lay's transaction (`homesFor`).
          const taken = new Set((yield* claims.all).map((c) => c.site));
          const sites =
            mine === null
              ? homesFor(country.world, text, bodies, (s) => taken.has(s.id)).flatMap((s) => {
                  const sited = regions.site(s.id);
                  return sited === undefined ? [] : [sited];
                })
              : [regions.site(mine)].filter((s) => s !== undefined);
          const now = yield* Clock.currentTimeMillis;
          const made: Made = { was: "", returned: [], picked: null, home: false, held: [] };
          const hold = Effect.gen(function* () {
            if (made.picked !== null) {
              const is = yield* claims.hold(player, made.picked, now);
              if (is !== "held") return yield* new Unheld({ code: is, why: "That home was taken meanwhile" });
            }
            const back = made.returned.map((r) => ({ piece: F.KINDS[r.kind] ?? "piece", count: r.count }));
            yield* kept(player, made.was, made.picked !== null, JSON.stringify(back), now);
          });
          const placed = yield* play.place(
            playing,
            GAMES.works,
            (standing, records) =>
              Effect.map(
                laidInWorker({
                  kind: mine === null ? "house" : "relay",
                  text: standing,
                  bodies: [...records],
                  ...homesSent(country.regions, sites),
                  ways: [],
                }),
                ({ laid, home, held }) => {
                  const site = home === null ? undefined : sites[home];
                  Object.assign(made, {
                    held,
                    was: standing,
                    returned: "refused" in laid ? [] : laid.returned,
                    picked: mine === null && site !== undefined ? site.site.id : null,
                    home: site !== undefined,
                  });
                  return laid;
                },
              ),
            hold,
          );
          if (made.picked !== null) yield* claims.recount;
          const result =
            placed.status === "placed"
              ? !made.home
                ? "off_world"
                : made.picked !== null
                  ? "housed"
                  : "relaid"
              : placed.status === "refused"
                ? placed.code
                : "unreadable";
          if (placed.status === "placed") stuck.delete(player);
          else stuck.add(player);
          // A worker that failed is tried again on a later sweep.
          if (result === "not_laid") looked.delete(player);
          yield* Metric.update(worksRelaid({ result }), 1);
          // Held: nothing written, the yard as it was; what it would have lost counted by kind, and looked at once.
          for (const reason of made.held) yield* Metric.update(worksRelayHeld({ reason }), 1);
          if (placed.status !== "placed")
            yield* Effect.logWarning("works_relay_refused").pipe(
              Effect.annotateLogs({ result, held: made.held.join(",") }),
            );
        });

      /**
       * The player's yard put in line to be laid again, if it is of before the world and this Leaf has not looked at it
       * yet: when it is done; null when it is not to be laid again.
       */
      const inLineFor = (playing: Playing) =>
        Effect.gen(function* () {
          const player = playing.playerId;
          const waiting = inLine.get(player);
          if (waiting !== undefined) return waiting;
          if (looked.has(player) || regions.now() === null) return null;
          looked.add(player);
          const stored = yield* store.read(player, GAMES.works.id);
          if (Option.isNone(stored)) return null;
          const text = stored.value.state;
          const home = homePlots(text);
          if (home && home.read(yield* store.lands([home.land]))?.old === false) return null;
          const bodies = yield* store.lands(F.landsNamed(text));
          const y = F.decode(text, landsOf(text, bodies));
          if (y === null || !preWorld(y)) return null;
          const done = yield* Deferred.make<void>();
          inLine.set(player, done);
          yield* Effect.forkIn(
            oneAtATime
              .withPermits(1)(relay(playing, text, bodies))
              .pipe(
                Effect.ensuring(
                  Effect.sync(() => {
                    inLine.delete(player);
                    Deferred.doneUnsafe(done, Exit.void);
                  }),
                ),
              ),
            scope,
          );
          return done;
        });

      const due = (playing: Playing) =>
        Effect.flatMap(inLineFor(playing), (done) => (done === null ? Effect.void : Deferred.await(done)));

      const opening = (playing: Playing) =>
        Effect.map(inLineFor(playing), (done): Behind | null =>
          done === null
            ? null
            : { status: "catching", done: 0, of: 0, ahead: [...inLine.keys()].indexOf(playing.playerId) },
        );

      /** Whether Leaf picked the player's home as it laid their yard again, and the pieces it gave back (said once by the page). */
      const housed = (player: PlayerId) =>
        sql<{
          readonly housed: number;
          readonly returned: string;
        }>`SELECT housed, returned FROM works_relaid WHERE player_id = ${player}`.pipe(
          Effect.map((rows) => ({ picked: rows[0]?.housed === 1, returned: returnedOf(rows[0]?.returned) })),
          Effect.orDie,
        );

      const sweep = Effect.gen(function* () {
        const rows = yield* works(undefined).pipe(Effect.orDie);
        const next = rows.filter((r) => !looked.has(r.playerId)).slice(0, RELAYS_A_RUN);
        for (const r of next) yield* due({ playerId: r.playerId, guest: r.guest === 1 });
        const unlooked = rows.filter((r) => !looked.has(r.playerId)).length;
        yield* Metric.update(worksOldYards, unlooked + stuck.size);
        if (next.length > 0) return "done" as const;
        // No old yard left to look at: one land of the world looked at for holes, one at a time.
        const holed = (yield* unfilled(undefined).pipe(Effect.orDie)).find((r) => !holesLooked.has(r.playerId));
        if (holed === undefined || regions.now() === null) return "idle" as const;
        holesLooked.add(holed.playerId);
        yield* oneAtATime.withPermits(1)(fill({ playerId: holed.playerId, guest: holed.guest === 1 }));
        return "done" as const;
      });

      return { due, opening, sweep, housed };
    }),
  );
}
