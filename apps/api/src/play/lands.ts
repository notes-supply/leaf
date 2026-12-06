/**
 * The land records Leaf keeps (`works_lands`, `docs/COUNTRY.md` 7.4 and 8): each the land a yard
 * stands on where that land is its own, a site's, as the rules write it (`landText`), named by the
 * SHA-256 of its text in hex, written once and never changed. The play service gives a state the
 * records it names (`Played.needs`, `Played.read`); a page fetches one by its id (`GET /land/<id>`,
 * `land-route.ts`). Empty until the country opens: no yard names one.
 *
 * A record read is held in memory, as it never changes: the `RECORDS_HELD` asked for last, each
 * one's text (20 KB for a land of 250 by 220 tiles, 57 KB for 500 by 450). The games hold what
 * they read of each as many (`played`), so that a record is read from the database and by its
 * game once while it is in use, however often the yards on it are read.
 */
import { createHash } from "node:crypto";

import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { type Named, RECORDS_HELD } from "./games.ts";
import { recent } from "./recent.ts";

/** A land record's id: the SHA-256 of its text, in hex. */
export const landId = (text: string): string => createHash("sha256").update(text).digest("hex");

export class LandRecords extends Context.Service<
  LandRecords,
  {
    /** The records `ids` name, each one's text by its id; or the first of them that Leaf does not have. */
    readonly named: (ids: readonly string[]) => Effect.Effect<Named>;
    /** Keeps a record, made `now`, and says its id: the SHA-256 of its text. A record kept already stays as it was. */
    readonly keep: (body: string, now: number) => Effect.Effect<string>;
  }
>()("leaf/LandRecords") {
  static readonly layer = Layer.effect(
    LandRecords,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const held = recent<string>(RECORDS_HELD);
      const find = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: Schema.Struct({ body: Schema.String }),
        execute: (id) => sql`SELECT body FROM works_lands WHERE id = ${id}`,
      });
      /** A record's text, from memory or else the database; none for one Leaf does not have. */
      const textOf = (id: string) => {
        const known = held.get(id);
        if (known !== undefined) return Effect.succeed(Option.some(known));
        return find(id).pipe(
          Effect.orDie,
          Effect.map(Option.map((row) => row.body)),
          Effect.tap((text) => Effect.sync(() => Option.map(text, (body) => held.set(id, body)))),
        );
      };
      return LandRecords.of({
        named: (ids) =>
          Effect.gen(function* () {
            const records = new Map<string, string>();
            for (const id of ids) {
              const text = yield* textOf(id);
              if (Option.isNone(text)) return { missing: id };
              records.set(id, text.value);
            }
            return { records };
          }),
        keep: (text, now) =>
          Effect.gen(function* () {
            const id = landId(text);
            yield* sql`
              INSERT INTO works_lands (id, body, made_at) VALUES (${id}, ${text}, ${now}) ON CONFLICT (id) DO NOTHING
            `.pipe(Effect.orDie);
            held.set(id, text);
            return id;
          }),
      });
    }),
  );
}
