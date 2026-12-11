/**
 * What Leaf's Discord commands share (`pulls.ts`, `critters.ts`): an interaction as Discord sends it, who sent it and
 * the player they play as, answering it (at once, put off, or to the player alone), and how often a player may ask.
 */
import { Clock, Duration, Effect, Option, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { HttpClient, HttpClientRequest } from "effect/http";
import { SqlClient } from "effect/sql";

import { Allowances } from "../allowance.ts";
import { Identities, type Standing } from "../auth/session.ts";
import { DISCORD_API } from "../config.ts";
import type { Playing } from "../play/service.ts";
import { discordPlayer } from "../players/link.ts";
import { Logins } from "../players/logins.ts";
import { DiscordId } from "../wire.ts";

export const EPHEMERAL = 64;
export const COMPONENTS_V2 = 1 << 15;
/** How long an answer may take before it is put off: Discord takes the first answer within 3 s. */
export const ANSWER_WITHIN = Duration.millis(2200);

// ---------- what is asked ----------

const User = Schema.Struct({
  id: Schema.String,
  username: Schema.optional(Schema.String),
  global_name: Schema.optional(Schema.NullOr(Schema.String)),
});
const Said = Schema.Struct({
  name: Schema.String,
  value: Schema.optional(Schema.Union([Schema.String, Schema.Number, Schema.Boolean])),
  focused: Schema.optional(Schema.Boolean),
});
/** A modal's text box as it comes back, in a row or a label. */
const Typed = Schema.Struct({ custom_id: Schema.optional(Schema.String), value: Schema.optional(Schema.String) });
const Asked = Schema.Struct({
  id: Schema.String,
  application_id: Schema.String,
  token: Schema.String,
  type: Schema.Number,
  member: Schema.optional(Schema.Struct({ user: User })),
  user: Schema.optional(User),
  channel_id: Schema.optional(Schema.String),
  guild_id: Schema.optional(Schema.String),
  message: Schema.optional(Schema.Struct({ id: Schema.String, flags: Schema.optional(Schema.Number) })),
  data: Schema.optional(
    Schema.Struct({
      name: Schema.optional(Schema.String),
      custom_id: Schema.optional(Schema.String),
      options: Schema.optional(Schema.Array(Said)),
      values: Schema.optional(Schema.Array(Schema.String)),
      /** Users a command names, and in a server those of them who are its members, with what they may do in the channel. */
      resolved: Schema.optional(
        Schema.Struct({
          users: Schema.optional(Schema.Record(Schema.String, User)),
          members: Schema.optional(
            Schema.Record(Schema.String, Schema.Struct({ permissions: Schema.optional(Schema.String) })),
          ),
        }),
      ),
      components: Schema.optional(
        Schema.Array(
          Schema.Struct({
            components: Schema.optional(Schema.Array(Typed)),
            component: Schema.optional(Typed),
          }),
        ),
      ),
    }),
  ),
});
export type Asked = typeof Asked.Type;
export const readAsked = Schema.decodeUnknownOption(Asked);

export const userOf = (asked: Asked) => asked.member?.user ?? asked.user;
export const nameOf = (user: NonNullable<ReturnType<typeof userOf>>): string =>
  user.global_name ?? user.username ?? "Someone";
/** A slash command's option, as it was given. */
export const optionOf = (asked: Asked, name: string) => asked.data?.options?.find((o) => o.name === name)?.value;
/** Whether the message a button was pressed on was seen by its player alone. */
export const pressedAlone = (asked: Asked): boolean => ((asked.message?.flags ?? 0) & EPHEMERAL) !== 0;
/** What was typed in a modal's box. */
export const typedIn = (asked: Asked, box: string): string | undefined =>
  asked.data?.components
    ?.flatMap((row) => [...(row.components ?? []), ...(row.component ? [row.component] : [])])
    .find((typed) => typed.custom_id === box)?.value;

/** A message with a file: its JSON beside it, as Discord takes both in one request. */
export function withFile(
  payload: unknown,
  file: { readonly name: string; readonly type: string; readonly bytes: Uint8Array } | null,
) {
  const form = new FormData();
  form.append("payload_json", JSON.stringify(payload));
  if (file !== null) form.append("files[0]", new Blob([file.bytes], { type: file.type }), file.name);
  return form;
}

/**
 * How often one player may ask, a minute: `take(perMinute, key, now)` is false past it. Read again whenever staff tune
 * the number.
 */
export function pace() {
  const held = { at: -1, by: new Allowances([], 0) };
  return (perMinute: number, key: string, now: number): boolean => {
    if (held.at !== perMinute) {
      held.at = perMinute;
      held.by = new Allowances([{ rate: perMinute / 60, burst: perMinute }], 10_000);
    }
    return perMinute > 0 && held.by.take(key, now, [1]);
  };
}

const GUEST: Standing = { guildRank: null, admin: false };
const callbackUrl = (asked: Asked) => `${DISCORD_API}/interactions/${asked.id}/${asked.token}/callback`;
export const webhook = (asked: Asked) => `${DISCORD_API}/webhooks/${asked.application_id}/${asked.token}`;

/** Answering Discord as Leaf's app, its failures logged as `discord_<what>_refused` or `_unsent`. */
export const answering = (what: string) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const identities = yield* Identities;
    const logins = yield* Logins;
    const sql = yield* SqlClient.SqlClient;
    const random = yield* SecureRandom.SecureRandom;

    const send = (request: HttpClientRequest.HttpClientRequest) =>
      client.execute(request).pipe(
        Effect.timeout(Duration.seconds(30)),
        Effect.flatMap((response) =>
          response.status < 300
            ? Effect.void
            : Effect.logInfo(`discord_${what}_refused`).pipe(
                Effect.annotateLogs({ status: response.status, url: request.url.replace(/\/[\w-]{40,}/, "/…") }),
              ),
        ),
        Effect.catch(() => Effect.logInfo(`discord_${what}_unsent`)),
      );
    const callback = (asked: Asked, body: unknown) =>
      send(HttpClientRequest.post(callbackUrl(asked)).pipe(HttpClientRequest.bodyJsonUnsafe(body)));
    const callbackWith = (asked: Asked, form: FormData) =>
      send(HttpClientRequest.post(callbackUrl(asked)).pipe(HttpClientRequest.bodyFormData(form)));
    const editOriginal = (asked: Asked, form: FormData) =>
      send(HttpClientRequest.patch(`${webhook(asked)}/messages/@original`).pipe(HttpClientRequest.bodyFormData(form)));
    const deleteOriginal = (asked: Asked) => send(HttpClientRequest.delete(`${webhook(asked)}/messages/@original`));
    /** A new message after an answer was put off, beside the one the interaction answered. */
    const followUp = (asked: Asked, form: FormData) =>
      send(HttpClientRequest.post(webhook(asked)).pipe(HttpClientRequest.bodyFormData(form)));
    const tellAlone = (asked: Asked, content: string) =>
      send(
        HttpClientRequest.post(webhook(asked)).pipe(
          HttpClientRequest.bodyJsonUnsafe({ content, flags: EPHEMERAL, allowed_mentions: { parse: [] } }),
        ),
      );

    /** The player a Discord account plays as, made a guest if Leaf has never seen them, as signing in on the site would. */
    const playerOf = (discord: DiscordId, name: string) =>
      Effect.gen(function* () {
        yield* identities.discordAccount(discord);
        const now = yield* Clock.currentTimeMillis;
        const player = yield* sql
          .withTransaction(discordPlayer(discord, name, now))
          .pipe(
            Effect.provideService(SecureRandom.SecureRandom, random),
            Effect.provideService(Logins, logins),
            Effect.provideService(SqlClient.SqlClient, sql),
            Effect.orDie,
          );
        const minecraft = (yield* logins.minecraftOf([player])).get(player);
        const { guildRank, admin } = minecraft === undefined ? GUEST : yield* identities.standing(minecraft, discord);
        return { playerId: player, guest: guildRank === null && !admin } satisfies Playing;
      });

    /** The player another Discord user plays as, if Leaf knows one: never made for them, as `playerOf` would. */
    const playerFound = (discord: DiscordId) =>
      Effect.gen(function* () {
        const known = yield* logins.discordPlayer(discord);
        if (Option.isSome(known)) return known;
        const linked = yield* identities.discordAccount(discord);
        return linked === null
          ? Option.none()
          : Option.fromNullishOr((yield* logins.players([linked.minecraft])).get(linked.minecraft));
      });

    return { callback, callbackWith, editOriginal, deleteOriginal, followUp, tellAlone, playerOf, playerFound };
  });

/** The Discord account an interaction came from, or undefined for one that names none Leaf can read. */
export const discordOf = (asked: Asked): DiscordId | undefined =>
  Option.getOrUndefined(Schema.decodeUnknownOption(DiscordId)(userOf(asked)?.id));
