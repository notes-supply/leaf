import { type MinecraftId, parseMinecraftId, parsePlayerId, type PlayerId } from "@sequoia-leaf/core";
import { Effect, Schema, SchemaIssue, SchemaTransformation } from "effect";

export const PlayerUuid = Schema.String.pipe(
  Schema.decodeTo(
    Schema.declare((input): input is PlayerId => typeof input === "string" && parsePlayerId(input) === input),
    SchemaTransformation.transformEffect<PlayerId, string>({
      decode: (text, options) => {
        const id = parsePlayerId(text);
        return id === undefined
          ? Effect.fail(new SchemaIssue.InvalidValue({ expected: "a UUID" }, text, options))
          : Effect.succeed(id);
      },
      encode: (id) => Effect.succeed(id),
    }),
  ),
);

export const MinecraftUuid = Schema.String.pipe(
  Schema.decodeTo(
    Schema.declare((input): input is MinecraftId => typeof input === "string" && parseMinecraftId(input) === input),
    SchemaTransformation.transformEffect<MinecraftId, string>({
      decode: (text, options) => {
        const id = parseMinecraftId(text);
        return id === undefined
          ? Effect.fail(new SchemaIssue.InvalidValue({ expected: "a UUID" }, text, options))
          : Effect.succeed(id);
      },
      encode: (id) => Effect.succeed(id),
    }),
  ),
);

export const IsoTime = Schema.String.pipe(
  Schema.decodeTo(
    Schema.Number,
    SchemaTransformation.transformEffect<number, string>({
      decode: (text, options) => {
        const at = Date.parse(text);
        return Number.isNaN(at)
          ? Effect.fail(new SchemaIssue.InvalidValue({ expected: "an ISO 8601 time" }, text, options))
          : Effect.succeed(at);
      },
      encode: (at) => Effect.succeed(new Date(at).toISOString()),
    }),
  ),
);

export const DiscordId = Schema.String.check(Schema.isPattern(/^[0-9]{5,25}$/)).pipe(Schema.brand("DiscordId"));
export type DiscordId = typeof DiscordId.Type;
