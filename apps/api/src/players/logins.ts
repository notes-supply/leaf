import { type MinecraftId, ownPlayer, parseMinecraftId, type PlayerId } from "@sequoia-leaf/core";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { DiscordId, MinecraftUuid, PlayerUuid } from "../wire.ts";

const BATCH = 500;

const AccountRow = Schema.Struct({ account: MinecraftUuid, playerId: PlayerUuid });
const Ids = Schema.Array(Schema.String);

const chunks = <T>(items: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / BATCH) }, (_, k) => items.slice(k * BATCH, (k + 1) * BATCH));

export class Logins extends Context.Service<
  Logins,
  {
    readonly player: (account: MinecraftId) => Effect.Effect<PlayerId>;
    readonly players: (accounts: readonly MinecraftId[]) => Effect.Effect<ReadonlyMap<MinecraftId, PlayerId>>;
    readonly minecraftOf: (players: readonly PlayerId[]) => Effect.Effect<ReadonlyMap<PlayerId, MinecraftId>>;
    readonly discordPlayer: (discord: DiscordId) => Effect.Effect<Option.Option<PlayerId>>;
    readonly linkDiscord: (discord: DiscordId, player: PlayerId, now: number) => Effect.Effect<void>;
    readonly linkMinecraft: (account: MinecraftId, player: PlayerId, now: number) => Effect.Effect<void>;
    readonly notOwnAccount: (player: PlayerId, now: number, madeForDiscord: boolean) => Effect.Effect<void>;
    readonly claimedByOther: (player: PlayerId, discord: DiscordId) => Effect.Effect<boolean>;
    readonly discordOnly: (player: PlayerId) => Effect.Effect<boolean>;
  }
>()("leaf/Logins") {
  static readonly layer = Layer.effect(
    Logins,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const linkedAccounts = SqlSchema.findAll({
        Request: Ids,
        Result: AccountRow,
        execute: (accounts) => sql`
          SELECT external_id AS account, player_id AS playerId FROM logins
          WHERE kind = 'minecraft' AND ${sql.in("external_id", accounts)}
        `,
      });
      const linkedTo = SqlSchema.findAll({
        Request: Ids,
        Result: AccountRow,
        execute: (players) => sql`
          SELECT player_id AS playerId, external_id AS account FROM logins AS l
          WHERE kind = 'minecraft' AND ${sql.in("player_id", players)}
            AND NOT EXISTS (
              SELECT 1 FROM logins AS n
              WHERE n.kind = 'minecraft' AND n.player_id = l.player_id
                AND (n.linked_at > l.linked_at OR (n.linked_at = l.linked_at AND n.external_id > l.external_id))
            )
        `,
      });
      const leafIds = SqlSchema.findAll({
        Request: Ids,
        Result: Schema.Struct({ playerId: PlayerUuid }),
        execute: (players) => sql`SELECT player_id AS playerId FROM leaf_ids WHERE ${sql.in("player_id", players)}`,
      });
      const discordRow = SqlSchema.findOneOption({
        Request: DiscordId,
        Result: Schema.Struct({ playerId: PlayerUuid }),
        execute: (discord) =>
          sql`SELECT player_id AS playerId FROM logins WHERE kind = 'discord' AND external_id = ${discord}`,
      });

      const players = (accounts: readonly MinecraftId[]) =>
        Effect.map(Effect.forEach(chunks([...new Set(accounts)]), linkedAccounts), (rows) => {
          const found = new Map<MinecraftId, PlayerId>(accounts.map((account) => [account, ownPlayer(account)]));
          for (const row of rows.flat()) found.set(row.account, row.playerId);
          return found;
        }).pipe(Effect.orDie);

      const minecraftOf = (wanted: readonly PlayerId[]) =>
        Effect.gen(function* () {
          const unique = chunks([...new Set(wanted)]);
          const linked = (yield* Effect.forEach(unique, linkedTo)).flat();
          const notOwn = new Set((yield* Effect.forEach(unique, leafIds)).flat().map((row) => row.playerId));
          const accounts = new Map<PlayerId, MinecraftId>();
          for (const player of wanted) {
            const own = notOwn.has(player) ? undefined : parseMinecraftId(player);
            if (own !== undefined) accounts.set(player, own);
          }
          for (const row of linked) accounts.set(row.playerId, row.account);
          return accounts;
        }).pipe(Effect.orDie);

      return Logins.of({
        player: (account) => Effect.map(players([account]), (found) => found.get(account) ?? ownPlayer(account)),
        players,
        minecraftOf,
        discordPlayer: (discord) =>
          Effect.map(
            discordRow(discord),
            Option.map((row) => row.playerId),
          ).pipe(Effect.orDie),
        ...writes(sql),
      });
    }),
  );
}

const writes = (
  sql: SqlClient.SqlClient,
): Pick<Logins["Service"], "linkDiscord" | "linkMinecraft" | "notOwnAccount" | "claimedByOther" | "discordOnly"> => ({
  linkDiscord: (discord, player, now) =>
    sql`
        INSERT INTO logins (kind, external_id, player_id, linked_at)
        VALUES ('discord', ${discord}, ${player}, ${now})
        ON CONFLICT (kind, external_id) DO UPDATE
        SET player_id = excluded.player_id, linked_at = excluded.linked_at
        WHERE player_id IS NOT excluded.player_id
      `.pipe(Effect.asVoid, Effect.orDie),
  linkMinecraft: (account, player, now) =>
    sql`
        INSERT INTO logins (kind, external_id, player_id, linked_at)
        VALUES ('minecraft', ${account}, ${player}, ${now})
        ON CONFLICT (kind, external_id) DO UPDATE
        SET player_id = excluded.player_id, linked_at = excluded.linked_at
        WHERE player_id IS NOT excluded.player_id
      `.pipe(Effect.asVoid, Effect.orDie),
  notOwnAccount: (player, now, madeForDiscord) =>
    sql`
      INSERT OR IGNORE INTO leaf_ids (player_id, made_at, for_discord) VALUES (${player}, ${now}, ${madeForDiscord ? 1 : 0})
    `.pipe(Effect.asVoid, Effect.orDie),
  claimedByOther: (player, discord) =>
    Effect.map(
      sql`
          SELECT 1 AS n FROM logins WHERE kind = 'discord' AND player_id = ${player} AND external_id != ${discord}
        `,
      (rows) => rows.length > 0,
    ).pipe(Effect.orDie),
  discordOnly: (player) =>
    Effect.map(
      sql`
          SELECT 1 AS n FROM leaf_ids AS m
          WHERE m.player_id = ${player} AND m.for_discord = 1
            AND NOT EXISTS (SELECT 1 FROM logins AS l WHERE l.kind = 'minecraft' AND l.player_id = m.player_id)
        `,
      (rows) => rows.length > 0,
    ).pipe(Effect.orDie),
});
