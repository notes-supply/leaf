import { raidKeyForName, type ReportedActivity } from "@sequoia-leaf/core";
import { Effect, Schema } from "effect";
import type { HttpClient } from "effect/http";

import { type FeedConfig, type FeedError, readFeedWindow } from "../feeds.ts";
import { IsoTime, MinecraftUuid } from "../wire.ts";

const RaidCredit = Schema.Struct({
  completion_id: Schema.Int,
  completed_at: IsoTime,
  raid_name: Schema.NonEmptyString,
  season_rating: Schema.Int,
  player_uuid: MinecraftUuid,
});

const WarCredit = Schema.Struct({
  war_submission_id: Schema.Int,
  completed_at: IsoTime,
  territory: Schema.NonEmptyString,
  season_rating: Schema.Int,
  war_points: Schema.NullOr(Schema.Finite),
  in_claim: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
  player_uuid: MinecraftUuid,
});

const CreditFeed = Schema.Struct({ raids: Schema.Array(RaidCredit), wars: Schema.Array(WarCredit) });

export const readCredits = (
  config: FeedConfig,
  from: number,
  to: number,
): Effect.Effect<ReportedActivity[], FeedError, HttpClient.HttpClient> =>
  readFeedWindow("credits", config, "/internal/player-credits", CreditFeed, from, to).pipe(
    Effect.map(({ raids, wars }) => raids.map(raidActivity).concat(wars.flatMap(warActivity))),
  );

function raidActivity(row: typeof RaidCredit.Type): ReportedActivity {
  return {
    kind: "raid",
    sourceKey: `raid:${row.completion_id}:${row.player_uuid}`,
    account: row.player_uuid,
    occurredAt: row.completed_at,
    seasonRating: row.season_rating,
    raid: raidKeyForName(row.raid_name),
    raidName: row.raid_name,
  };
}

function warActivity(row: typeof WarCredit.Type): ReportedActivity[] {
  if (row.war_points === null) {
    return [];
  }
  const war = {
    kind: "war",
    sourceKey: `war:${row.war_submission_id}:${row.player_uuid}`,
    account: row.player_uuid,
    occurredAt: row.completed_at,
    seasonRating: row.season_rating,
    territory: row.territory,
    warPoints: row.war_points,
  } as const;
  return [row.in_claim === undefined || row.in_claim === null ? war : { ...war, inClaim: row.in_claim }];
}
