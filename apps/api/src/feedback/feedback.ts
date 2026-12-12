/**
 * What members tell the people who make Leaf from a page ("Tell us what broke"): each kept in `feedback`, at most
 * five a member an hour and twenty a day (`FEEDBACK_LIMITS`), and read by staff newest first. Where `FEEDBACK_WEBHOOK`
 * names a Discord webhook, each is also posted there in the background: its failing never fails the send, and the
 * text is never logged.
 */
import { type Browser, FEEDBACK_LIMITS, type FeedbackFull, type FeedbackPage, type PlayerId } from "@sequoia-leaf/core";
import { Cause, Clock, Context, Duration, Effect, FiberSet, Layer, Redacted, Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientRequest } from "effect/http";
import { SqlClient, SqlSchema } from "effect/sql";

import { AppConfig } from "../config.ts";
import { PlayerUuid } from "../wire.ts";

/** One member's message as a page sent it, and the name it is forwarded under. */
export interface Told {
  readonly playerId: PlayerId;
  readonly name: string;
  readonly text: string;
  readonly page: FeedbackPage;
  readonly version: string;
  readonly browser: Browser;
}

const Row = Schema.Struct({
  id: Schema.Int,
  playerId: PlayerUuid,
  text: Schema.String,
  page: Schema.String,
  version: Schema.String,
  browser: Schema.String,
  at: Schema.Int,
});
export type Kept = typeof Row.Type;

/** How many staff read at once. */
export const READ_MOST = 200;
const FORWARD_FOR = Duration.seconds(10);
/** Discord's flag that keeps links in a message from unfurling. */
const SUPPRESS_EMBEDS = 1 << 2;

/** A name as Discord shows it in bold: its own markdown taken as plain letters. */
const plainName = (name: string): string => name.replace(/[\\*_~`|>[\]()]/g, (c) => `\\${c}`);

/** The message posted for one: who, from which page, and what they said, which can ping nobody. */
export const forwarded = (told: Pick<Told, "name" | "page" | "text">) => ({
  username: "Leaf",
  content: `**${plainName(told.name)}** on ${told.page}:\n${told.text}`,
  allowed_mentions: { parse: [] },
  flags: SUPPRESS_EMBEDS,
});

const whyNot = (error: unknown): string =>
  Cause.isTimeoutError(error)
    ? "timeout"
    : HttpClientError.isHttpClientError(error)
      ? `http ${error.response?.status ?? "unreached"}`
      : "unknown";

export class Feedback extends Context.Service<
  Feedback,
  {
    /** Kept, or the limit it is over; kept ones are forwarded where a webhook is set. */
    readonly send: (told: Told) => Effect.Effect<{ readonly id: number; readonly at: number } | FeedbackFull>;
    /** The newest first, those before `before` (an id) where given. */
    readonly read: (before: number | null) => Effect.Effect<readonly Kept[]>;
  }
>()("leaf/Feedback") {
  static readonly layer = Layer.effect(
    Feedback,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { feedbackWebhook } = yield* AppConfig;
      const client = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk);
      const forwards = yield* FiberSet.make();

      const lately = SqlSchema.findOne({
        Request: Schema.Struct({ player: Schema.String, hour: Schema.Int, day: Schema.Int }),
        Result: Schema.Struct({ hour: Schema.Int, day: Schema.Int }),
        execute: ({ player, hour, day }) => sql`
          SELECT count(*) FILTER (WHERE at > ${hour}) AS hour, count(*) AS day
          FROM feedback WHERE player_id = ${player} AND at > ${day}
        `,
      });
      const inserted = SqlSchema.findOne({
        Request: Schema.Struct({
          player: Schema.String,
          text: Schema.String,
          page: Schema.String,
          version: Schema.String,
          browser: Schema.String,
          at: Schema.Int,
        }),
        Result: Schema.Struct({ id: Schema.Int }),
        execute: (r) => sql`
          INSERT INTO feedback (player_id, text, page, version, browser, at)
          VALUES (${r.player}, ${r.text}, ${r.page}, ${r.version}, ${r.browser}, ${r.at})
          RETURNING id
        `,
      });
      const newest = SqlSchema.findAll({
        Request: Schema.NullOr(Schema.Int),
        Result: Row,
        execute: (before) => sql`
          SELECT id, player_id AS playerId, text, page, version, browser, at FROM feedback
          ${before === null ? sql`` : sql`WHERE id < ${before}`}
          ORDER BY id DESC LIMIT ${READ_MOST}
        `,
      });

      const forward = (told: Told) =>
        feedbackWebhook === undefined
          ? Effect.void
          : client
              .execute(
                HttpClientRequest.post(Redacted.value(feedbackWebhook)).pipe(
                  HttpClientRequest.bodyJsonUnsafe(forwarded(told)),
                ),
              )
              .pipe(
                Effect.timeout(FORWARD_FOR),
                Effect.asVoid,
                Effect.catch((error) =>
                  Effect.logWarning("feedback_forward_failed").pipe(Effect.annotateLogs({ why: whyNot(error) })),
                ),
              );

      const send = (told: Told) =>
        Effect.gen(function* () {
          const at = yield* Clock.currentTimeMillis;
          const kept = yield* sql.withTransaction(
            Effect.gen(function* () {
              const was = yield* lately({
                player: told.playerId,
                hour: at - FEEDBACK_LIMITS.hour.ms,
                day: at - FEEDBACK_LIMITS.day.ms,
              });
              if (was.hour >= FEEDBACK_LIMITS.hour.most) return "hour" as const;
              if (was.day >= FEEDBACK_LIMITS.day.most) return "day" as const;
              const { id } = yield* inserted({ ...told, player: told.playerId, at });
              return { id, at };
            }),
          );
          if (typeof kept === "object") yield* FiberSet.run(forwards, forward(told));
          return kept;
        }).pipe(Effect.orDie);

      return Feedback.of({ send, read: (before) => Effect.orDie(newest(before)) });
    }),
  );
}
