import type { MinecraftId, PlayerId } from "@sequoia-leaf/core";
import { landsNamed } from "@sequoia-leaf/factory";
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { LIVE_TABLE, moveSittings, seatedEither } from "../sittings/merge.ts";
import { moveCompanies } from "../world/companies.ts";
import { moveSigns } from "../world/keepers.ts";

/** What a merge did with each game's state: moved over, kept beside the other's, or given up for it. */
export type GameMoved = "moved" | "newer" | "older";

/**
 * What a merge came to: done, with what became of each game's state; not done, the two kept apart;
 * or not done yet, and why, for the next sign-in to try again.
 */
export type Merged =
  | { readonly status: "merged"; readonly games: Readonly<Record<string, GameMoved>> }
  | { readonly status: "kept_apart" }
  | { readonly status: "waits"; readonly why: string };

const Game = Schema.Struct({ game: Schema.String, rev: Schema.Int, updatedAt: Schema.Int });
const Count = Schema.Struct({ n: Schema.Int });

/**
 * Takes player `from`, who came with Discord alone, into player `into`, the player of the Minecraft
 * account they have just linked, so that everything is in one place: the guild's Leaf and quests the
 * account earned (which are `into`'s and stay where they are) and what `from` played. `from` has no
 * Leaf (only a Minecraft account earns any), so nothing moves through the ledger; one that had some
 * is left as it is, and they are kept apart. While either is seated at a raid sitting that is not
 * over, it waits (`LIVE_TABLE`), moving nothing, and why is logged. Each game's state
 * moves over; where both have one, the one played last stays and the other is kept in save history,
 * for staff to bring back. Coins, counters and time add up; likes, stays, events and the places and
 * answers at the raid's sittings move (`sittings/merge.ts`); the world home site follows the Works yard
 * kept (`moveHome`), and its outposts and the homes it stood on with it (`moveOutposts`, `moveStood`); items held add up (`moveItems`); a founder stays one (`moveFounder`); a land refund settled stays so (`moveRefund`); `into`'s name and skin stay. The merge is recorded in `merges`. Run it in the transaction that links the
 * account. A database failure is a defect.
 */
export const mergeInto = Effect.fnUntraced(function* (
  from: PlayerId,
  into: PlayerId,
  account: MinecraftId,
  now: number,
) {
  const sql = yield* SqlClient.SqlClient;
  const ledgerOf = SqlSchema.findOne({
    Request: Schema.String,
    Result: Count,
    execute: (player) => sql`SELECT count(*) AS n FROM ledger_entries WHERE player_id = ${player}`,
  });
  if ((yield* ledgerOf(from)).n > 0) {
    // Only a Minecraft account earns Leaf, so this is not met; if it were, nothing is moved for it.
    yield* Effect.logWarning("A player with Leaf of their own was not taken into another", { from, into });
    return { status: "kept_apart" } satisfies Merged;
  }
  if (yield* seatedEither(sql, from, into)) {
    yield* Effect.annotateLogs(Effect.logWarning(`A player was not taken into another yet: ${LIVE_TABLE}`), {
      from,
      into,
    });
    return { status: "waits", why: LIVE_TABLE } satisfies Merged;
  }

  // Each Works yard as it stands, read before the rows move: the home follows the yard kept (`moveHome`).
  const works = yield* sql<{
    player: string;
    rev: number;
    placed: number;
    state: string;
  }>`SELECT player_id AS player, rev, placed, state FROM play_state WHERE game = 'works' AND player_id IN ${sql.in([from, into])}`;
  const fromPlaced = works.some((w) => w.player === from && landsNamed(w.state).length > 0);
  const games = yield* moveGames(sql, from, into, now);
  // Where both had a yard, the one kept counts a placing past either's, so that no page open on either stands on it
  // unasked (`on`), and its revision passes both, as `moveGames` does for `from`'s, so that no copy held of it is taken.
  const most = Math.max(0, ...works.map((w) => w.placed));
  if (works.length === 2 && most > 0) {
    const past = Math.max(...works.map((w) => w.rev)) + 1;
    yield* sql`
      UPDATE play_state SET placed = ${most + 1}, rev = ${past}, due_at = ${now},
        stood = CASE WHEN stood IS rev THEN ${past} ELSE stood END
      WHERE player_id = ${into} AND game = 'works'
    `;
  }
  yield* addUp(sql, from, into, now);
  yield* moveLikes(sql, from, into);
  yield* moveHistory(sql, from, into);
  yield* moveSittings(sql, from, into);
  yield* moveItems(sql, from, into);
  yield* sql`UPDATE works_offices SET player_id = ${into}, rev = rev + 1 WHERE player_id = ${from}`;
  yield* moveCompanies(sql, from, into);
  yield* moveSigns(sql, from, into);
  yield* moveHome(sql, from, into, fromPlaced && games["works"] !== "older");
  yield* moveOutposts(sql, from, into, games["works"] === "moved" || games["works"] === "newer");
  yield* moveStood(sql, from, into, games["works"] === "moved" || games["works"] === "newer");
  yield* moveFounder(sql, from, into);
  yield* moveRefund(sql, from, into);
  // One receipt per original payment. The new holder can still see each untold refund.
  yield* sql`UPDATE works_sky_refunds SET player_id = ${into} WHERE player_id = ${from}`;
  // Owed the clerk's refund and not yet paid it (migration 87): the yard that knew the clerk is `into`'s now.
  yield* sql`INSERT OR IGNORE INTO works_clerk_owed (player_id) SELECT ${into} FROM works_clerk_owed WHERE player_id = ${from}`;
  yield* sql`DELETE FROM works_clerk_owed WHERE player_id = ${from}`;
  yield* sql`
    INSERT INTO merges (from_id, into_id, account, moved, merged_at)
    VALUES (${from}, ${into}, ${account}, ${JSON.stringify({ games })}, ${now})
  `;
  return { status: "merged", games } satisfies Merged;
}, Effect.orDie);

const gamesOf = (sql: SqlClient.SqlClient, player: PlayerId) =>
  SqlSchema.findAll({
    Request: Schema.String,
    Result: Game,
    execute: (id) => sql`SELECT game, rev, updated_at AS updatedAt FROM play_state WHERE player_id = ${id}`,
  })(player);

/** Each game's state: moved over, or, where both have one, the newer kept and the other put in save history. */
const moveGames = (sql: SqlClient.SqlClient, from: PlayerId, into: PlayerId, now: number) =>
  Effect.gen(function* () {
    const games: Record<string, GameMoved> = {};
    const theirs = new Map((yield* gamesOf(sql, into)).map((g) => [g.game, g]));
    for (const { game, rev, updatedAt } of yield* gamesOf(sql, from)) {
      const theirsOf = theirs.get(game);
      const other = theirsOf?.updatedAt;
      const keepFrom = other === undefined || updatedAt > other;
      games[game] = other === undefined ? "moved" : keepFrom ? "newer" : "older";
      if (other !== undefined) {
        yield* dropGame(sql, keepFrom ? into : from, game, into, now);
      }
      if (keepFrom) {
        // The postcard goes with the state it was made from; the state is made due, so Leaf writes it again.
        // Its revision passes both players' so that no copy of either, kept anywhere, is taken for it. Where
        // it stands moves with it as it stood: worked out from it (`stood`) at the new revision if it was at
        // the old, and still to be worked out again if it was not.
        const next = Math.max(rev, theirsOf?.rev ?? 0) + 1;
        yield* sql`DELETE FROM play_postcards WHERE player_id = ${from} AND game = ${game}`;
        yield* sql`
          UPDATE play_state SET player_id = ${into}, rev = ${next}, due_at = ${now},
            stood = CASE WHEN stood IS rev THEN ${next} ELSE stood END
          WHERE player_id = ${from} AND game = ${game}
        `;
        for (const table of ["play_commands", "play_kept", "standings"]) {
          yield* sql`UPDATE ${sql(table)} SET player_id = ${into} WHERE player_id = ${from} AND game = ${game}`;
        }
      }
    }
    return games;
  });

/**
 * A home site of the world (`world_homes`) follows the Works yard kept (`moveGames`): where that is `from`'s and stands on
 * a land of its own (`fromsYard`), that land is `from`'s home's, so `into` holds `from`'s home and its own is freed. Else
 * `into` keeps its own, and holding none takes `from`'s; a yard kept that was never placed is placed by its next claim.
 */
const moveHome = (sql: SqlClient.SqlClient, from: PlayerId, into: PlayerId, fromsYard: boolean) =>
  Effect.gen(function* () {
    const [kept, freed] = fromsYard ? [from, into] : [into, from];
    yield* sql`DELETE FROM world_homes WHERE player_id = ${freed} AND EXISTS (SELECT 1 FROM world_homes WHERE player_id = ${kept})`;
    yield* sql`UPDATE world_homes SET player_id = ${into} WHERE player_id = ${from}`;
  });

/**
 * Outposts held (`world_outposts`) are the Works yard's that holds them: the yard kept (`moveGames`, `from`'s where
 * `fromsYard`) keeps its gates, held by `into` from now on; the other's are freed with it, for that yard is kept only in
 * save history.
 */
const moveOutposts = (sql: SqlClient.SqlClient, from: PlayerId, into: PlayerId, fromsYard: boolean) =>
  Effect.gen(function* () {
    yield* sql`DELETE FROM world_outposts WHERE player_id = ${fromsYard ? into : from}`;
    yield* sql`UPDATE world_outposts SET player_id = ${into} WHERE player_id = ${from}`;
  });

/** Where a Works yard has stood (`world_stood`) is the yard's, as its outposts are (`moveOutposts`). */
const moveStood = (sql: SqlClient.SqlClient, from: PlayerId, into: PlayerId, fromsYard: boolean) =>
  Effect.gen(function* () {
    yield* sql`DELETE FROM world_stood WHERE player_id = ${fromsYard ? into : from}`;
    yield* sql`UPDATE world_stood SET player_id = ${into} WHERE player_id = ${from}`;
  });

/**
 * The founder gift ledger (`works_founders`): `from`'s row becomes `into`'s, the earlier of the two times, told if
 * either was, and the gift's key one already paid where either is (else `from`'s), so the one player is paid once.
 */
const moveFounder = (sql: SqlClient.SqlClient, from: PlayerId, into: PlayerId) =>
  Effect.gen(function* () {
    yield* sql`
      INSERT INTO works_founders (player_id, at, told_at, gift_key)
      SELECT ${into}, at, told_at, gift_key FROM works_founders WHERE player_id = ${from}
      ON CONFLICT (player_id) DO UPDATE SET
        at = min(at, excluded.at),
        told_at = coalesce(told_at, excluded.told_at),
        gift_key = CASE WHEN EXISTS (SELECT 1 FROM coin_entries WHERE key = works_founders.gift_key)
          THEN gift_key ELSE excluded.gift_key END
    `;
    yield* sql`DELETE FROM works_founders WHERE player_id = ${from}`;
  });

/**
 * A land, felling, outpost or clerk refund settled (`works_land_refunds`, `works_flat_land_refunds`, `works_fell_refunds`,
 * `works_clerk_refunds`, `works_outpost_refunds`) follows the yard: `from`'s row becomes `into`'s,
 * its Coins added to any `into` was paid, told if either was, so the one player is never worked out and paid again for
 * the same land.
 */
const moveRefund = (sql: SqlClient.SqlClient, from: PlayerId, into: PlayerId) =>
  Effect.forEach(
    [
      "works_land_refunds",
      "works_flat_land_refunds",
      "works_room_refunds",
      "works_fell_refunds",
      "works_clerk_refunds",
      "works_outpost_refunds",
    ] as const,
    (table) =>
      Effect.gen(function* () {
        yield* sql`
          INSERT INTO ${sql(table)} (player_id, coins, at, told_at)
          SELECT ${into}, coins, at, told_at FROM ${sql(table)} WHERE player_id = ${from}
          ON CONFLICT (player_id) DO UPDATE SET
            coins = coins + excluded.coins,
            at = min(at, excluded.at),
            told_at = coalesce(told_at, excluded.told_at)
        `;
        yield* sql`DELETE FROM ${sql(table)} WHERE player_id = ${from}`;
      }),
    { discard: true },
  );

/**
 * Coins, counters, time and awards add up. Coins move as Coins always do, by entries (they are
 * append-only): one out of `from`, one into `into`, each named for this merge, earned by neither.
 * `from`'s Coins account opens `into`'s, so the welcome `from` had is not given twice.
 */
const addUp = (sql: SqlClient.SqlClient, from: PlayerId, into: PlayerId, now: number) =>
  Effect.gen(function* () {
    const held = yield* SqlSchema.findAll({
      Request: Schema.String,
      Result: Schema.Struct({ balance: Schema.Int }),
      execute: (id) => sql`SELECT balance FROM coins WHERE player_id = ${id}`,
    })(from);
    if (held.length > 0) {
      yield* sql`INSERT OR IGNORE INTO coins (player_id, balance) VALUES (${into}, 0)`;
    }
    for (const { balance } of held.filter((h) => h.balance > 0)) {
      yield* sql`
        INSERT INTO coin_entries (player_id, amount, reason, game, key, at, earned) VALUES
          (${from}, ${-balance}, 'moved', NULL, ${`moved:${from}:out`}, ${now}, 0),
          (${into}, ${balance}, 'moved', NULL, ${`moved:${from}:in`}, ${now}, 0)
      `;
    }
    yield* sql`
      INSERT INTO time_in (player_id, game, played_ms, afk_ms)
      SELECT ${into}, game, played_ms, afk_ms FROM time_in WHERE player_id = ${from}
      ON CONFLICT (player_id, game) DO UPDATE
      SET played_ms = played_ms + excluded.played_ms, afk_ms = afk_ms + excluded.afk_ms
    `;
    yield* sql`
      INSERT INTO tallies (player_id, stat, n, week, week_n, at)
      SELECT ${into}, stat, n, week, week_n, at FROM tallies WHERE player_id = ${from}
      ON CONFLICT (player_id, stat) DO UPDATE SET
        n = n + excluded.n,
        week_n = CASE
          WHEN week = excluded.week THEN week_n + excluded.week_n
          WHEN excluded.week > week THEN excluded.week_n
          ELSE week_n
        END,
        week = max(week, excluded.week),
        at = max(at, excluded.at)
    `;
    yield* sql`
      INSERT INTO awards (player_id, id, at) SELECT ${into}, id, at FROM awards WHERE player_id = ${from}
      ON CONFLICT (player_id, id) DO UPDATE SET at = min(at, excluded.at)
    `;
    // Keep an explicit choice (including None) from either player, preferring the account being kept.
    yield* sql`
      INSERT INTO title_choices (player_id, id) SELECT ${into}, id FROM title_choices WHERE player_id = ${from}
      ON CONFLICT (player_id) DO NOTHING
    `;
    yield* sql`DELETE FROM title_choices WHERE player_id = ${from}`;
    for (const table of ["time_in", "tallies", "awards"]) {
      yield* sql`DELETE FROM ${sql(table)} WHERE player_id = ${from}`;
    }
  });

/**
 * Likes and stays move to the one player, except any they would make of their own camp. Where
 * somebody has one with both, they are made one: the like or unlike given last stands, and a stay
 * runs from the first to the last of both.
 */
const moveLikes = (sql: SqlClient.SqlClient, from: PlayerId, into: PlayerId) =>
  Effect.gen(function* () {
    for (const [who, owner, other] of [
      ["liker_id", "owner_id", "owner_id"],
      ["owner_id", "liker_id", "liker_id"],
    ] as const) {
      yield* sql`
        INSERT INTO camp_likes (${sql(who)}, ${sql(owner)}, first_at, at, liked)
        SELECT ${into}, ${sql(other)}, first_at, at, liked FROM camp_likes
        WHERE ${sql(who)} = ${from} AND ${sql(owner)} != ${into}
        ON CONFLICT (liker_id, owner_id) DO UPDATE SET
          first_at = min(first_at, excluded.first_at),
          at = max(at, excluded.at),
          liked = CASE WHEN excluded.at > at THEN excluded.liked ELSE liked END
      `;
    }
    for (const [who, owner, other] of [
      ["visitor_id", "owner_id", "owner_id"],
      ["owner_id", "visitor_id", "visitor_id"],
    ] as const) {
      yield* sql`
        INSERT INTO camp_visits (${sql(who)}, ${sql(owner)}, first_at, last_at)
        SELECT ${into}, ${sql(other)}, first_at, last_at FROM camp_visits
        WHERE ${sql(who)} = ${from} AND ${sql(owner)} != ${into}
        ON CONFLICT (visitor_id, owner_id) DO UPDATE SET
          first_at = min(first_at, excluded.first_at), last_at = max(last_at, excluded.last_at)
      `;
    }
    yield* sql`DELETE FROM camp_likes WHERE liker_id = ${from} OR owner_id = ${from}`;
    yield* sql`DELETE FROM camp_visits WHERE visitor_id = ${from} OR owner_id = ${from}`;
  });

/**
 * What players see of their past moves: their events, banners, and their Leaf sessions. Their
 * visits and the day's commands stay as they were, the staff's record of who did what where.
 * `into`'s name, its account's, stays.
 */
const moveHistory = (sql: SqlClient.SqlClient, from: PlayerId, into: PlayerId) =>
  Effect.gen(function* () {
    for (const table of ["events", "banner_people", "banner_called", "sign_ins"]) {
      yield* sql`UPDATE ${sql(table)} SET player_id = ${into} WHERE player_id = ${from}`;
    }
    // Somebody at `from`'s camp is at `into`'s, where that camp now is.
    yield* sql`UPDATE visits SET camp_owner = ${into} WHERE camp_owner = ${from}`;
    yield* sql`UPDATE last_visits SET camp_owner = ${into} WHERE camp_owner = ${from}`;
    yield* sql`DELETE FROM player_names WHERE player_id = ${from}`;
  });

/** Drops `player`'s state of `game`, keeping it in `keeper`'s save history so staff can bring it back. */
const dropGame = (sql: SqlClient.SqlClient, player: PlayerId, game: string, keeper: PlayerId, now: number) =>
  Effect.gen(function* () {
    yield* sql`
      INSERT INTO save_history (player_id, slot, kind, version, data, saved_at, kept_at)
      SELECT ${keeper}, ${`play:${game}`}, 'earlier', rev, state, updated_at, ${now} FROM play_state
      WHERE player_id = ${player} AND game = ${game}
    `;
    for (const table of ["play_postcards", "play_commands", "play_kept", "standings"]) {
      yield* sql`DELETE FROM ${sql(table)} WHERE player_id = ${player} AND game = ${game}`;
    }
    yield* sql`DELETE FROM play_state WHERE player_id = ${player} AND game = ${game}`;
  });

/**
 * Items held move, charges adding up where both hold one; the purchases counted stay `into`'s, whose ledger keys they
 * number. What `from` wore is taken off: `into` wears it again from its bag, and nothing worn is read stale from memory.
 */
const moveItems = (sql: SqlClient.SqlClient, from: PlayerId, into: PlayerId) =>
  Effect.gen(function* () {
    yield* sql`
      INSERT INTO item_holdings (player_id, item_id, count, bought, at)
      SELECT ${into}, item_id, count, 0, at FROM item_holdings WHERE player_id = ${from}
      ON CONFLICT (player_id, item_id) DO UPDATE SET count = count + excluded.count, at = max(at, excluded.at)
    `;
    yield* sql`DELETE FROM item_holdings WHERE player_id = ${from}`;
    yield* sql`DELETE FROM item_worn WHERE player_id = ${from}`;
  });
