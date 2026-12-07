/**
 * The country's plan, kept and served (`docs/COUNTRY.md`, section 8). While the country is open
 * (`COUNTRY_OPEN`), Leaf keeps every part of the seed's plan as a file in the folder `plans` beside
 * the database (`plansDirectory`), each named as `packages/land`'s cache names it: the versions, the
 * plan's mark, the code's mark, the seed and the part. At start it looks which are there; the rest
 * are worked out one at a time, in the line's order (`line.ts`), on a thread of the plan's own
 * (`plan-thread.ts`), started only when a part is missing and let go once none is. Nothing of the
 * plan is worked out on the thread that serves, which only reads files that are there.
 *
 * A page asks for a part by the plan's mark, the seed and the part's name (`ask`, which the route
 * `route.ts` answers): kept, it is read and sent; not kept yet, it goes to the front of the line and
 * the page is told how many seconds to wait before it asks again; any other is none. While the
 * country is shut there is none of this: no thread, no folder, no route.
 *
 * Parts another build kept in the folder (another code's mark, plan or version: a release that
 * changed the land) are never read: Leaf lets them go at start, and says so: a warning where this
 * build's parts will be made ("The plans kept here are for another build: N parts will be made"),
 * else that they were let go and this build's plan is whole (`letOthersGo`). Where the plan must be
 * baked (`COUNTRY_PLAN_BAKED`, production's default), a part of this build's missing stops Leaf's
 * start with an error that says how many are kept and what to do, before anything is let go.
 */
import { COUNTRY_SEED, isPart, PARTS, STARTER } from "@sequoia-leaf/country";
import { codeMark, keptName, letGoOwn } from "@sequoia-leaf/land/cache";
import { Clock, Context, Deferred, Effect, Exit, FileSystem, Layer, Option, Scope } from "effect";
import { RpcClient, RpcWorker } from "effect/rpc";

import { AppConfig } from "../config.ts";
import { pool } from "../workers/platform.ts";
import { PlanLine } from "./line.ts";
import { Planning, PlanStart } from "./planning.ts";

/** What a page hears of a part: its bytes; that it is coming, and in how many seconds to ask again; or that this Leaf has no such part. */
export type Asked =
  | { readonly is: "kept"; readonly bytes: Uint8Array }
  | { readonly is: "coming"; readonly seconds: number }
  | { readonly is: "none" };

const NONE: Asked = { is: "none" };
const keptAnswer = (bytes: Uint8Array): Asked => ({ is: "kept", bytes });
const coming = (seconds: number): Asked => ({ is: "coming", seconds });

/** The country's plan as the route and whoever waits for it see it. */
export interface PlanParts {
  /** A part by the plan's mark, the seed and its name, as a page's path says them. */
  readonly ask: (mark: string, seed: string, part: string) => Effect.Effect<Asked>;
  /** Settles once every part is kept. */
  readonly whole: Effect.Effect<void>;
}

/** The country's plan, or none: the country is shut. None unless given. */
export const CountryPlan = Context.Reference<PlanParts | null>("leaf/CountryPlan", { defaultValue: () => null });

/** What keeping a part did, as the plan's thread says it. */
export interface Kept {
  readonly made: boolean;
  readonly ms: number;
  readonly heap: number;
}

/** What works the plan out: a part kept (`make`), and the order the parts still missing are best kept in (`order`). */
export interface Planner {
  readonly make: (part: string) => Effect.Effect<Kept, unknown>;
  readonly order: (parts: readonly string[]) => Effect.Effect<readonly string[], unknown>;
}

/** The plan's thread's module. */
const ENTRY = new URL("./plan-thread.ts", import.meta.url);

/** The plan's thread, for as long as the scope lasts: started with where parts are kept and the seed. */
export const threadPlanner = (dir: string, seed: number): Effect.Effect<Planner, unknown, Scope.Scope> =>
  Effect.gen(function* () {
    const started = pool(ENTRY, 1).pipe(
      Layer.provide(RpcWorker.layerInitialMessage(PlanStart, Effect.succeed({ dir, seed }))),
    );
    const context = yield* Layer.build(started);
    const client = yield* RpcClient.make(Planning).pipe(Effect.provideContext(context));
    return { make: (key) => client.Make({ key }), order: (keys) => client.Order({ keys }) };
  });

/** Where parts are kept, the seed, and what works them out (a thread of its own, but for tests). */
export interface Keeping {
  readonly dir: string;
  readonly seed: number;
  /** Whether the plan must be whole in `dir` as Leaf starts (`countryPlanBaked`): else Leaf does not start. */
  readonly baked?: boolean;
  readonly planner: (dir: string, seed: number) => Effect.Effect<Planner, unknown, Scope.Scope>;
}

/** The plan, kept in `dir` and served. */
export const planPartsIn = (keeping: Keeping) =>
  Layer.effect(CountryPlan)(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { dir, seed } = keeping;
      const code = codeMark();
      const fileOf = (part: string): string => `${dir}/${keptName(STARTER, seed, part, code)}`;
      const there = yield* Effect.forEach(
        PARTS,
        (part) => fs.exists(fileOf(part)).pipe(Effect.orElseSucceed(() => false)),
        {
          concurrency: 16,
        },
      );
      const line = new PlanLine(PARTS, new Set(PARTS.filter((_part, k) => there[k] === true)));
      // Parts kept here by another build (another code, plan or version): never read by this one.
      const mine = new Set(PARTS.map((part) => keptName(STARTER, seed, part, code)));
      const others = (yield* fs.readDirectory(dir).pipe(Effect.orElseSucceed((): string[] => []))).filter(
        (name) => PART_FILE.test(name) && !mine.has(name),
      );
      // A plan that must be baked and is not: Leaf does not start, and nothing in the folder is let go.
      if (keeping.baked === true && line.missing > 0) {
        const message =
          `The country is open, but ${dir} keeps ${PARTS.length - line.missing} of the ${PARTS.length} parts of this ` +
          `build's plan (code ${code}); files another build kept there: ${others.length}. Bake this build's plan and copy it ` +
          `in (\`bun packages/land/tools/bake.ts check --seed ${seed} <folder>\` passes), or set COUNTRY_PLAN_BAKED=false ` +
          `for Leaf to work the missing parts out itself.`;
        yield* Effect.logError(message).pipe(
          Effect.annotateLogs({ event: "plan_not_baked", missing: line.missing, other: others.length, code }),
        );
        return yield* Effect.die(new Error(message));
      }
      yield* letOthersGo(fs, dir, others, line.missing);
      const whole = yield* Deferred.make<void>();
      const woken = { wake: yield* Deferred.make<void>() };
      yield* Effect.forkScoped(keep(line, keeping, whole, woken));
      const mark = String(STARTER.planMark);
      const ask = (m: string, s: string, part: string): Effect.Effect<Asked> =>
        Effect.gen(function* () {
          if (m !== mark || s !== String(seed) || !isPart(part)) return NONE;
          if (line.isKept(part)) {
            const bytes = yield* fs.readFile(fileOf(part)).pipe(Effect.option);
            if (Option.isSome(bytes)) return keptAnswer(bytes.value);
            yield* Effect.logWarning("plan_part_lost").pipe(Effect.annotateLogs({ part }));
            line.lost(part);
          }
          line.asked(part);
          yield* Deferred.succeed(woken.wake, undefined);
          return coming(line.wait(part, yield* Clock.currentTimeMillis));
        });
      return { ask, whole: Deferred.await(whole) } satisfies PlanParts;
    }),
  );

/** What a kept part's file is named like, of whatever build (`keptName`). */
const PART_FILE = /^plan-.+\.bin$/;

/**
 * Another build's parts kept in the folder, let go at start whether or not this build makes a part
 * (a whole folder of this build's copied over an old one leaves the old files, and nothing is made to
 * let them go then), and said in the log: a warning where this build's parts will be made (`missing`
 * more than 0: players wait for them), else that the folder was cleared and the plan is whole.
 */
const letOthersGo = (fs: FileSystem.FileSystem, dir: string, others: readonly string[], missing: number) =>
  Effect.gen(function* () {
    if (others.length === 0) return;
    yield* Effect.forEach(others, (name) => fs.remove(`${dir}/${name}`).pipe(Effect.ignore), { concurrency: 16 });
    const said = { event: "plan_parts_other_build", other: others.length, missing };
    if (missing > 0)
      yield* Effect.logWarning(`The plans kept here are for another build: ${missing} parts will be made.`).pipe(
        Effect.annotateLogs(said),
      );
    else
      yield* Effect.logInfo(`Another build's plans let go (${others.length} files); this build's are all kept.`).pipe(
        Effect.annotateLogs(said),
      );
  });

/**
 * The parts not kept, worked out one at a time, for as long as the layer lasts: the front of the
 * line first; once the first parts are kept, the rest put in the plan's thread's order. The thread is
 * started for the first part missing, and let go when the line is empty. With nothing left it waits
 * to be woken (a part asked for that failed before). A part that fails is said in the log, and
 * whatever its thread left half done in the folder is let go.
 */
const keep = (
  line: PlanLine,
  keeping: Keeping,
  whole: Deferred.Deferred<void>,
  woken: { wake: Deferred.Deferred<void> },
) =>
  Effect.gen(function* () {
    const held: { scope: Scope.Closeable | null; planner: Planner | null } = { scope: null, planner: null };
    const planner = Effect.gen(function* () {
      if (held.planner !== null) return held.planner;
      const scope = yield* Scope.fork(yield* Effect.scope, "sequential");
      const made = yield* keeping.planner(keeping.dir, keeping.seed).pipe(Scope.provide(scope));
      [held.scope, held.planner] = [scope, made];
      return made;
    });
    const letGo = Effect.gen(function* () {
      if (held.scope !== null) yield* Scope.close(held.scope, Exit.void);
      [held.scope, held.planner] = [null, null];
    });
    yield* Effect.logInfo("plan_parts").pipe(Effect.annotateLogs({ missing: line.missing, seed: keeping.seed }));
    for (;;) {
      if (line.toOrder && line.rest.length > 0) {
        const order = yield* Effect.flatMap(planner, (p) => p.order(line.rest)).pipe(
          Effect.tapCause((cause) => Effect.logError("plan_order_failed", cause)),
          Effect.option,
        );
        line.ordered(Option.getOrElse(order, () => line.rest));
      }
      const part = line.next(yield* Clock.currentTimeMillis);
      if (part === null) {
        yield* letGo;
        yield* Deferred.succeed(whole, undefined);
        yield* Deferred.await(woken.wake);
        woken.wake = yield* Deferred.make<void>();
        continue;
      }
      yield* Effect.flatMap(planner, (p) => p.make(part)).pipe(
        Effect.matchCauseEffect({
          onSuccess: (kept) =>
            Effect.suspend(() => {
              line.kept(part, kept.ms, kept.made);
              return Effect.logInfo("plan_part_kept").pipe(
                Effect.annotateLogs({ part, made: kept.made, ms: kept.ms, heap: kept.heap, missing: line.missing }),
              );
            }),
          onFailure: (cause) =>
            Effect.sync(() => {
              line.failed();
              letGoOwn(keeping.dir);
            }).pipe(Effect.andThen(Effect.logError("plan_part_failed", cause)), Effect.annotateLogs({ part })),
        }),
      );
    }
  }).pipe(Effect.scoped);

/**
 * The country's plan while the country is open, kept where the settings say (beside the database)
 * and worked out by `planner` (a thread of its own, but for tests); none while it is shut.
 */
export const countryPlanOf = (planner: Keeping["planner"] = threadPlanner) =>
  Layer.unwrap(
    AppConfig.useSync(({ countryOpen, plansDirectory, countryPlanBaked }) =>
      countryOpen
        ? planPartsIn({ dir: plansDirectory, seed: COUNTRY_SEED, planner, baked: countryPlanBaked })
        : Layer.empty,
    ),
  );
