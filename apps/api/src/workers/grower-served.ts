// The grower's worker (`growing.ts`): makes the world's next region from the regions made so far, resting as it goes
// so that it keeps under half a core however long the region takes.
import { BunRuntime } from "@effect/platform-bun";
import { decode, landsNamed } from "@sequoia-leaf/factory";
import { HEIGHT_STEP } from "@sequoia-leaf/world";
import { growNext, type RegionData } from "@sequoia-leaf/world/grow";
import { readGrey, writeGrey } from "@sequoia-leaf/world/png";
import { firstRegion, readRegion } from "@sequoia-leaf/world/regions";
import { Effect, Layer } from "effect";
import { RpcServer } from "effect/rpc";

import { estateOf } from "../world/estate.ts";
import { landsOf } from "../world/land.ts";
import { Growing, type RegionFiles } from "./growing.ts";
import { overWorker } from "./platform.ts";

/** Milliseconds of work before a rest, and how much longer than the work before it each rest is. */
const WORK = 20;
const REST = 1.25;
const resting = new Int32Array(new SharedArrayBuffer(4));

/** A region made so far, its pictures read from their PNGs only when the grower first looks at them (its neighbours'). */
function regionOf(files: typeof RegionFiles.Type, first: boolean): RegionData {
  const read: { ground?: Uint8Array; sites?: Uint8Array; height?: Uint8Array } = {};
  return {
    file: first ? firstRegion(files.text) : readRegion(files.text),
    get ground() {
      read.ground ??= readGrey(files.ground).bytes;
      return read.ground;
    },
    get sites() {
      read.sites ??= readGrey(files.sites).bytes;
      return read.sites;
    },
    get height() {
      read.height ??= readGrey(files.height).bytes;
      return read.height;
    },
  };
}

const handlers = Growing.toLayer(
  Growing.of({
    LandIds: ({ text }) => Effect.sync(() => landsNamed(text)),
    Measure: ({ text, bodies }) =>
      Effect.sync(() => {
        const yard = decode(text, landsOf(text, new Map(bodies)));
        return yard === null ? null : estateOf(yard);
      }),
    Grow: ({ seed, made, gates }) =>
      Effect.sync(() => {
        const started = performance.now();
        const worked = { since: started, busy: 0 };
        // After each `WORK` ms or more, a rest a quarter longer: the worker works no more than 4 ms in every 9.
        const pace = (): void => {
          const now = performance.now();
          if (now - worked.since < WORK) return;
          worked.busy += now - worked.since;
          Atomics.wait(resting, 0, 0, (now - worked.since) * REST);
          worked.since = performance.now();
        };
        const next = growNext(
          seed,
          made.map((m, k) => regionOf(m, k === 0)),
          pace,
          gates,
        );
        // Each picture packed, a rest after each as after any work.
        const size = next.file.size;
        const packed = (side: number, bytes: Uint8Array): Uint8Array => {
          const png = writeGrey(side, bytes);
          pace();
          return png;
        };
        const region = {
          text: next.made.text,
          ground: packed(size, next.ground),
          sites: packed(size, next.sites),
          height: packed(size / HEIGHT_STEP, next.height),
        };
        worked.busy += performance.now() - worked.since;
        return {
          region,
          report: next.made.report,
          passed: next.passed,
          busy: worked.busy,
          took: performance.now() - started,
        };
      }),
  }),
);

BunRuntime.runMain(Layer.launch(RpcServer.layer(Growing).pipe(Layer.provide(handlers), Layer.provide(overWorker))));
