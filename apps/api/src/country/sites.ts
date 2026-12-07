/**
 * The country's sites on Leaf (`docs/COUNTRY.md` 8): which home sites of an open town hold a yard,
 * the capital's second-kind sites that do, and a site's land, worked out off the thread that serves
 * on the sites' thread (`site-thread.ts`, started at the first question and kept), never here.
 *
 * What takes seconds is never waited for (`Asked`): an open town's sites, which of them hold a yard
 * that has reached past the first ring, and the capital's second-kind sites that hold one are each
 * answered "coming, ask again in so many seconds" while the thread works them out, then kept: the
 * sites for good (the plan never changes), what holds which yard for the `HOLDINGS_KEPT` asked last,
 * by the town and the plots the yard has reached. A site's land (a few hundred milliseconds, 1.6 s
 * for the largest second-kind site) is waited for, when a home is taken. A part of the plan Leaf has
 * not kept yet is "coming" too, until the plan's thread has kept it.
 */
import { composeSiteMap, COUNTRY_SEED, driveOf, type End, OPEN_TOWNS, type SiteRecord } from "@sequoia-leaf/country";
import { Cause, Context, Duration, Effect, Layer, Scope } from "effect";
import { RpcClient, RpcWorker } from "effect/rpc";

import { AppConfig } from "../config.ts";
import { type Recent, recent } from "../play/recent.ts";
import { pool } from "../workers/platform.ts";
import {
  type Drive,
  type Ends,
  type Made,
  orMissing,
  type Routed,
  type SiteBox,
  type SiteWork,
  type Takeable,
  type Way,
} from "./site-work.ts";
import { SitesStart, Siting } from "./siting.ts";

/** What a question of the sites' thread came to: its answer, or the part of the plan it needs that Leaf has not kept yet. */
export type Worked<A> = A | { readonly missing: string };

/** What answers the questions: the sites' thread, or the work in this thread, for tests. */
export interface SiteWorker {
  readonly homes: (town: number) => Effect.Effect<Worked<{ readonly sites: readonly SiteBox[] }>, unknown>;
  readonly holding: (
    town: number,
    reached: readonly string[],
  ) => Effect.Effect<Worked<{ readonly sites: readonly number[] }>, unknown>;
  readonly seconds: (
    reached: readonly string[],
  ) => Effect.Effect<Worked<{ readonly sites: readonly SiteBox[] }>, unknown>;
  readonly land: (site: number, reached: readonly string[]) => Effect.Effect<Worked<Made>, unknown>;
  readonly outposts: (town: number) => Effect.Effect<Worked<{ readonly sites: readonly SiteBox[] }>, unknown>;
  readonly outpostLand: (site: number) => Effect.Effect<Worked<Made>, unknown>;
  readonly routeLength: (from: number, to: number) => Effect.Effect<Worked<Routed>, unknown>;
  /** The towns open for outposts, the nearest the capital first (`SiteWork.outpostTowns`). */
  readonly outpostTowns: () => Effect.Effect<Worked<{ readonly towns: readonly number[] }>, unknown>;
  /** Every drive's ends (`SiteWork.ends`). */
  readonly ends: () => Effect.Effect<Worked<Ends>, unknown>;
  /** Whether a site may be taken as a home or as an outpost (`SiteWork.takeable`). */
  readonly takeable: (site: number, as: "home" | "outpost") => Effect.Effect<Worked<Takeable>, unknown>;
  /** The drive from a home's site to each home site of a town open for outposts (`SiteWork.drives`). */
  readonly drives: (from: number, town: number) => Effect.Effect<Worked<{ readonly sites: readonly Drive[] }>, unknown>;
  /** A town's sites far out, made from their land records (`composeSiteMap`). */
  readonly siteMap: (sites: readonly SiteRecord[]) => Effect.Effect<Uint8Array, unknown>;
}

/** What a town's map is asked with: whether its list is whole (every natural land made), the time, and how its records are read. */
export interface SiteMapAsked {
  readonly whole: boolean;
  readonly now: number;
  readonly records: Effect.Effect<readonly SiteRecord[]>;
}

/** A town's map to serve, its list's own (`current`) or the last made; or when to ask again before there is one. */
export type SiteMapAnswer =
  | { readonly is: "map"; readonly bytes: Uint8Array; readonly current: boolean }
  | { readonly is: "coming"; readonly seconds: number };

/** What is worked out off the thread: kept, or coming, and in how many seconds to ask again. */
export type Asked<A> = { readonly is: "kept"; readonly value: A } | { readonly is: "coming"; readonly seconds: number };

/** A site's land as the sites give it (`Sites.land`): as the thread made it (`Made`), or none, Leaf could not make it. */
export type Taking = Made | { readonly refused: "not_made" };
/** A site's land Leaf could not make (`Sites.land`): the take refused in words, never a fault. */
const NOT_MADE: Taking = { refused: "not_made" };
/** What a take is told where Leaf could not make the site's land: a site to pass by. */
export const LAND_NOT_MADE = "This site's land could not be made. Choose another site.";
/** In how many seconds a page asks again for what is being worked out. */
export const ASK_AGAIN = 2;
/** How many towns' maps of their sites far out Leaf holds besides those open for homes (each kept for good, the capital's 13.7 MB): one each, for those asked for last. */
export const SITE_MAPS_KEPT = 4;
/** The least time between two makings of one town's map, its list changed: a home taken a second makes one map in ten. */
export const REMAKE_MS = 10_000;
/** How many answers of which sites hold a yard Leaf keeps: those asked for last. */
export const HOLDINGS_KEPT = 256;

export interface Sites {
  /** The home sites of an open town (none for one not open), kept for good once known. */
  readonly homes: (town: number) => Effect.Effect<Asked<readonly SiteBox[]>>;
  /** The ids of an open town's home sites that hold a yard that has reached these plots. */
  readonly holding: (town: number, reached: readonly string[]) => Effect.Effect<Asked<ReadonlySet<number>>>;
  /** The capital's second-kind sites that hold a yard that has reached these plots. */
  readonly seconds: (reached: readonly string[]) => Effect.Effect<Asked<readonly SiteBox[]>>;
  /** A site's land as a record, for a yard that has reached these plots; coming while a part it needs is not kept. */
  readonly land: (site: number, reached: readonly string[]) => Effect.Effect<Taking | { readonly coming: number }>;
  /** The home sites of a town open for outposts (none for another), kept for good once known. */
  readonly outposts: (town: number) => Effect.Effect<Asked<readonly SiteBox[]>>;
  /** A home site's land as an outpost, as a record; coming while a part it needs is not kept. */
  readonly outpostLand: (site: number) => Effect.Effect<Taking | { readonly coming: number }>;
  /** Whether Leaf could not make a site's land since it began: such a site is offered no more (`land`). */
  readonly unmade: (site: number) => boolean;
  /**
   * Whether a site may be taken as a home or as an outpost: its box, or why not; coming while a part it
   * needs is not kept. The one check a take makes of its site, whichever way its land then comes.
   */
  readonly takeable: (site: number, as: "home" | "outpost") => Effect.Effect<Takeable | { readonly coming: number }>;
  /** A cart route between two home sites' gates: its length in tiles, its legs' and the towns at its ends (nulls where none is known); coming while a part it needs is not kept. */
  readonly routeLength: (from: number, to: number) => Effect.Effect<Routed | { readonly coming: number }>;
  /**
   * The drive from a home's site (`from`) to each home site of a town open for outposts, by lane and
   * road (`SiteWork.drives`), its lanes' and roads' tiles by site, null where none joins them: kept, for the
   * `HOLDINGS_KEPT` town and home asked for last; coming while worked out on the sites' thread.
   */
  readonly drives: (from: number, town: number) => Effect.Effect<Asked<ReadonlyMap<number, Way | null>>>;
  /** The towns open for outposts, the nearest the capital first: kept for good once known. */
  readonly outpostTowns: Effect.Effect<Asked<readonly number[]>>;
  /** Every drive's ends, worked out once on the sites' thread and kept for good: once kept, `drives` says each drive between towns at once from them. */
  readonly ends: Effect.Effect<Asked<DriveEnds>>;
  /**
   * A town's sites far out for its lands list as it stands (`key`): its own map once made; meanwhile
   * the last one made for the town, else when to ask again. Made on the sites' thread from the records
   * `asked.records` reads (read only by the one making), only for a whole list and at most once in
   * `REMAKE_MS`; one map held for each of the `SITE_MAPS_KEPT` towns asked for last, and no others.
   */
  readonly siteMap: (town: number, key: string, asked: SiteMapAsked) => Effect.Effect<SiteMapAnswer>;
}

/** The country's sites, or none: the country is shut. None unless given. */
export const CountrySites = Context.Reference<Sites | null>("leaf/CountrySites", { defaultValue: () => null });

/** The sites' thread's module. */
const ENTRY = new URL("./site-thread.ts", import.meta.url);

/** The sites' thread, for as long as the scope lasts: started with where parts are kept and the seed. */
export const threadSites = (dir: string, seed: number): Effect.Effect<SiteWorker, unknown, Scope.Scope> =>
  Effect.gen(function* () {
    const started = pool(ENTRY, 1).pipe(
      Layer.provide(RpcWorker.layerInitialMessage(SitesStart, Effect.succeed({ dir, seed }))),
    );
    const client = yield* RpcClient.make(Siting).pipe(Effect.provideContext(yield* Layer.build(started)));
    return {
      homes: (town) => client.Homes({ town }),
      holding: (town, reached) => client.Holding({ town, reached }),
      seconds: (reached) => client.Seconds({ reached }),
      land: (site, reached) => client.Land({ site, reached }),
      outposts: (town) => client.OutpostSites({ town }),
      outpostLand: (site) => client.OutpostLand({ site }),
      routeLength: (from, to) => client.RouteLength({ from, to }),
      drives: (from, town) => client.Drives({ from, town }),
      outpostTowns: () => client.OutpostTowns({}),
      ends: () => client.Ends({}),
      takeable: (site, as) => client.Takeable({ site, as }),
      siteMap: (sites) => Effect.map(client.SiteMap({ sites }), (got) => got.bytes),
    };
  });

/** The sites' work done on the thread that asks (for tests, on a region of their own). */
export const workHere = (work: SiteWork): SiteWorker => ({
  homes: (town) => Effect.sync(() => orMissing(() => ({ sites: work.homes(town) }))),
  holding: (town, reached) => Effect.sync(() => orMissing(() => ({ sites: work.holding(town, reached) }))),
  seconds: (reached) => Effect.sync(() => orMissing(() => ({ sites: work.seconds(reached) }))),
  land: (site, reached) => Effect.sync(() => orMissing(() => work.land(site, reached))),
  outposts: (town) => Effect.sync(() => orMissing(() => ({ sites: work.outposts(town) }))),
  outpostLand: (site) => Effect.sync(() => orMissing(() => work.outpostLand(site))),
  routeLength: (from, to) => Effect.sync(() => orMissing(() => work.routeLength(from, to))),
  drives: (from, town) => Effect.sync(() => orMissing(() => ({ sites: work.drives(from, town) }))),
  outpostTowns: () => Effect.sync(() => orMissing(() => ({ towns: work.outpostTowns() }))),
  ends: () => Effect.sync(() => orMissing(() => work.ends())),
  takeable: (site, as) => Effect.sync(() => orMissing(() => work.takeable(site, as))),
  siteMap: (sites) => Effect.sync(() => composeSiteMap(sites)),
});

/** Every drive's ends as the serving thread holds them: each site's end, a town's sites in its order, and the roads between towns by `from>to`. */
export interface DriveEnds {
  readonly ends: ReadonlyMap<number, End>;
  readonly byTown: ReadonlyMap<number, readonly number[]>;
  readonly roads: ReadonlyMap<string, number | null>;
  /** The towns left out (their parts not kept when the ends were worked out): their drives are worked out as asked. */
  readonly leftOut: ReadonlySet<number>;
}

/** The sites' thread's ends as held (`DriveEnds`). */
const endsOf = (got: Ends): DriveEnds => {
  const byTown = new Map<number, number[]>();
  for (const e of got.ends) {
    const sites = byTown.get(e.town) ?? [];
    sites.push(e.site);
    byTown.set(e.town, sites);
  }
  return {
    ends: new Map(got.ends.map((e) => [e.site, { town: e.town, length: e.length }])),
    byTown,
    roads: new Map(got.roads.map((r) => [`${r.from}>${r.to}`, r.length])),
    leftOut: new Set(got.leftOut),
  };
};

/** Each drive from a home's site to a town's sites, from every drive's ends (`driveOf`); none where they do not say it (a home in that town, or a pair of towns not kept), and it is worked out instead. */
function drivesFrom(table: DriveEnds, from: number, town: number): ReadonlyMap<number, Way | null> | null {
  const start = table.ends.get(from);
  const roads = start === undefined ? undefined : table.roads.get(`${start.town}>${town}`);
  if (start === undefined || start.town === town || roads === undefined || table.leftOut.has(town)) return null;
  const said = new Map<number, Way | null>();
  for (const site of table.byTown.get(town) ?? []) {
    const end = table.ends.get(site);
    said.set(site, end === undefined || roads === null ? null : driveOf(start, end, roads));
  }
  return said;
}

/** The key a yard's reach is kept under: its plots, in order. */
const reachKey = (reached: readonly string[]): string => reached.toSorted().join(",");

/** The answers of one kind of question kept, by key: the `HOLDINGS_KEPT` asked for last. */
interface Slots<A> {
  readonly kind: string;
  readonly kept: Recent<A>;
}

const isMissing = <A>(v: Worked<A>): v is { readonly missing: string } =>
  typeof v === "object" && v !== null && "missing" in v;

/**
 * Towns' maps far out (`Sites.siteMap`), made on the sites' thread (`started`) in `scope`, each making
 * once in `working`: a town's map is megabytes, so one is held for each of the `SITE_MAPS_KEPT` towns
 * asked for last, with its list's key and when it was made.
 */
function siteMapsOn(started: Effect.Effect<SiteWorker, unknown>, scope: Scope.Scope, working: Set<string>) {
  type Held = { readonly key: string; readonly bytes: Uint8Array; readonly at: number };
  // A town open for homes keeps its map for good (every new member asks the capital's); the rest, the last asked.
  const pinned = new Map<string, Held>();
  const last = recent<Held>(SITE_MAPS_KEPT);
  const maps = {
    get: (key: string): Held | undefined => pinned.get(key) ?? last.get(key),
    set: (key: string, held: Held): void => {
      if (OPEN_TOWNS.includes(Number(key))) pinned.set(key, held);
      else last.set(key, held);
    },
  };
  return (town: number, key: string, asked: SiteMapAsked): Effect.Effect<SiteMapAnswer> =>
    Effect.suspend(() => {
      const had = maps.get(String(town));
      if (had?.key === key) return Effect.succeed({ is: "map", bytes: had.bytes, current: true });
      const meanwhile: SiteMapAnswer =
        had === undefined ? { is: "coming", seconds: ASK_AGAIN } : { is: "map", bytes: had.bytes, current: false };
      const making = `sitemap:${town}:${key}`;
      if (!asked.whole || (had !== undefined && asked.now - had.at < REMAKE_MS) || working.has(making))
        return Effect.succeed(meanwhile);
      working.add(making);
      // Said in the log with how long its records took to read and the thread to make it: what a map costs.
      const made = Effect.gen(function* () {
        const w = yield* started;
        const [read, got] = yield* Effect.timed(asked.records);
        const [composing, bytes] = yield* Effect.timed(w.siteMap(got));
        yield* Effect.logInfo("country_site_map").pipe(
          Effect.annotateLogs({
            town,
            sites: got.length,
            bytes: bytes.length,
            readMs: Math.round(Duration.toMillis(read)),
            madeMs: Math.round(Duration.toMillis(composing)),
          }),
        );
        return bytes;
      }).pipe(
        Effect.matchCauseEffect({
          onSuccess: (bytes) => Effect.sync(() => maps.set(String(town), { key, bytes, at: asked.now })),
          onFailure: (cause) => Effect.logError("country_sites_failed", cause),
        }),
        Effect.ensuring(Effect.sync(() => working.delete(making))),
      );
      return Effect.as(Effect.forkIn(made, scope), meanwhile);
    });
}

/**
 * Lands as the sites give them (`Sites.land`, `outpostLand`): what the thread made of a site's land,
 * or coming for a part it needs that is not kept; or, where it could not be made (a fault in making it,
 * or in the thread), refused, said in the log, and the site kept among those `unmade` since Leaf
 * began, which are offered no more (`offerable`: the second-kind sites and a town's outposts; a town's
 * homes by `Sites.unmade`) until a Leaf that makes them begins. Making a land never fails the call.
 */
function landsMade(started: Effect.Effect<SiteWorker, unknown>) {
  const unmade = new Set<number>();
  const made = (site: number, work: (w: SiteWorker) => Effect.Effect<Worked<Made>, unknown>) =>
    Effect.flatMap(started, work).pipe(
      Effect.map((got): Taking | { readonly coming: number } => (isMissing(got) ? { coming: ASK_AGAIN } : got)),
      Effect.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause)
          ? Effect.interrupt
          : Effect.logError("country_land_not_made", cause).pipe(
              Effect.annotateLogs({ site }),
              Effect.andThen(Effect.sync(() => void unmade.add(site))),
              Effect.as(NOT_MADE),
            ),
      ),
    );
  const offerable = (boxes: readonly SiteBox[]): readonly SiteBox[] => boxes.filter((b) => !unmade.has(b.site));
  return { made, offerable, unmade: (site: number) => unmade.has(site) };
}

/**
 * A question kept in `slots`: its answer if worked out; else coming, and worked out on the thread
 * (`started`, in `scope`) meanwhile, once (asked again while it is, it is coming still: `working`).
 * A part not kept yet, or a thread that failed (logged), leaves nothing kept, so the next ask works it
 * out again.
 */
function askOn(started: Effect.Effect<SiteWorker, unknown>, scope: Scope.Scope, working: Set<string>) {
  return <W, A>(
    slots: Slots<A>,
    key: string,
    work: (w: SiteWorker) => Effect.Effect<Worked<W>, unknown>,
    read: (w: W) => A,
  ): Effect.Effect<Asked<A>> =>
    Effect.suspend((): Effect.Effect<Asked<A>> => {
      const had = slots.kept.get(key);
      if (had !== undefined) return Effect.succeed({ is: "kept", value: had });
      const coming: Asked<A> = { is: "coming", seconds: ASK_AGAIN };
      const asked = `${slots.kind}:${key}`;
      if (working.has(asked)) return Effect.succeed(coming);
      working.add(asked);
      const kept = Effect.flatMap(started, work).pipe(
        Effect.matchCauseEffect({
          onSuccess: (got) => Effect.sync(() => (isMissing(got) ? undefined : slots.kept.set(key, read(got)))),
          onFailure: (cause) => Effect.logError("country_sites_failed", cause),
        }),
        Effect.ensuring(Effect.sync(() => working.delete(asked))),
      );
      return Effect.as(Effect.forkIn(kept, scope), coming);
    });
}

/**
 * A drive's answer (`Sites.drives`): said at once from every drive's ends where they are kept (`ends`);
 * else worked out for the town and the home on the sites' thread (`drives`), the ends set going
 * meanwhile for the next ask.
 */
function drivesOn(
  ask: ReturnType<typeof askOn>,
  drives: Slots<ReadonlyMap<number, Way | null>>,
  ends: Slots<DriveEnds>,
  endsAsk: Effect.Effect<Asked<DriveEnds>>,
) {
  return (from: number, town: number): Effect.Effect<Asked<ReadonlyMap<number, Way | null>>> =>
    Effect.gen(function* () {
      const table = ends.kept.get("");
      const said = table === undefined ? null : drivesFrom(table, from, town);
      if (said !== null) return { is: "kept" as const, value: said };
      if (table === undefined) yield* endsAsk;
      return yield* ask(
        drives,
        `${town}:${from}`,
        (w) => w.drives(from, town),
        (got) => new Map(got.sites.map((d) => [d.site, d.way])),
      );
    });
}

/** The sites, worked out by `worker` (started at the first question, and kept for as long as the layer lasts). */
export const sitesOn = (worker: Effect.Effect<SiteWorker, unknown, Scope.Scope>) =>
  Layer.effect(CountrySites)(
    Effect.gen(function* () {
      const scope = yield* Effect.scope;
      const held: { worker: SiteWorker | null } = { worker: null };
      const started = Effect.suspend(() =>
        held.worker === null
          ? Effect.tap(Scope.provide(worker, scope), (made) => Effect.sync(() => void (held.worker = made)))
          : Effect.succeed(held.worker),
      );
      /** The questions being worked out, by kind and key: held apart from what is kept, and let go as each is answered. */
      const working = new Set<string>();
      const ask = askOn(started, scope, working);
      const homes: Slots<readonly SiteBox[]> = { kind: "homes", kept: recent(HOLDINGS_KEPT) };
      const holdings: Slots<ReadonlySet<number>> = { kind: "holding", kept: recent(HOLDINGS_KEPT) };
      const seconds: Slots<readonly SiteBox[]> = { kind: "seconds", kept: recent(HOLDINGS_KEPT) };
      const outposts: Slots<readonly SiteBox[]> = { kind: "outposts", kept: recent(HOLDINGS_KEPT) };
      const drives: Slots<ReadonlyMap<number, Way | null>> = { kind: "drives", kept: recent(HOLDINGS_KEPT) };
      const towns: Slots<readonly number[]> = { kind: "towns", kept: recent(1) };
      const ends: Slots<DriveEnds> = { kind: "ends", kept: recent(1) };
      const endsAsk = ask(ends, "", (w) => w.ends(), endsOf);
      const siteMap = siteMapsOn(started, scope, working);
      const lands = landsMade(started);
      const made = lands.made;
      const offerable = lands.offerable;
      return {
        homes: (town) =>
          ask(
            homes,
            String(town),
            (w) => w.homes(town),
            (got) => got.sites,
          ),
        holding: (town, reached) =>
          ask(
            holdings,
            `${town}:${reachKey(reached)}`,
            (w) => w.holding(town, reached),
            (got) => new Set(got.sites),
          ),
        seconds: (reached) =>
          Effect.map(
            ask(
              seconds,
              reachKey(reached),
              (w) => w.seconds(reached),
              (got) => got.sites,
            ),
            (got) => (got.is === "kept" ? { is: "kept", value: offerable(got.value) } : got),
          ),
        land: (site, reached) => made(site, (w) => w.land(site, reached)),
        outposts: (town) =>
          Effect.map(
            ask(
              outposts,
              String(town),
              (w) => w.outposts(town),
              (got) => got.sites,
            ),
            (got) => {
              if (got.is !== "kept") return got;
              // A town the ends left out has its part now: they are made again at the next drive asked.
              if (ends.kept.get("")?.leftOut.has(town) === true) ends.kept.drop("");
              return { is: "kept", value: offerable(got.value) };
            },
          ),
        outpostLand: (site) => made(site, (w) => w.outpostLand(site)),
        unmade: lands.unmade,
        outpostTowns: ask(
          towns,
          "",
          (w) => w.outpostTowns(),
          (got) => got.towns,
        ),
        ends: endsAsk,
        drives: drivesOn(ask, drives, ends, endsAsk),
        takeable: (site, as) =>
          Effect.flatMap(started, (w) => w.takeable(site, as)).pipe(
            Effect.map((got) => (isMissing(got) ? { coming: ASK_AGAIN } : got)),
            Effect.orDie,
          ),
        routeLength: (from, to) =>
          Effect.flatMap(started, (w) => w.routeLength(from, to)).pipe(
            Effect.map((got) => (isMissing(got) ? { coming: ASK_AGAIN } : got)),
            Effect.orDie,
          ),
        siteMap,
      } satisfies Sites;
    }),
  );

/** The country's sites while the country is open, on a thread of their own (but for tests); none while it is shut. */
export const countrySitesOf = (
  worker: (dir: string, seed: number) => Effect.Effect<SiteWorker, unknown, Scope.Scope> = threadSites,
) =>
  Layer.unwrap(
    AppConfig.useSync(({ countryOpen, plansDirectory }) =>
      countryOpen ? sitesOn(worker(plansDirectory, COUNTRY_SEED)) : Layer.empty,
    ),
  );
