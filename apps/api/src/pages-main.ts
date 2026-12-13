import { BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { Config, Effect, Layer, Logger } from "effect";
import { HttpRouter } from "effect/http";

import { SafetyHeaders } from "./http/headers.ts";
import { pagesFrom } from "./http/pages.ts";

// The same static routes as the writer, with no database, scheduled work or account services.
Layer.unwrap(
  Effect.gen(function* () {
    const root = yield* Config.String("PUBLIC_DIR");
    const gzip = yield* Config.Boolean("GZIP_PAGES").pipe(Config.withDefault(false));
    const port = yield* Config.Port("PORT").pipe(Config.withDefault(3000));
    return HttpRouter.serve(Layer.merge(pagesFrom(root, gzip), SafetyHeaders), {
      routerConfig: { ignoreTrailingSlash: false },
      disableLogger: true,
    }).pipe(Layer.provide(BunHttpServer.layer({ port })));
  }),
).pipe(Layer.provide(Logger.layer([Logger.consoleJson])), Layer.launch, BunRuntime.runMain);
