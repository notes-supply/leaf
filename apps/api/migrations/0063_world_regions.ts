import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// The regions the world grew past the first (`@sequoia-leaf/world/grow`), one row a region in the order they were made:
// its file (`RegionFile`, world.json's shape and where it lies) and its pictures as PNGs (ground, sites and heights).
// The first region is the world package's files and has no row. A region is never changed or removed once made:
// the world only grows, and homes held on its sites stand on it for good. The triggers hold that.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE world_regions (
      region  INTEGER PRIMARY KEY CHECK (region >= 1),
      cell_x  INTEGER NOT NULL,
      cell_y  INTEGER NOT NULL,
      file    TEXT    NOT NULL,
      ground  BLOB    NOT NULL,
      sites   BLOB    NOT NULL,
      height  BLOB    NOT NULL,
      made_at INTEGER NOT NULL,
      UNIQUE (cell_x, cell_y)
    ) STRICT
  `;
  yield* sql`
    CREATE TRIGGER world_regions_kept BEFORE UPDATE ON world_regions
    BEGIN SELECT RAISE(ABORT, 'a region of the world is never changed'); END
  `;
  yield* sql`
    CREATE TRIGGER world_regions_never_gone BEFORE DELETE ON world_regions
    BEGIN SELECT RAISE(ABORT, 'a region of the world is never removed'); END
  `;
});
