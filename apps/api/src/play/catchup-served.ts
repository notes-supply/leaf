import { BunRuntime } from "@effect/platform-bun";
import { Effect, Layer } from "effect";
import { RpcServer } from "effect/rpc";

import { overIpc } from "../workers/processes.ts";
import { Catching } from "./catchup.ts";
import { GAMES } from "./games.ts";
import { slicer } from "./tending.ts";

const slice = slicer((game) => GAMES[game]);
const handlers = Catching.toLayer({ Slice: (asked) => Effect.sync(() => slice(asked)) });

BunRuntime.runMain(Layer.launch(RpcServer.layer(Catching).pipe(Layer.provide(handlers), Layer.provide(overIpc))));
