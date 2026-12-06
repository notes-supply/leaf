/**
 * The catch-up worker (`catchup.ts`): brings each stored state it is given on to its moment, by the
 * rules the serving thread plays by, from the same files (`tendOf`), and says what keeping it writes.
 * It reads and writes nothing else.
 */
import { BunRuntime } from "@effect/platform-bun";
import { Effect, Layer } from "effect";
import { RpcServer } from "effect/rpc";

import { overWorker } from "../workers/platform.ts";
import { Catching } from "./catchup.ts";
import { GAMES } from "./games.ts";
import { tendOf } from "./tending.ts";

const handlers = Catching.toLayer({ Tend: (asked) => Effect.sync(() => tendOf(GAMES[asked.game], asked)) });

BunRuntime.runMain(Layer.launch(RpcServer.layer(Catching).pipe(Layer.provide(handlers), Layer.provide(overWorker))));
