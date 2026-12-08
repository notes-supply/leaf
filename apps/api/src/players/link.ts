import { type MinecraftId, type PlayerId, playerId } from "@sequoia-leaf/core";
import { Effect, Option } from "effect";
import { SecureRandom } from "effect/crypto";
import { SqlClient } from "effect/sql";

import type { DiscordId } from "../wire.ts";
import { Logins } from "./logins.ts";
import { mergeInto } from "./merge.ts";

const newPlayerId = Effect.gen(function* () {
  const bytes = yield* (yield* SecureRandom.SecureRandom).randomBytes(16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return playerId(`${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`);
});

const newPlayer = (discord: DiscordId, name: string, now: number) =>
  Effect.gen(function* () {
    const logins = yield* Logins;
    const player = yield* newPlayerId;
    yield* logins.notOwnAccount(player, now, true);
    yield* logins.linkDiscord(discord, player, now);
    yield* nameDiscordPlayer(player, name, now);
    return player;
  });

const nameDiscordPlayer = (player: PlayerId, name: string, now: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO player_names (player_id, username, updated_at, asked_at) VALUES (${player}, ${name}, ${now}, ${now})
      ON CONFLICT (player_id) DO UPDATE
      SET username = excluded.username, updated_at = excluded.updated_at, asked_at = excluded.asked_at
    `.pipe(Effect.orDie);
  });

export const discordPlayer = Effect.fnUntraced(function* (discord: DiscordId, name: string, now: number) {
  const logins = yield* Logins;
  const known = yield* logins.discordPlayer(discord);
  if (Option.isNone(known)) {
    return yield* newPlayer(discord, name, now);
  }
  if (yield* logins.discordOnly(known.value)) {
    yield* nameDiscordPlayer(known.value, name, now);
  }
  return known.value;
});

export const accountPlayer = Effect.fnUntraced(function* (
  discord: DiscordId,
  account: MinecraftId,
  name: string,
  now: number,
) {
  const logins = yield* Logins;
  const ofAccount = yield* logins.player(account);
  const ofDiscord = Option.getOrUndefined(yield* logins.discordPlayer(discord));
  if (ofDiscord === ofAccount) {
    return ofAccount;
  }
  if (yield* logins.claimedByOther(ofAccount, discord)) {
    const player = ofDiscord ?? (yield* newPlayer(discord, name, now));
    yield* logins.linkMinecraft(account, player, now);
    if (ofAccount === playerId(account)) {
      yield* logins.notOwnAccount(ofAccount, now, false);
    }
    return player;
  }
  if (ofDiscord !== undefined && (yield* logins.discordOnly(ofDiscord))) {
    if ((yield* mergeInto(ofDiscord, ofAccount, account, now)).status === "waits") return ofAccount;
  }
  yield* logins.linkDiscord(discord, ofAccount, now);
  return ofAccount;
});
