import { DAY_MS } from "@sequoia-leaf/core";
/**
 * The Leaf role in the guild's Discord server (`AppConfig.leafRole`): Leaf's bot gives it to every
 * Leaf player, anyone with a Discord account Leaf signs in (`logins`), unless they said no. Saying
 * nothing is yes, so players from before the role have it too. A player says yes or no on the
 * sign-in card (an untick says no; a tick changes nothing already said), in Leaf's settings, or with
 * the buttons on the bot's message in the server (`press`).
 *
 * Leaf keeps what it last made true in Discord (`given`) and changes the role only where that
 * differs from what the player wants, so a role a moderator took away by hand stays away. Every
 * minute it catches up (`catchUp`); a choice is carried out at once as well. Discord answers that an
 * account is not in the server with 10007; Leaf asks again for it after a day, so someone who joins
 * later has the role by the next day, or the next time they sign in after a day.
 */
import { Clock, Context, Duration, Effect, Layer, Option, Redacted, Schema, Semaphore } from "effect";
import { HttpClient, HttpClientRequest, type HttpClientResponse } from "effect/http";
import { SqlClient, SqlSchema } from "effect/sql";

import { AppConfig, DISCORD_API, type LeafRoleAt } from "../config.ts";
import type { JobRun } from "../metrics.ts";
import { DiscordId } from "../wire.ts";

/** How long Discord has to answer one change. */
const CHANGE_WITHIN = Duration.seconds(3);
/** How long a button press waits on its change, so that Discord, which waits 3 s, still hears the answer. */
const PRESS_WITHIN = Duration.millis(1800);
/** How many changes one catch-up makes at most; the rest wait for the next minute. */
const PER_CATCH_UP = 100;
/** The longest Leaf waits on a 429 inside one catch-up; a longer wait ends it until the next minute. */
const LONGEST_WAIT_MS = 10_000;
/** The reason the server's audit log shows for each change. */
const AUDIT_REASON = "Leaf role: Leaf player, as they chose";

/** A player's switch for the role: they have it, or said no. */
export type RoleSwitch = "on" | "off";

/** What came of asking Discord for a change: done, not in the server, wait this long, or trouble. */
export type Outcome =
  | { readonly kind: "done" }
  | { readonly kind: "absent" }
  | { readonly kind: "wait"; readonly ms: number }
  | { readonly kind: "trouble"; readonly status: number | null; readonly code: number | null };

/** A press of one of the bot's buttons, of what Leaf reads. */
const Press = Schema.Struct({
  id: Schema.String,
  token: Schema.String,
  type: Schema.Literal(3),
  guild_id: Schema.optional(Schema.String),
  data: Schema.Struct({ custom_id: Schema.String }),
  member: Schema.optional(Schema.Struct({ user: Schema.Struct({ id: DiscordId }) })),
});
const readPress = Schema.decodeUnknownOption(Press);

/** The buttons' ids, as the bot's message carries them (`scripts/leaf-role-message.ts`). */
export const BUTTONS = { on: "leaf_role:on", off: "leaf_role:off" } as const;

/** Discord's error body, of what Leaf reads: its code. */
const DiscordError = Schema.Struct({
  code: Schema.optional(Schema.Number),
  retry_after: Schema.optional(Schema.Number),
});
const readError = Schema.decodeUnknownOption(Schema.fromJsonString(DiscordError));

/** The words a press is answered with, seen by the presser alone. */
export const REPLIES = {
  on: "Done. You have the Leaf role.",
  off: "Done. You no longer have the Leaf role. Leaf will not give it back unless you ask, here or in Leaf's settings.",
  later: "Saved. Discord did not take the change just now; Leaf tries again within a minute.",
  notPlayer: "The Leaf role is for Leaf players. Sign in at https://leaf.seqwawa.com with Discord to get it.",
  elsewhere: "This button works in the Sequoia server.",
} as const;

const Due = Schema.Struct({ discord: DiscordId, wants: Schema.BooleanFromBit });
const SwitchRow = Schema.Struct({ wants: Schema.NullOr(Schema.BooleanFromBit) });

export class LeafRole extends Context.Service<
  LeafRole,
  {
    /** A Discord account's switch: off only when its person said no. */
    readonly switchOf: (discord: DiscordId) => Effect.Effect<RoleSwitch>;
    /** Records a choice and carries it out at once, as far as Discord lets it now. */
    readonly choose: (discord: DiscordId, wants: boolean) => Effect.Effect<Outcome | null>;
    /** What a sign-in's box says: unticked is no; ticked is yes only for someone who never said. */
    readonly signedIn: (discord: DiscordId, ticked: boolean) => Effect.Effect<void>;
    /** One catch-up: the role given or taken where Leaf has not yet made Discord match the choice. */
    readonly catchUp: Effect.Effect<JobRun>;
    /** Answers a press of one of the bot's buttons (an `INTERACTION_CREATE`'s data). */
    readonly press: (data: unknown) => Effect.Effect<void>;
  }
>()("leaf/LeafRole") {
  static readonly layer = Layer.effect(
    LeafRole,
    Effect.gen(function* () {
      const { leafRole: at, activity } = yield* AppConfig;
      const token = activity?.botToken;
      const client = yield* HttpClient.HttpClient;
      const sql = yield* SqlClient.SqlClient;

      const { due, switchRow, isPlayer, want, keep } = roleRows(sql);
      const change = changeRole(client, at, token);
      // One change at a time, each made as the player wants it when it is made: a catch-up's change
      // and a choice's never cross in Discord, nor are kept in the wrong order.
      const oneAtATime = yield* Semaphore.make(1);
      const wantsNow = (discord: DiscordId) =>
        Effect.map(switchRow(discord), (row) => Option.isNone(row) || row.value.wants !== false).pipe(Effect.orDie);

      /** Makes the role in Discord what the player wants now, and keeps what came of it. */
      const carryOut = (discord: DiscordId) =>
        oneAtATime.withPermit(
          Effect.gen(function* () {
            const give = yield* wantsNow(discord);
            const outcome = yield* change(discord, give);
            yield* keep(discord, give, outcome, yield* Clock.currentTimeMillis);
            return outcome;
          }),
        );

      const choose = (discord: DiscordId, wants: boolean) =>
        Effect.gen(function* () {
          yield* want(discord, wants, yield* Clock.currentTimeMillis, false);
          return at === undefined ? null : yield* carryOut(discord);
        });

      const catchUp = Effect.gen(function* () {
        if (at === undefined) return "idle" as const;
        const rows = yield* due({ now: yield* Clock.currentTimeMillis }).pipe(Effect.orDie);
        let done = 0;
        for (const row of rows) {
          let outcome = yield* carryOut(row.discord);
          if (outcome.kind === "wait" && outcome.ms <= LONGEST_WAIT_MS) {
            yield* Effect.sleep(Duration.millis(outcome.ms));
            outcome = yield* carryOut(row.discord);
          }
          if (outcome.kind === "wait") break;
          if (outcome.kind === "trouble") {
            // The bot not in the server, or its role under the Leaf role: every change would fail alike.
            yield* Effect.logError("leaf_role_trouble").pipe(
              Effect.annotateLogs({ status: outcome.status, code: outcome.code }),
            );
            break;
          }
          done++;
        }
        if (done > 0) yield* Effect.logInfo("leaf_role_caught_up").pipe(Effect.annotateLogs({ changes: done }));
        return rows.length === 0 ? ("idle" as const) : ("done" as const);
      });

      const answer = answerPress(client);

      const press = (data: unknown) =>
        Effect.gen(function* () {
          const read = readPress(data);
          if (Option.isNone(read)) return;
          const { id, token: interactionToken, guild_id: guild, data: button, member } = read.value;
          const wants = button.custom_id === BUTTONS.on ? true : button.custom_id === BUTTONS.off ? false : null;
          if (wants === null) return;
          if (at === undefined || guild !== at.guildId || member === undefined)
            return yield* answer(id, interactionToken, REPLIES.elsewhere);
          const discord = member.user.id;
          if (wants && !(yield* isPlayer(discord))) return yield* answer(id, interactionToken, REPLIES.notPlayer);
          // Saved first; a change Discord is slow with is the catch-up's to finish, as the answer says.
          const outcome = yield* choose(discord, wants).pipe(
            Effect.timeoutOption(PRESS_WITHIN),
            Effect.map(Option.getOrNull),
          );
          yield* Effect.logInfo("leaf_role_pressed").pipe(
            Effect.annotateLogs({ wants, outcome: outcome?.kind ?? "none" }),
          );
          yield* answer(
            id,
            interactionToken,
            outcome?.kind === "done" ? (wants ? REPLIES.on : REPLIES.off) : REPLIES.later,
          );
        });

      return LeafRole.of({
        switchOf: (discord) =>
          Effect.map(switchRow(discord), (row) =>
            Option.isSome(row) && row.value.wants === false ? ("off" as const) : ("on" as const),
          ).pipe(Effect.orDie),
        choose,
        signedIn: (discord, ticked) =>
          Effect.flatMap(Clock.currentTimeMillis, (now) => want(discord, ticked, now, ticked)),
        catchUp,
        press,
      });
    }),
  );
}

/** The rows Leaf keeps of the Leaf role (`leaf_roles`), and who is a Leaf player (`logins`). */
const roleRows = (sql: SqlClient.SqlClient) => {
  const due = SqlSchema.findAll({
    Request: Schema.Struct({ now: Schema.Number }),
    Result: Due,
    // Every Leaf player, and anyone who said something with a button, whose role in Discord
    // is not yet what they want; not one Discord said was not in the server within the day.
    execute: ({ now }) => sql`
      SELECT d.discord_id AS discord, COALESCE(r.wants, 1) AS wants
      FROM (
        SELECT external_id AS discord_id FROM logins WHERE kind = 'discord'
        UNION SELECT discord_id FROM leaf_roles
      ) AS d
      LEFT JOIN leaf_roles AS r ON r.discord_id = d.discord_id
      WHERE ((COALESCE(r.wants, 1) = 1 AND r.given IS NOT 1) OR (r.wants = 0 AND r.given IS NOT 0))
        AND (r.absent_at IS NULL OR r.absent_at <= ${now - DAY_MS})
      ORDER BY d.discord_id
      LIMIT ${PER_CATCH_UP}
    `,
  });
  const switchRow = SqlSchema.findOneOption({
    Request: DiscordId,
    Result: SwitchRow,
    execute: (discord) => sql`SELECT wants FROM leaf_roles WHERE discord_id = ${discord}`,
  });
  const isPlayer = (discord: DiscordId) =>
    Effect.map(
      sql`SELECT 1 AS n FROM logins WHERE kind = 'discord' AND external_id = ${discord}`,
      (rows) => rows.length > 0,
    ).pipe(Effect.orDie);

  const want = (discord: DiscordId, wants: boolean, now: number, onlyIfUnsaid: boolean) =>
    (onlyIfUnsaid
      ? sql`
          INSERT INTO leaf_roles (discord_id, wants, chosen_at) VALUES (${discord}, ${wants ? 1 : 0}, ${now})
          ON CONFLICT (discord_id) DO UPDATE SET wants = excluded.wants, chosen_at = excluded.chosen_at
          WHERE leaf_roles.wants IS NULL
        `
      : sql`
          INSERT INTO leaf_roles (discord_id, wants, chosen_at) VALUES (${discord}, ${wants ? 1 : 0}, ${now})
          ON CONFLICT (discord_id) DO UPDATE SET wants = excluded.wants, chosen_at = excluded.chosen_at
        `
    ).pipe(Effect.asVoid, Effect.orDie);

  /** Keeps what came of a change: the role as given or taken, or the account not in the server. */
  const keep = (discord: DiscordId, gave: boolean, outcome: Outcome, now: number) => {
    // Not in the server, nobody has the role: taking it away is done.
    if (outcome.kind === "done" || (outcome.kind === "absent" && !gave))
      return sql`
        INSERT INTO leaf_roles (discord_id, given, given_at) VALUES (${discord}, ${gave ? 1 : 0}, ${now})
        ON CONFLICT (discord_id) DO UPDATE SET given = excluded.given, given_at = excluded.given_at, absent_at = NULL
      `.pipe(Effect.asVoid, Effect.orDie);
    if (outcome.kind === "absent")
      return sql`
        INSERT INTO leaf_roles (discord_id, absent_at) VALUES (${discord}, ${now})
        ON CONFLICT (discord_id) DO UPDATE SET absent_at = excluded.absent_at
      `.pipe(Effect.asVoid, Effect.orDie);
    return Effect.void;
  };
  return { due, switchRow, isPlayer, want, keep };
};

/** Asks Discord to give the role or take it away: what came of it. */
const changeRole =
  (client: HttpClient.HttpClient, at: LeafRoleAt | undefined, token: Redacted.Redacted | undefined) =>
  (discord: DiscordId, give: boolean): Effect.Effect<Outcome> => {
    if (at === undefined || token === undefined) return Effect.succeed({ kind: "trouble", status: null, code: null });
    const url = `${DISCORD_API}/guilds/${at.guildId}/members/${discord}/roles/${at.roleId}`;
    const request = (give ? HttpClientRequest.put(url) : HttpClientRequest.delete(url)).pipe(
      HttpClientRequest.setHeader("authorization", `Bot ${Redacted.value(token)}`),
      HttpClientRequest.setHeader("x-audit-log-reason", AUDIT_REASON),
    );
    return client.execute(request).pipe(
      Effect.flatMap(outcomeOf),
      Effect.timeout(CHANGE_WITHIN),
      Effect.catch(() => Effect.succeed<Outcome>({ kind: "trouble", status: null, code: null })),
    );
  };

/** Answers a press, for the presser's eyes alone, pinging nobody. */
const answerPress = (client: HttpClient.HttpClient) => (id: string, interactionToken: string, content: string) =>
  client
    .execute(
      HttpClientRequest.post(`${DISCORD_API}/interactions/${id}/${interactionToken}/callback`).pipe(
        HttpClientRequest.bodyJsonUnsafe({ type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } }),
      ),
    )
    .pipe(
      Effect.timeout(CHANGE_WITHIN),
      Effect.flatMap((response) =>
        response.status < 300
          ? Effect.void
          : // Two Leafs during a deploy both hear the press; the second answer is refused.
            Effect.logInfo("leaf_role_answer_refused").pipe(Effect.annotateLogs({ status: response.status })),
      ),
      Effect.catch(() => Effect.logWarning("leaf_role_answer_failed")),
    );

/** What Discord's answer to a change means. */
const outcomeOf = (response: HttpClientResponse.HttpClientResponse): Effect.Effect<Outcome> =>
  Effect.gen(function* () {
    if (response.status === 204 || response.status === 200) return { kind: "done" } as const;
    const body = Option.getOrUndefined(readError(yield* Effect.orElseSucceed(response.text, () => "")));
    if (response.status === 404 && body?.code === 10007) return { kind: "absent" } as const;
    if (response.status === 429) {
      const seconds = body?.retry_after ?? Number(response.headers["retry-after"]);
      return { kind: "wait", ms: Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds * 1000) : 5000 } as const;
    }
    return { kind: "trouble", status: response.status, code: body?.code ?? null } as const;
  });
