// The relayer's worker (`relaying.ts`): lays one yard on a home's land, resting after each step of a sweep's laying as
// long again and a quarter, so that it keeps under half a core however long the yard takes; a claim's or a move's not.
import { BunRuntime } from "@effect/platform-bun";
import type { WorldGround } from "@sequoia-leaf/country/world";
import { readGrey } from "@sequoia-leaf/world/png";
import { firstRegion, readRegion } from "@sequoia-leaf/world/regions";
import { Effect, Layer } from "effect";
import { RpcServer } from "effect/rpc";

import { holesRelay } from "../world/holes.ts";
import { firstTaking, type Home, outpostLand, placing, relaid, siteIn } from "../world/land.ts";
import { gatesAt, lostOf, takeRefusal } from "../world/relay-gate.ts";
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

/** A home or outpost site of `regions` as the land maker reads it: its region's ground, the site set in its tiles. */
const homeIn = (
  regions: readonly (typeof RegionSent.Type)[],
  { region, place }: { readonly region: number; readonly place: number },
): Home | null => {
  const sent = regions[region];
  if (sent === undefined) return null;
  const file = sent.first ? firstRegion(sent.text) : readRegion(sent.text);
  const site = file.sites[place];
  return site === undefined ? null : { ground: groundOf(sent, file.size), site: siteIn(site, file.at), place };
};

const handlers = Relaying.toLayer(
  Relaying.of({
    // An outpost's land, for a take its player waits on: no rests.
    Outpost: ({ regions, homes, kind, rich }) =>
      Effect.sync(() => {
        const started = performance.now();
        const home = homes[0] === undefined ? null : homeIn(regions, homes[0]);
        const laid =
          home === null ? { refused: "no_room" as const, why: "No such outpost" } : outpostLand(home, { kind, rich });
        const took = performance.now() - started;
        return { laid, busy: took, took };
      }),
    Lay: ({ kind, text, bodies, regions, homes, ways, between, stood }) =>
      Effect.sync(() => {
        const started = performance.now();
        const worked = { since: started, busy: 0 };
        // After each `WORK` ms or more, a rest a quarter longer: the worker works no more than 4 ms in every 9.
        const pace = (): void => {
          // A claim or a move rests not at all: its player waits on it.
          if (kind === "take") return;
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
            return {
              laid: placing(home.ground, home.site, home.place, text, records, ways, stood ?? null, pace, between),
              home: 0,
            };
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
        // A land's holes filled: gated as a fill is (`holesRelay`), nothing else asked of it.
        if (kind === "holes") {
          const home = homes[0] === undefined ? null : homeOf(homes[0]);
          const filled =
            home === null
              ? { laid: { refused: "not_placed" as const, why: "No such home" }, held: [] }
              : holesRelay(home, text, records, pace);
          const laid =
            filled.held.length > 0
              ? { refused: "held" as const, why: `It would lose ${filled.held.join(", ")}` }
              : filled.laid;
          worked.busy += performance.now() - worked.since;
          return {
            laid: "refused" in laid ? laid : { ...laid, returned: laid.returned ?? [] },
            home: home === null ? null : 0,
            held: filled.held,
            said,
            busy: worked.busy,
            took: performance.now() - started,
          };
        }
        const { laid: made, home } = laidOf();
        // The sweep gates itself (12-11, the lead): a re-lay that would lose any progress is not written.
        // Every laying gates itself (12-11, the lead): the sweep's, and a claim's or a move's, which says why plainly.
        // The lane from the home's gate, where it is laid on one.
        const at = home === null ? undefined : homes[home];
        const there = at === undefined ? null : homeOf(at);
        const gates = there === null ? {} : gatesAt(there);
        const held = "refused" in made ? [] : lostOf(text, records, made, kind !== "take", gates);
        pace();
        const why = kind === "take" ? takeRefusal(text, records, held) : `It would lose ${held.join(", ")}`;
        // A claim's refusal is the claim route's own (`not_placed`, the reason said); the sweep's is `held`, by kind.
        const laid =
          held.length > 0 ? { refused: kind === "take" ? ("not_placed" as const) : ("held" as const), why } : made;
        worked.busy += performance.now() - worked.since;
        return {
          laid: "refused" in laid ? laid : { ...laid, returned: laid.returned ?? [] },
          home,
          held,
          said,
          busy: worked.busy,
          took: performance.now() - started,
        };
      }),
  }),
);

BunRuntime.runMain(Layer.launch(RpcServer.layer(Relaying).pipe(Layer.provide(handlers), Layer.provide(overWorker))));
