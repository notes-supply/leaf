import { Duration, Effect, type Redacted, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

export class FeedError extends Schema.TaggedError<FeedError>()("FeedError", {
  feed: Schema.String,
  message: Schema.String,
}) {}

const TIMEOUT = Duration.seconds(10);

export interface FeedConfig {
  readonly baseUrl: string;
  readonly token: Redacted.Redacted;
}

// Any failure, from the network to a field of the wrong type, fails the whole read: a malformed feed is never partly paid out.
export const readFeedWindow = <A, I>(
  feed: string,
  config: FeedConfig,
  path: string,
  schema: Schema.Codec<A, I>,
  from: number,
  to: number,
): Effect.Effect<A, FeedError, HttpClient.HttpClient> =>
  readFeed(feed, config, path, schema, { from: new Date(from).toISOString(), to: new Date(to).toISOString() });

export const readFeed = <A, I>(
  feed: string,
  config: FeedConfig,
  path: string,
  schema: Schema.Codec<A, I>,
  urlParams: Record<string, string> = {},
): Effect.Effect<A, FeedError, HttpClient.HttpClient> =>
  HttpClient.execute(
    HttpClientRequest.get(new URL(path, config.baseUrl), { urlParams, acceptJson: true }).pipe(
      HttpClientRequest.bearerToken(config.token),
    ),
  ).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap(HttpClientResponse.schemaBodyJson(schema)),
    Effect.timeout(TIMEOUT),
    Effect.mapError((error) => new FeedError({ feed, message: error.message })),
  );
