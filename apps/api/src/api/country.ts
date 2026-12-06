import { Schema } from "effect";
import { HttpApiSchema } from "effect/http-api";

// What the country's routes answer (`docs/COUNTRY.md` 8): the sites of a town a player may take for
// a home, a home taken, and the claims of a town for a map. Sites are the plan's ids (numbers below
// 2^53); towns are the plan's numbers, the capital 0.

/** A site as a chooser shows it: its kind in the plan, whether it is free, and whether it holds the player's yard. */
const Choice = Schema.Struct({
  site: Schema.Number,
  kind: Schema.Literals(["home", "second"]),
  free: Schema.Boolean,
  holds: Schema.Boolean,
});

/** Which sites of an open town the player may take: their home, if they have one (and then no sites), else every one. */
export const HomeChoices = Schema.Struct({
  town: Schema.Int,
  home: Schema.NullOr(Schema.Number),
  sites: Schema.Array(Choice),
});

/** Being worked out on Leaf: ask again in `seconds` (also `Retry-After`). */
export const Coming = HttpApiSchema.WithHeaders(
  Schema.Struct({ code: Schema.Literal("coming"), message: Schema.String, seconds: Schema.Int }),
  { "retry-after": Schema.String },
).pipe(HttpApiSchema.status(202));

/** What a page sends to take a home: the site. */
export const TakeBody = Schema.Struct({ site: Schema.Number });

/** A home taken: the site, its town, the land record the yard now stands on (`GET /land/<id>`) and the yard's `rev`. */
export const HomeTaken = Schema.Struct({ site: Schema.Number, town: Schema.Int, land: Schema.String, rev: Schema.Int });

/** The claims of a town, each with its owner's name (null while Leaf knows none), kept by a browser for a few seconds. */
export const TownClaims = HttpApiSchema.WithHeaders(
  Schema.Struct({
    town: Schema.Int,
    claims: Schema.Array(
      Schema.Struct({
        site: Schema.Number,
        kind: Schema.Literals(["home", "outpost", "estate"]),
        name: Schema.NullOr(Schema.String),
      }),
    ),
  }),
  { "cache-control": Schema.String },
);
