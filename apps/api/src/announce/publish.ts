/**
 * A message Leaf posts to Discord through a webhook and keeps up to date, one per name, such as the rate card: it is
 * posted once, edited when what it says changes, and posted again if someone deletes it. `announcements` remembers the
 * message and what it last said.
 */
import { createHash } from "node:crypto";

import { Cause, Duration, Effect, Option, Redacted, Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http";
import { SqlClient, SqlSchema } from "effect/sql";

// The message never holds the webhook's address, which is a secret: anyone with it can post.
export class AnnouncementError extends Schema.TaggedError<AnnouncementError>()("AnnouncementError", {
  message: Schema.String,
}) {}

const TIMEOUT = Duration.seconds(10);
const COMPONENTS_V2 = 1 << 15;
/** The form of a message that is one embed, as every message was before there were pictures. */
const EMBED = "embed";

export interface File {
  readonly name: string;
  readonly type: string;
  readonly bytes: Uint8Array;
}

export interface Message {
  /** What it says: a kept message that says the same is left as it is. */
  readonly digest: string;
  /**
   * What an edit cannot change: how the message is built, and the name and face it was posted under. A kept message
   * of another form is not edited: a new one is posted and the kept one deleted.
   */
  readonly form: string;
  /** The webhook's own avatar, set before a message is posted: a message keeps the face it was posted with. */
  readonly face: { readonly avatar: Uint8Array } | null;
  readonly body: Readonly<Record<string, unknown>>;
  readonly files: readonly File[];
}

/** A message of one embed, under the name "Leaf" and whichever face the webhook has. */
export function embedded(embed: unknown): Message {
  const body = { username: "Leaf", embeds: [embed], allowed_mentions: { parse: [] } };
  const digest = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  return { digest, form: EMBED, face: null, body, files: [] };
}

export interface Card<R> {
  /** What the best message would say, known without making it. */
  readonly wanted: string;
  /** The best message, or none when it cannot be made. It is made only when the kept one says something else. */
  readonly best: Effect.Effect<Message | null, never, R>;
  /** The message sent when the best cannot be made, or Discord does not take it. */
  readonly plain: Message;
}

export type Announced = "posted" | "edited" | "replaced" | "unchanged";

interface Kept {
  readonly messageId: string;
  readonly form: string;
  readonly digest: string;
}

const Posted = Schema.Struct({ id: Schema.NonEmptyString });

const Row = Schema.Struct({ messageId: Schema.NonEmptyString, digest: Schema.String });

/** A kept message's form stands before what it said, and an embed's is left out, as before there were forms. */
const keptAs = (message: Message): string =>
  message.form === EMBED ? message.digest : `${message.form}:${message.digest}`;
function keptOf(row: typeof Row.Type): Kept {
  const cut = row.digest.lastIndexOf(":");
  return cut < 0
    ? { messageId: row.messageId, form: EMBED, digest: row.digest }
    : { messageId: row.messageId, form: row.digest.slice(0, cut), digest: row.digest.slice(cut + 1) };
}

/**
 * Discord's API as these requests are written for it: a webhook's address as Discord hands it out names no version,
 * and is then answered by an old one.
 */
const versioned = (webhook: string): string => webhook.replace("/api/webhooks/", "/api/v10/webhooks/");

/** What Discord said when it refused, which never holds the webhook's address. */
const refusal = (error: HttpClientError.HttpClientError) =>
  (error.response?.text ?? Effect.succeed("")).pipe(
    Effect.orElseSucceed(() => ""),
    Effect.map((said) => (said === "" ? "" : `: ${said.slice(0, 300)}`)),
  );

/** A webhook that is not an app's own sends components only when asked to. */
const asked = (message: Message) =>
  (Number(message.body.flags ?? 0) & COMPONENTS_V2) === 0 ? {} : { with_components: "true" };

const safely = (error: HttpClientError.HttpClientError | Schema.SchemaError | Cause.TimeoutError) =>
  Effect.gen(function* () {
    if (HttpClientError.isHttpClientError(error)) {
      const status = error.response?.status;
      return new AnnouncementError({
        message:
          status === undefined ? "Discord could not be reached" : `Discord answered ${status}${yield* refusal(error)}`,
      });
    }
    return new AnnouncementError({
      message: Cause.isTimeoutError(error)
        ? "Discord took too long to answer"
        : "Discord answered with something unexpected",
    });
  }).pipe(Effect.flatMap(Effect.fail));

/** A message's body as Discord takes it: JSON, or with files a form of the JSON and each file. */
function withBody(message: Message) {
  if (message.files.length === 0) return HttpClientRequest.bodyJsonUnsafe(message.body);
  const form = new FormData();
  form.append("payload_json", JSON.stringify(message.body));
  message.files.forEach((file, i) =>
    form.append(`files[${i}]`, new Blob([file.bytes], { type: file.type }), file.name),
  );
  return HttpClientRequest.bodyFormData(form);
}

export const announce = <R>(name: string, webhook: Redacted.Redacted, card: Card<R>, now: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const client = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk);
    const base = versioned(Redacted.value(webhook));
    const sent = (request: HttpClientRequest.HttpClientRequest) =>
      client.execute(request).pipe(Effect.timeout(TIMEOUT), Effect.catch(safely));
    /** Whether the kept message was there to take `request`. */
    const unlessGone = (request: HttpClientRequest.HttpClientRequest) =>
      client.execute(request).pipe(
        Effect.as(true),
        Effect.catchIf(
          (error) => error.response?.status === 404,
          () => Effect.succeed(false),
        ),
        Effect.timeout(TIMEOUT),
        Effect.catch(safely),
      );

    const save = (messageId: string, message: Message) => sql`
      INSERT INTO announcements (name, message_id, digest, updated_at)
      VALUES (${name}, ${messageId}, ${keptAs(message)}, ${now})
      ON CONFLICT (name) DO UPDATE SET message_id = excluded.message_id, digest = excluded.digest, updated_at = excluded.updated_at
    `;

    const post = (message: Message) =>
      Effect.gen(function* () {
        if (message.face !== null) {
          const avatar = `data:image/png;base64,${Buffer.from(message.face.avatar).toString("base64")}`;
          yield* sent(HttpClientRequest.patch(base).pipe(HttpClientRequest.bodyJsonUnsafe({ avatar })));
        }
        const posted = yield* HttpClientRequest.post(base, { urlParams: { wait: "true", ...asked(message) } }).pipe(
          withBody(message),
          client.execute,
          Effect.flatMap(HttpClientResponse.schemaBodyJson(Posted)),
          Effect.timeout(TIMEOUT),
          Effect.catch(safely),
        );
        yield* save(posted.id, message);
      });

    /** Makes the kept message say `message`: by an edit when it is of the same form, by a new message when not. */
    const send = (kept: Option.Option<Kept>, message: Message) =>
      Effect.gen(function* () {
        if (Option.isNone(kept)) {
          yield* post(message);
          return "posted" satisfies Announced;
        }
        const at = `${base}/messages/${kept.value.messageId}`;
        if (kept.value.form !== message.form) {
          // The new one first, so the channel is never without: one that Discord refuses leaves the old one up.
          yield* post(message);
          yield* unlessGone(HttpClientRequest.delete(at)).pipe(
            Effect.catch((error) =>
              Effect.logWarning("announcement_left_behind").pipe(Effect.annotateLogs({ name, error: error.message })),
            ),
          );
          return "replaced" satisfies Announced;
        }
        if (kept.value.digest === message.digest) {
          if (yield* unlessGone(HttpClientRequest.get(at))) return "unchanged" satisfies Announced;
        } else if (
          yield* unlessGone(HttpClientRequest.patch(at, { urlParams: asked(message) }).pipe(withBody(message)))
        ) {
          yield* save(kept.value.messageId, message);
          return "edited" satisfies Announced;
        }
        yield* post(message);
        return "posted" satisfies Announced;
      });

    const held = yield* SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Row,
      execute: (named) => sql`SELECT message_id AS messageId, digest FROM announcements WHERE name = ${named}`,
    })(name).pipe(Effect.orDie, Effect.map(Option.map(keptOf)));

    let kept = held;
    if (Option.isSome(held) && held.value.digest === card.wanted) {
      const there = yield* unlessGone(HttpClientRequest.get(`${base}/messages/${held.value.messageId}`));
      if (there) return "unchanged" satisfies Announced;
      kept = Option.none();
    }
    const best = yield* card.best;
    if (best !== null) {
      const done = yield* send(kept, best).pipe(
        Effect.catchTag("AnnouncementError", (error) =>
          Effect.logWarning("announcement_refused").pipe(
            Effect.annotateLogs({ name, error: error.message }),
            Effect.as(null),
          ),
        ),
      );
      if (done !== null) return done;
    }
    return yield* send(kept, card.plain);
  });
