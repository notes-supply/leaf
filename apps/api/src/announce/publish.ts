import { createHash } from "node:crypto";

import { Cause, Duration, Effect, Option, Redacted, Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http";
import { SqlClient, SqlSchema } from "effect/sql";

import type { Embed } from "./rate-card.ts";

// The message never holds the webhook's address, which is a secret: anyone with it can post.
export class AnnouncementError extends Schema.TaggedError<AnnouncementError>()("AnnouncementError", {
  message: Schema.String,
}) {}

const TIMEOUT = Duration.seconds(10);

const Posted = Schema.Struct({ id: Schema.NonEmptyString });

const Kept = Schema.Struct({ messageId: Schema.NonEmptyString, digest: Schema.String });

function safely(error: HttpClientError.HttpClientError | Schema.SchemaError | Cause.TimeoutError): AnnouncementError {
  if (HttpClientError.isHttpClientError(error)) {
    const status = error.response?.status;
    return new AnnouncementError({
      message: status === undefined ? "Discord could not be reached" : `Discord answered ${status}`,
    });
  }
  return new AnnouncementError({
    message: Cause.isTimeoutError(error)
      ? "Discord took too long to answer"
      : "Discord answered with something unexpected",
  });
}

export type Announced = "posted" | "edited" | "unchanged";

export const announce = (name: string, webhook: Redacted.Redacted, embed: Embed, now: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const client = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk);
    const body = { username: "Leaf", embeds: [embed], allowed_mentions: { parse: [] } };
    const digest = createHash("sha256").update(JSON.stringify(body)).digest("hex");
    const base = Redacted.value(webhook);

    const unlessGone = (request: HttpClientRequest.HttpClientRequest) =>
      client.execute(request).pipe(
        Effect.as(true),
        Effect.catchIf(
          (error) => error.response?.status === 404,
          () => Effect.succeed(false),
        ),
        Effect.timeout(TIMEOUT),
        Effect.mapError(safely),
      );

    const save = (messageId: string) => sql`
      INSERT INTO announcements (name, message_id, digest, updated_at)
      VALUES (${name}, ${messageId}, ${digest}, ${now})
      ON CONFLICT (name) DO UPDATE SET message_id = excluded.message_id, digest = excluded.digest, updated_at = excluded.updated_at
    `;

    const keptOf = SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Kept,
      execute: (named) => sql`SELECT message_id AS messageId, digest FROM announcements WHERE name = ${named}`,
    });

    const kept = yield* keptOf(name).pipe(
      Effect.orDie,
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.succeedNone,
          onSome: ({ messageId, digest: says }) => {
            const message = `${base}/messages/${messageId}`;
            return says === digest
              ? unlessGone(HttpClientRequest.get(message)).pipe(
                  Effect.map((there) => (there ? Option.some<Announced>("unchanged") : Option.none())),
                )
              : unlessGone(HttpClientRequest.patch(message).pipe(HttpClientRequest.bodyJsonUnsafe(body))).pipe(
                  Effect.flatMap((there) =>
                    there ? Effect.as(save(messageId), Option.some<Announced>("edited")) : Effect.succeedNone,
                  ),
                );
          },
        }),
      ),
    );
    if (Option.isSome(kept)) {
      return kept.value;
    }

    const posted = yield* HttpClientRequest.post(base, { urlParams: { wait: "true" } }).pipe(
      HttpClientRequest.bodyJsonUnsafe(body),
      client.execute,
      Effect.flatMap(HttpClientResponse.schemaBodyJson(Posted)),
      Effect.timeout(TIMEOUT),
      Effect.mapError(safely),
    );
    yield* save(posted.id);
    return "posted" satisfies Announced;
  });
