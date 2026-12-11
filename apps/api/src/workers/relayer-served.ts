// The relayer's worker (`relaying.ts`): lays one yard on a home's land, resting after each step of it as long again and
// a quarter, so that it keeps under half a core however long the yard takes.
import { BunRuntime } from "@effect/platform-bun";
import type { WorldGround } from "@sequoia-leaf/country/world";
import { readGrey } from "@sequoia-leaf/world/png";
import { firstRegion, readRegion } from "@sequoia-leaf/world/regions";
import { Effect, Layer } from "effect";
import { RpcServer } from "effect/rpc";

import { firstTaking, type Home, placing, relaid, siteIn } from "../world/land.ts";
import { overWorker } from "./platform.ts";
import { type RegionSent, Relaying } from "./relaying.ts";

/** Milliseconds of work before a rest, and how much longer than the work before it each rest is. */
const WORK = 20;
const REST = 1.25;
const resting = new Int32Array(new SharedArrayBuffer(4));

/** A region's ground as the land maker reads it, its pictures read from their PNGs. */
const groundOf = (sent: typeof RegionSent.Type, size: number): WorldGround => ({
  size,
  ground: readGrey(sent.ground).bytes,
  height: readGrey(sent.height).bytes,
  sites: readGrey(sent.sites).bytes,
});

const handlers = Relaying.toLayer(
  Relaying.of({
    Lay: ({ kind, text, bodies, regions, homes, ways }) =>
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
        const records = new Map(bodies);
        // Each region read once, when a home in it is first tried.
        const read = new Map<number, { readonly file: ReturnType<typeof readRegion>; ground?: WorldGround }>();
        const homeOf = ({ region, place }: { readonly region: number; readonly place: number }): Home | null => {
          const sent = regions[region];
          if (sent === undefined) return null;
          const had = read.get(region) ?? { file: sent.first ? firstRegion(sent.text) : readRegion(sent.text) };
          read.set(region, had);
          const site = had.file.sites[place];
          if (site === undefined) return null;
          had.ground ??= groundOf(sent, had.file.size);
          pace();
          return { ground: had.ground, site: siteIn(site, had.file.at), place };
        };
        const said: string[] = [];
        const laidOf = () => {
          if (kind === "take") {
            const home = homes[0] === undefined ? null : homeOf(homes[0]);
            if (home === null) return { laid: { refused: "not_placed" as const, why: "No such home" }, home: null };
            return { laid: placing(home.ground, home.site, home.place, text, records, ways, pace), home: 0 };
          }
          if (kind === "relay") {
            const home = homes[0] === undefined ? null : homeOf(homes[0]);
            return { laid: relaid(home, text, records, pace), home: home === null ? null : 0 };
          }
          // A yard with no home: the first of those suggested that has room, else ground of its own off the world.
          const took = firstTaking(
            homes.map((h) => homeOf(h)),
            text,
            records,
            said,
            pace,
          );
          return took === null
            ? { laid: relaid(null, text, records, pace), home: null }
            : { laid: took.laid, home: took.index };
        };
        const { laid, home } = laidOf();
        worked.busy += performance.now() - worked.since;
        return {
          laid: "refused" in laid ? laid : { ...laid, returned: laid.returned ?? [] },
          home,
          said,
          busy: worked.busy,
          took: performance.now() - started,
        };
      }),
  }),
);

BunRuntime.runMain(Layer.launch(RpcServer.layer(Relaying).pipe(Layer.provide(handlers), Layer.provide(overWorker))));
