import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// The land a Works yard stands on where that land is its own, a site's (`docs/COUNTRY.md` 7.4 and 8):
// its record as the rules write it (`landText`), named by the SHA-256 of that text in hex. A record
// is written once, with the first yard that stands on it, and never changed: a kept yard names its
// land by the id, and a page keeps a record it fetched for good. Empty until the country opens.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works_lands (
      id      TEXT    PRIMARY KEY CHECK (length(id) = 64),
      body    TEXT    NOT NULL,
      made_at INTEGER NOT NULL
    ) STRICT
  `;
});
