import type { PlayerId } from "@sequoia-leaf/core";
import { isHat } from "@sequoia-leaf/core/places.ts";
import { FINISHES } from "@sequoia-leaf/country/city/buggy.ts";
import type { Fighter } from "@sequoia-leaf/country/city/fighter.ts";
import {
  collectPiece,
  type FieldBook,
  gearName,
  isVehicle,
  type Piece,
  pieces,
  type Product,
  products,
  readBook,
  startingGear,
  wearPiece,
} from "@sequoia-leaf/factory/field.ts";
import { Cause, Effect, Queue, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const model = Schema.declare(isVehicle);
const Journal = Schema.Struct({
  book: Schema.Unknown,
  hat: Schema.NullOr(Schema.declare(isHat)),
  met: Schema.Array(Schema.String),
  supper: Schema.Boolean,
  tune: Schema.Boolean,
  keys: Schema.optional(Schema.Array(Schema.Struct({ model, paint: Schema.Literals(FINISHES) }))),
  parking: Schema.NullOr(
    Schema.Struct({ model: Schema.optional(model), x: Schema.Finite, y: Schema.Finite, angle: Schema.Finite }),
  ),
});
export const TravellerProfile = Schema.Struct({
  journal: Schema.NullOr(Schema.fromJsonString(Journal)),
  paint: Schema.NullOr(Schema.Literals(FINISHES)),
});
type Saved = typeof TravellerProfile.Type;
export type Entry = Saved & { journal: typeof Journal.Type & { book: FieldBook }; sites: readonly number[] };
type Job = { player: PlayerId } & (
  | { open: (entry: Entry | null) => void; wear?: Piece | undefined }
  | { journal: string; saved?: () => void }
  | { inventory: (delivered: Product[] | null) => void }
);

export function remember(p: Fighter): string {
  const { visit, car, keys } = p.walk;
  return JSON.stringify({
    book: p.book,
    hat: visit.hat,
    met: [...visit.met],
    supper: visit.supper,
    tune: visit.tune,
    ...(keys.length ? { keys } : {}),
    parking: car ? { model: car.model, x: car.x, y: car.y, angle: car.angle } : null,
  } satisfies typeof Journal.Type);
}

/** One ordered queue off the clock. Leaving and returning in the same tick
 * still opens the book just written. A failed read never replaces a real book. */
export const travellers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const queue = yield* Queue.unbounded<Job>();
  const load = SqlSchema.findAll({
    Request: Schema.String,
    Result: TravellerProfile,
    execute: (player) => sql`SELECT
      (SELECT journal FROM works_travellers WHERE player_id=${player}) AS journal,
      (SELECT paint FROM works_buggies WHERE player_id=${player}) AS paint`,
  });
  // Only Leaf's committed arrivals count. A recipe alone, a preview, a
  // blueprint or a belt item in flight cannot add anything to a wardrobe.
  const delivered = SqlSchema.findAll({
    Request: Schema.String,
    Result: Schema.Struct({ good: Schema.String }),
    execute: (player) => sql`SELECT d.key AS good
      FROM play_state p, json_each(p.state, '$.depot') d
      WHERE p.game='works' AND p.player_id=${player} AND d.key GLOB 'field*' AND d.value>0
      AND EXISTS(SELECT 1 FROM json_each(p.state,'$.done') g WHERE g.value=d.key)`,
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
        if ("journal" in job) job.saved?.();
      }
      if ("inventory" in job) {
        const goods = yield* delivered(player);
        job.inventory(products.filter((id) => goods.some((g) => g.good === gearName(id))));
        return;
      }
      if ("open" in job) {
        const [profile] = yield* load(player);
        if (!profile) {
          job.open(null);
          return;
        }
        const saved = profile.journal ?? {
          book: startingGear(),
          hat: null,
          met: [],
          supper: false,
          tune: false,
          parking: null,
        };
        const book = readBook(saved.book);
        if (!book) {
          job.open(null);
          return;
        }
        const journal = { ...saved, book };
        const goods = yield* delivered(player);
        let changed = false;
        for (const row of goods) {
          const piece = pieces.find((p) => gearName(p) === row.good);
          if (piece && collectPiece(book, piece)) changed = true;
        }
        // Select under the same queue as walking in and leaving. A rapid
        // change to a second slot must include the first choice on disk.
        if (job.wear && !Object.values(book.outfit).includes(job.wear) && wearPiece(book, job.wear)) changed = true;
        if (changed) yield* save(player, JSON.stringify(journal)).pipe(Effect.retry({ times: 2 }));
        const sites = yield* gates(player);
        job.open({ ...profile, journal, sites: sites.map((g) => g.site) });
      }
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.gen(function* () {
          if (Cause.hasInterruptsOnly(cause)) return yield* Effect.interrupt;
          yield* Effect.logWarning("Could not update a Works traveller");
          if ("open" in job) job.open(null);
          if ("inventory" in job) job.inventory(null);
        }),
      ),
    );
  yield* Effect.forkScoped(Effect.forever(Effect.flatMap(Queue.take(queue), run)));
  return (job: Job) => {
    Queue.offerUnsafe(queue, job);
  };
});
