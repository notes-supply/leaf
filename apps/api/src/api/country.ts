import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { CountryMissing, Invalid } from "./errors.ts";

// What the country's routes answer (`docs/COUNTRY.md` 8): the sites of a town a player may take for
// a home, a home taken, and the claims of a town for a map. Sites are the plan's ids (numbers below
// 2^53); towns are the plan's numbers, the capital 0.

/** A site as a chooser shows it: its kind in the plan, whether it is free, whether it holds the player's yard, and whether it is their home. */
const Choice = Schema.Struct({
  site: Schema.Number,
  kind: Schema.Literals(["home", "second"]),
  free: Schema.Boolean,
  holds: Schema.Boolean,
  yours: Schema.Boolean,
});

/** Whether the player may move their home now; if not, why (`code`, `message`), and from when for one moved lately. */
const Move = Schema.Struct({
  allowed: Schema.Boolean,
  code: Schema.NullOr(Schema.Literals(["bought_land", "moved_lately"])),
  message: Schema.NullOr(Schema.String),
  from: Schema.NullOr(Schema.String),
});

/** Every site of an open town for the player: their home among them, if they have one, and whether they may move it (null: no home). */
export const HomeChoices = Schema.Struct({
  town: Schema.Int,
  home: Schema.NullOr(Schema.Number),
  /** Whether the player has a Works yard at all: one with none is offered a site to start one on. */
  yard: Schema.Boolean,
  sites: Schema.Array(Choice),
  move: Schema.NullOr(Move),
});

/**
 * A drive's tiles as a cart route between two sites goes: through the towns' lanes at either end, from
 * each site's gate to its town's square (`lanes`), and along the roads between the squares (`roads`);
 * together the length a route card says, each gone at its own pace.
 */
const Way = Schema.Struct({ lanes: Schema.Int, roads: Schema.Int });

/**
 * A town's home sites as outposts: each, whether it is free, whether it is the player's, and the drive
 * to it from the player's home's gate (`drive`, `Way`; null for a player with no home, or where no way
 * joins them); what the next outpost costs (null past the last), and why one may not be taken now
 * (null: it may).
 */
export const OutpostChoices = Schema.Struct({
  town: Schema.Int,
  sites: Schema.Array(
    Schema.Struct({
      site: Schema.Number,
      free: Schema.Boolean,
      yours: Schema.Boolean,
      drive: Schema.NullOr(Way),
    }),
  ),
  price: Schema.NullOr(Schema.Int),
  refused: Schema.NullOr(Schema.Struct({ code: Schema.String, message: Schema.String })),
});

/**
 * Your places (`GET /v1/game/country/places`): your home first, then each outpost in your yard's order,
 * each with its town and the drive to it from your home's gate (`Way`, the home's none of either; null
 * where no way joins them). None for a player with no home.
 */
export const YourPlaces = Schema.Struct({
  places: Schema.Array(
    Schema.Struct({
      site: Schema.Number,
      kind: Schema.Literals(["home", "outpost"]),
      town: Schema.Int,
      drive: Schema.NullOr(Way),
    }),
  ),
});

/** A tile of a yard, as a route's docks are named. */
const Tile = Schema.Struct({ x: Schema.Int, y: Schema.Int });
/** A route asked for: a loading dock in one of the player's yards and a cart dock in another, each yard by its site (null: the home). */
export const RouteBody = Schema.Struct({
  from: Schema.NullOr(Schema.Number),
  load: Tile,
  to: Schema.NullOr(Schema.Number),
  drop: Tile,
});
/** Where a route loads: its loading dock's yard (an outpost's site; null for the home, which may move) and its tile there. A place, not the route's name. */
export const RouteDock = Schema.Struct({ site: Schema.NullOr(Schema.Int), tile: Schema.Int });
/** A route's own name (`Route.id`), given when it is joined and never again: what every call names it by. */
const RouteName = Schema.Int;
/** A route joined: its name, where it loads, its length in road tiles, and the yard's `rev`. */
export const RouteJoined = Schema.Struct({ route: RouteName, dock: RouteDock, length: Schema.Int, rev: Schema.Int });
/** A cart bought: the route's carts now, and the yard's `rev`. */
export const CartBought = Schema.Struct({ carts: Schema.Int, rev: Schema.Int });
/** A cart to buy: the price the page showed for it (a price shown is a price asked). */
export const CartBody = Schema.Struct({ route: RouteName, price: Schema.Number });

/** Why something may not be, as a page shows it: its code and Leaf's words. */
const Said = Schema.NullOr(Schema.Struct({ code: Schema.String, message: Schema.String }));
/**
 * Where a loading dock may send (`GET /v1/game/country/routes/sends`): what a cart carries, why the
 * dock may send nowhere if so, and each of the player's other yards (`site`, null for the home; its
 * town) at the cart dock a route would join there, with the road's length in tiles and a cart's time
 * there and back in seconds, or why it cannot be. Joining costs nothing: a route comes with its carts.
 */
export const RouteSends = Schema.Struct({
  carries: Schema.Int,
  refused: Said,
  yards: Schema.Array(
    Schema.Struct({
      site: Schema.NullOr(Schema.Number),
      town: Schema.Int,
      drop: Schema.NullOr(Tile),
      length: Schema.NullOr(Schema.Int),
      round: Schema.NullOr(Schema.Number),
      refused: Said,
    }),
  ),
});

/** An outpost given up: the yard's `rev` after it. */
export const OutpostGiven = Schema.Struct({ rev: Schema.Int });

/** Which of a player's yards stands on a site: their home, or the outpost on it (`country/standing.ts`). */
const StillKind = Schema.Literals(["home", "outpost", "estate"]);

/**
 * A site's still: the yard that stands there as Leaf last kept it, not caught up or run: the player's
 * state as a visit reads it (`state`), which of its yards stands on the site (`kind`: the home, or the
 * outpost on the site, `yardAt(state, site)`), that yard's land record, the revision the state was
 * kept at, its tag (that yard's own) and Leaf's rules. Sent with its tag as `ETag`: asked again with
 * it (`If-None-Match`), it is `304`.
 */
export const StillAnswer = HttpApiSchema.WithHeaders(
  Schema.Struct({
    site: Schema.Number,
    kind: StillKind,
    land: Schema.String,
    rev: Schema.Int,
    tag: Schema.String,
    rules: Schema.String,
    state: Schema.Unknown,
  }),
  { etag: Schema.String, "cache-control": Schema.String },
);

/** Several sites' stills at once: each a still, the same as the tag asked with, or none (no yard there, or its yard not to be found). */
export const StillsAnswer = Schema.Struct({
  rules: Schema.String,
  stills: Schema.Array(
    Schema.Union([
      Schema.Struct({
        site: Schema.Number,
        kind: StillKind,
        land: Schema.String,
        rev: Schema.Int,
        tag: Schema.String,
        state: Schema.Unknown,
      }),
      Schema.Struct({ site: Schema.Number, tag: Schema.String, same: Schema.Literal(true) }),
      Schema.Struct({ site: Schema.Number, none: Schema.Literal(true) }),
    ]),
  ),
});

/** Where the yard on a land record stands: its site, kind, town, box and gate in the country's tiles, and its owner's name, kept by a browser a few seconds. */
export const LandHome = HttpApiSchema.WithHeaders(
  Schema.Struct({
    site: Schema.Number,
    kind: Schema.Literals(["home", "outpost", "estate"]),
    town: Schema.Int,
    x: Schema.Int,
    y: Schema.Int,
    w: Schema.Int,
    h: Schema.Int,
    gate: Schema.Tuple([Schema.Int, Schema.Int]),
    name: Schema.NullOr(Schema.String),
  }),
  { "cache-control": Schema.String },
);

/** Being worked out on Leaf: ask again in `seconds` (also `Retry-After`). */
export const Coming = HttpApiSchema.WithHeaders(
  Schema.Struct({ code: Schema.Literal("coming"), message: Schema.String, seconds: Schema.Int }),
  { "retry-after": Schema.String },
).pipe(HttpApiSchema.status(202));

/** What a page sends to take a home: the site. */
export const TakeBody = Schema.Struct({ site: Schema.Number });

/** An outpost to take: its site, and the price the page showed for it (a price shown is a price asked). */
export const OutpostBody = Schema.Struct({ site: Schema.Number, price: Schema.Number });

/** A home taken: the site, its town, the land record the yard now stands on (`GET /land/<id>`) and the yard's `rev`. */
export const HomeTaken = Schema.Struct({ site: Schema.Number, town: Schema.Int, land: Schema.String, rev: Schema.Int });

/** The claims of a town, each with its owner's name (null while Leaf knows none), kept by a browser for a few seconds. */
/**
 * Each home site of a town and the land record that is its land (`GET /land/<id>`): a taken site's,
 * with its yard's stamp; a free site's natural land (`country/natural.ts`), or null until it is made.
 */
export const TownLands = HttpApiSchema.WithHeaders(
  Schema.Struct({
    town: Schema.Int,
    sites: Schema.Array(
      Schema.Struct({ site: Schema.Number, land: Schema.NullOr(Schema.String), taken: Schema.Boolean }),
    ),
  }),
  { "cache-control": Schema.String },
);

/** A town's sites' lands (`GET /v1/game/country/towns/:town/lands`): coming while the town's sites are worked out. */
export const townLandsEndpoint = HttpApiEndpoint.get("lands", "/towns/:town/lands", {
  params: { town: Schema.String },
  success: [TownLands, Coming],
  error: CountryMissing,
});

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

/** A cart route as the country's list of them sends it (`GET /v1/game/country/routes`): its sites, length, legs, towns, carts and start, and whose it is. */
const ListedRoute = Schema.Struct({
  /** Its own name (`Route.id`): with its owner, the route's identity, never given twice. */
  route: RouteName,
  /** Where it loads (`RouteDock`). */
  dock: RouteDock,
  from: Schema.Number,
  to: Schema.Number,
  length: Schema.Int,
  legs: Schema.optional(Schema.Tuple([Schema.Int, Schema.Int, Schema.Int])),
  towns: Schema.optional(Schema.Tuple([Schema.Int, Schema.Int])),
  carts: Schema.Int,
  since: Schema.Number,
  owner: Schema.String,
  name: Schema.NullOr(Schema.String),
});

/**
 * Every cart route in the country, as its sites' marks say them (`country/route-marks.ts`), with the
 * list's tag: sent with it as `ETag`, and asked again with it (`If-None-Match`), `304`.
 */
export const RoutesList = HttpApiSchema.WithHeaders(
  Schema.Struct({ tag: Schema.String, routes: Schema.Array(ListedRoute) }),
  { etag: Schema.String, "cache-control": Schema.String },
);

/**
 * What anybody may read of the country, signed in or not: the claims of a town, for a map, its home
 * sites' lands, where the yard on a land stands, the stills of sites' yards, and every cart route.
 */
export class CountryClaimsApi extends HttpApiGroup.make("countryClaims")
  .add(
    HttpApiEndpoint.get("claims", "/towns/:town/claims", {
      params: { town: Schema.String },
      success: TownClaims,
      error: CountryMissing,
    }),
    townLandsEndpoint,
    HttpApiEndpoint.get("landHome", "/lands/:land", {
      params: { land: Schema.String },
      success: LandHome,
      error: CountryMissing,
    }),
    HttpApiEndpoint.get("still", "/stills/:site", {
      params: { site: Schema.String },
      success: StillAnswer,
      error: CountryMissing,
    }),
    HttpApiEndpoint.get("stills", "/stills", {
      query: { sites: Schema.String, held: Schema.optional(Schema.String) },
      success: StillsAnswer,
      error: [Invalid, CountryMissing],
    }),
    HttpApiEndpoint.get("routes", "/routes", { success: RoutesList, error: CountryMissing }),
  )
  .prefix("/v1/game/country") {}
