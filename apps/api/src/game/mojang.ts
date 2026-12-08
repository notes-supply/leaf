import type { MinecraftId } from "@sequoia-leaf/core";
import { Context, Duration, Effect, Layer, Option, Schema, Stream } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

const TIMEOUT = Duration.seconds(5);

export const MAX_SKIN_BYTES = 64 * 1024;

const SESSION_SERVER = "https://sessionserver.mojang.com";

export class MojangError extends Schema.TaggedError<MojangError>()("MojangError", { message: Schema.String }) {}

export interface MojangProfile {
  readonly name: string;
  readonly skin: string | undefined;
}

const Profile = Schema.Struct({
  name: Schema.NonEmptyString,
  properties: Schema.Array(Schema.Struct({ name: Schema.String, value: Schema.String })),
});

const failed = (error: { readonly message: string }) => new MojangError({ message: error.message });

const Textures = Schema.StringFromBase64.pipe(
  Schema.decodeTo(
    Schema.fromJsonString(
      Schema.Struct({ textures: Schema.Struct({ SKIN: Schema.optionalKey(Schema.Struct({ url: Schema.String })) }) }),
    ),
  ),
);

export class Mojang extends Context.Service<
  Mojang,
  {
    readonly profile: (account: MinecraftId) => Effect.Effect<Option.Option<MojangProfile>, MojangError>;
    readonly texture: (address: URL) => Effect.Effect<Uint8Array, MojangError>;
  }
>()("leaf/Mojang") {
  static readonly layer = Layer.effect(
    Mojang,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      return Mojang.of({
        profile: (account) =>
          client.get(`${SESSION_SERVER}/session/minecraft/profile/${account.replaceAll("-", "")}`).pipe(
            Effect.flatMap((response) =>
              response.status === 204 || response.status === 404
                ? Effect.succeedNone
                : HttpClientResponse.filterStatusOk(response).pipe(
                    Effect.flatMap(HttpClientResponse.schemaBodyJson(Profile)),
                    Effect.flatMap(readProfile),
                    Effect.map(Option.some),
                  ),
            ),
            Effect.timeout(TIMEOUT),
            Effect.mapError(failed),
          ),
        texture: (address) =>
          client.get(address).pipe(
            Effect.flatMap(HttpClientResponse.filterStatusOk),
            Effect.flatMap((response) => readAtMost(response.stream, MAX_SKIN_BYTES)),
            Effect.timeout(TIMEOUT),
            Effect.mapError(failed),
          ),
      });
    }),
  );
}

const readProfile = (profile: typeof Profile.Type) => {
  const textures = profile.properties.find((property) => property.name === "textures");
  if (textures === undefined) {
    return Effect.succeed({ name: profile.name, skin: undefined });
  }
  return Schema.decodeUnknownEffect(Textures)(textures.value).pipe(
    Effect.map((decoded) => ({ name: profile.name, skin: decoded.textures.SKIN?.url })),
  );
};

const readAtMost = <E>(body: Stream.Stream<Uint8Array, E>, limit: number) =>
  Stream.suspend(() => {
    let total = 0;
    return Stream.mapEffect(body, (chunk) => {
      total += chunk.length;
      return total > limit
        ? Effect.fail(new MojangError({ message: `The skin is larger than ${limit} bytes` }))
        : Effect.succeed(chunk);
    });
  }).pipe(
    Stream.runCollect,
    Effect.map((chunks) => {
      const bytes = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      return bytes;
    }),
  );
