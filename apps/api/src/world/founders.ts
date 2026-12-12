/**
 * The Works' founders (`works_founders`, migration 67): members whose yard of before the world was laid again on it. Each
 * is paid a gift once, the first time their page asks for the world after: Coins as many as the cheapest plot their yard
 * can buy next costs then (`founderCoins`), keyed by the player so it is never paid twice; Coins only, never Leaf. Their
 * page says so once (`gift`), until they press its button (`told`). The mark on their gate and trap is read with the
 * claims (`claims.ts`).
 */
import type { PlayerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { Clock, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Coins } from "../play/coins.ts";
import { GAMES } from "../play/games.ts";
import { PlayStore } from "../play/store.ts";
import { landsOf } from "./land.ts";

/** What the Coins entry of a founder's gift says. */
export const FOUNDER_GIFT = "A founder's gift";

/** The key of a founder's gift as their row first has it (`gift_key`): one a player, so it is paid once. */
export const giftKey = (player: PlayerId): string => `works:founder:${player}`;

const Founder = Schema.Struct({ key: Schema.String, paid: Schema.NullOr(Schema.Int), told: Schema.BooleanFromBit });

/**
 * A founder's gift, paid now if it has not been (from their yard as stored); and, until their page has said it, its Coins
 * for the page to say (`{ gift }`). Nothing for a player who is not a founder, nor for one whose yard does not read yet
 * (paid at a later ask).
 */
export const founderGift = (player: PlayerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const founder = yield* SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Founder,
      execute: (id) => sql`
        SELECT gift_key AS key, (SELECT amount FROM coin_entries WHERE key = gift_key) AS paid, told_at IS NOT NULL AS told
        FROM works_founders WHERE player_id = ${id}
      `,
    })(player).pipe(Effect.orDie);
    if (Option.isNone(founder) || founder.value.told) return {};
    const { key, paid } = founder.value;
    if (paid !== null) return { gift: { coins: paid } };
    const store = yield* PlayStore;
    const stored = yield* store.read(player, GAMES.works.id);
    if (Option.isNone(stored)) return {};
    const text = stored.value.state;
    const yard = F.decode(text, landsOf(text, yield* store.lands(F.landsNamed(text))));
    if (yard === null) return {};
    const coins = yield* Coins;
    const amount = F.founderCoins(yard);
    const now = yield* Clock.currentTimeMillis;
    // Two asks at once both find it unpaid: the key lets one entry in, and both say the Coins it pays.
    yield* coins.post(player, { amount, reason: FOUNDER_GIFT, game: GAMES.works.id, key, free: true }, now);
    return { gift: { coins: amount } };
  });

/** The founder's page has said their gift: not said again. Whether there was one to say. */
export const founderTold = (player: PlayerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const now = yield* Clock.currentTimeMillis;
    const rows = yield* sql`
      UPDATE works_founders SET told_at = ${now}
      WHERE player_id = ${player} AND told_at IS NULL AND EXISTS (SELECT 1 FROM coin_entries WHERE key = gift_key)
      RETURNING player_id
    `.pipe(Effect.orDie);
    return { told: rows.length > 0 };
  });
