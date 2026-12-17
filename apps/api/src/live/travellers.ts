import type { PlayerId } from "@sequoia-leaf/core";
import { isBook } from "@sequoia-leaf/core/field.ts";
import { FINISHES } from "@sequoia-leaf/country/city/buggy.ts";
import type { Fighter } from "@sequoia-leaf/country/city/fighter.ts";
import { Cause, Effect, Queue, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const Journal = Schema.Struct({
  book: Schema.declare(isBook),
  hat: Schema.NullOr(Schema.Literals(["rust", "pine", "straw"])),
  met: Schema.Array(Schema.String),
  supper: Schema.Boolean,
  tune: Schema.Boolean,
  parking: Schema.NullOr(Schema.Struct({ x: Schema.Finite, y: Schema.Finite, angle: Schema.Finite })),
});
const Profile = Schema.Struct({
  journal: Schema.NullOr(Schema.fromJsonString(Journal)),
  paint: Schema.NullOr(Schema.Literals(FINISHES)),
});
type Saved = typeof Profile.Type;
type Entry = Saved & { sites: readonly number[] };
type Job = { player: PlayerId } & ({ open: (entry: Entry | null) => void } | { journal: string });

export function remember(p: Fighter): string {
  const { visit, car } = p.walk;
  return JSON.stringify({
    book: p.book,
    hat: visit.hat,
    met: [...visit.met],
    supper: visit.supper,
    tune: visit.tune,
    parking: car ? { x: car.x, y: car.y, angle: car.angle } : null,
  } satisfies typeof Journal.Type);
}

/** One ordered queue off the clock. Leaving and returning in the same tick
 * still opens the book just written. A failed read never replaces a real book. */
export const travellers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const queue = yield* Queue.unbounded<Job>();
  const load = SqlSchema.findAll({
    Request: Schema.String,
    Result: Profile,
    execute: (player) => sql`SELECT
      (SELECT journal FROM works_travellers WHERE player_id=${player}) AS journal,
      (SELECT paint FROM works_buggies WHERE player_id=${player}) AS paint`,
  });
  const gates = SqlSchema.findAll({
    Request: Schema.String,
    Result: Schema.Struct({ site: Schema.Int }),
    execute: (player) => sql`SELECT site FROM world_homes WHERE player_id=${player}
      UNION ALL SELECT site FROM world_outposts WHERE player_id=${player}`,
  });
  const save = (player: PlayerId, journal: string) => sql`
    INSERT INTO works_travellers (player_id,journal) VALUES (${player},${journal})
    ON CONFLICT(player_id) DO UPDATE SET journal=excluded.journal`;
  const unsaved = new Map<PlayerId, string>();
  const run = (job: Job) =>
    Effect.gen(function* () {
      const { player } = job;
      const pending = "journal" in job ? job.journal : unsaved.get(player);
      if (pending) {
        unsaved.set(player, pending);
        yield* save(player, pending).pipe(Effect.retry({ times: 2 }));
        unsaved.delete(player);
      }
      if ("open" in job) {
        const [profile] = yield* load(player);
        const sites = yield* gates(player);
        job.open(profile ? { ...profile, sites: sites.map((g) => g.site) } : null);
      }
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.gen(function* () {
          if (Cause.hasInterruptsOnly(cause)) return yield* Effect.interrupt;
          yield* Effect.logWarning("Could not read or write a Works field book");
          if ("open" in job) job.open(null);
        }),
      ),
    );
  yield* Effect.forkScoped(Effect.forever(Effect.flatMap(Queue.take(queue), run)));
  return (job: Job) => {
    Queue.offerUnsafe(queue, job);
  };
});
