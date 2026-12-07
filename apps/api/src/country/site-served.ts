/**
 * The sites' thread (`sites.ts` starts it): the sites' work (`site-work.ts`) on the country's region,
 * opened from the parts Leaf keeps in its folder, served to the thread that started it one question
 * at a time. It reads the folder and writes nothing.
 */
import { readFileSync } from "node:fs";

import { BunRuntime } from "@effect/platform-bun";
import { BASE, type CodesKept, composeSiteMap, STARTER, WATERS } from "@sequoia-leaf/country";
import { openRegion, readBase, readWaters } from "@sequoia-leaf/land";
import { codeMark, keptName } from "@sequoia-leaf/land/cache";
import { Effect, Layer } from "effect";
import { RpcServer, RpcWorker } from "effect/rpc";

import { overWorker } from "../workers/platform.ts";
import { Missing, orMissing, SiteWork } from "./site-work.ts";
import { SitesStart, Siting } from "./siting.ts";

/** Each answer of the work, or the part it found missing. */
const asked = <A>(work: () => A) => Effect.sync(() => orMissing(work));

/** Sites' codes worked out from their land records, by record id (`composeSiteMap`): the capital's 425 and more, 32 KB a site, about 33 MB at most. */
const CODES_KEPT = 1024;
const codesKept: CodesKept = new Map();

const handlers = Layer.unwrap(
  Effect.map(RpcWorker.initialMessage(SitesStart), ({ dir, seed }) => {
    const code = codeMark();
    const part = (name: string): Uint8Array | null => {
      try {
        return readFileSync(`${dir}/${keptName(STARTER, seed, name, code)}`);
      } catch {
        return null;
      }
    };
    const kept = (name: string): Uint8Array => {
      const bytes = part(name);
      if (bytes === null) throw new Missing(name);
      return bytes;
    };
    const work = new SiteWork({
      open: () => {
        const waters = readWaters(kept(WATERS), seed);
        if (waters === null) throw new Missing(WATERS);
        return openRegion(STARTER, seed, { base: readBase(kept(BASE)), waters, works: false });
      },
      part,
    });
    return Siting.toLayer({
      Homes: ({ town }) => asked(() => ({ sites: work.homes(town) })),
      Holding: ({ town, reached }) => asked(() => ({ sites: work.holding(town, reached) })),
      Seconds: ({ reached }) => asked(() => ({ sites: work.seconds(reached) })),
      Land: ({ site, reached }) => asked(() => work.land(site, reached)),
      OutpostSites: ({ town }) => asked(() => ({ sites: work.outposts(town) })),
      OutpostLand: ({ site }) => asked(() => work.outpostLand(site)),
      RouteLength: ({ from, to }) => asked(() => work.routeLength(from, to)),
      Drives: ({ from, town }) => asked(() => ({ sites: work.drives(from, town) })),
      OutpostTowns: () => asked(() => ({ towns: work.outpostTowns() })),
      Ends: () => asked(() => work.ends()),
      Takeable: ({ site, as }) => asked(() => work.takeable(site, as)),
      SiteMap: ({ sites }) => Effect.sync(() => ({ bytes: composeSiteMap(sites, codesKept, CODES_KEPT) })),
    });
  }),
).pipe(Layer.orDie);

BunRuntime.runMain(Layer.launch(RpcServer.layer(Siting).pipe(Layer.provide(handlers), Layer.provide(overWorker))));
