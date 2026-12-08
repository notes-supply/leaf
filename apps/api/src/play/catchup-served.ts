/**
 * The catch-up worker (`catchup.ts`): brings each stored state it is given a slice of the way on, by
 * the rules the serving thread plays by, from the same files (`sliceOf`), and says what keeping it
 * writes. It keeps a catch-up's state between its slices (`slicer`), and reads and writes nothing else.
 */
import { BunRuntime } from "@effect/platform-bun";
import { Effect, Layer } from "effect";
import { RpcServer } from "effect/rpc";

import { overWorker } from "../workers/platform.ts";
import { Catching } from "./catchup.ts";
import { GAMES } from "./games.ts";
import { slicer } from "./tending.ts";

const slice = slicer((game) => GAMES[game]);
const handlers = Catching.toLayer({ Slice: (asked) => Effect.sync(() => slice(asked)) });

BunRuntime.runMain(Layer.launch(RpcServer.layer(Catching).pipe(Layer.provide(handlers), Layer.provide(overWorker))));
