/**
 * What the serving thread asks the sites' thread (`site-thread.ts`, `site-work.ts`), and what it
 * hears back: an open town's home sites (`Homes`), which of them hold a yard (`Holding`), the
 * capital's second-kind sites that do (`Seconds`), a site's land as a record (`Land`), and a town's
 * home sites and a site's land as outposts (`OutpostSites`, `OutpostLand`), a cart route's length
 * (`RouteLength`), the drive from a home to each of a town's outpost sites (`Drives`), and a town's
 * sites far out from their land records (`SiteMap`). Each is
 * answered, or says the part of the plan it needs that Leaf has not kept yet (`missing`). The thread
 * is told as it starts where parts are kept and the seed (`SitesStart`).
 */
import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";

/** What the sites' thread is told as it starts: where parts are kept, and the seed. */
export const SitesStart = Schema.Struct({ dir: Schema.String, seed: Schema.Int });

/** A site as a claim keeps it (`SiteBox`). */
export const SiteBoxed = Schema.Struct({
  site: Schema.Number,
  kind: Schema.Literals(["home", "second"]),
  town: Schema.Int,
  x: Schema.Int,
  y: Schema.Int,
  w: Schema.Int,
  h: Schema.Int,
  gate: Schema.Tuple([Schema.Number, Schema.Number]),
});

const Missing = Schema.Struct({ missing: Schema.String });
const Reached = Schema.Array(Schema.String);

export class Siting extends RpcGroup.make(
  Rpc.make("Homes", {
    payload: { town: Schema.Int },
    success: Schema.Union([Schema.Struct({ sites: Schema.Array(SiteBoxed) }), Missing]),
  }),
  Rpc.make("Holding", {
    payload: { town: Schema.Int, reached: Reached },
    success: Schema.Union([Schema.Struct({ sites: Schema.Array(Schema.Number) }), Missing]),
  }),
  Rpc.make("Seconds", {
    payload: { reached: Reached },
    success: Schema.Union([Schema.Struct({ sites: Schema.Array(SiteBoxed) }), Missing]),
  }),
  Rpc.make("OutpostSites", {
    payload: { town: Schema.Int },
    success: Schema.Union([Schema.Struct({ sites: Schema.Array(SiteBoxed) }), Missing]),
  }),
  Rpc.make("OutpostLand", {
    payload: { site: Schema.Number },
    // As a land's answer (`Made`): an outpost has no stamp, so it is never told one it does not hold.
    success: Schema.Union([
      Schema.Struct({ box: SiteBoxed, text: Schema.String }),
      Schema.Struct({ refused: Schema.Literals(["no_such_site", "town_not_open"]) }),
      Schema.Struct({ holdsNot: Schema.String }),
      Missing,
    ]),
  }),
  Rpc.make("RouteLength", {
    payload: { from: Schema.Number, to: Schema.Number },
    success: Schema.Union([
      Schema.Struct({
        length: Schema.NullOr(Schema.Number),
        legs: Schema.NullOr(Schema.Tuple([Schema.Number, Schema.Number, Schema.Number])),
        towns: Schema.NullOr(Schema.Tuple([Schema.Number, Schema.Number])),
      }),
      Missing,
    ]),
  }),
  Rpc.make("Takeable", {
    payload: { site: Schema.Number, as: Schema.Literals(["home", "outpost"]) },
    success: Schema.Union([
      Schema.Struct({ box: SiteBoxed }),
      Schema.Struct({ refused: Schema.Literals(["no_such_site", "town_not_open"]) }),
      Missing,
    ]),
  }),
  Rpc.make("Ends", {
    payload: {},
    success: Schema.Union([
      Schema.Struct({
        ends: Schema.Array(Schema.Struct({ site: Schema.Number, town: Schema.Int, length: Schema.Number })),
        roads: Schema.Array(Schema.Struct({ from: Schema.Int, to: Schema.Int, length: Schema.NullOr(Schema.Number) })),
        leftOut: Schema.Array(Schema.Int),
      }),
      Missing,
    ]),
  }),
  Rpc.make("OutpostTowns", {
    payload: {},
    success: Schema.Union([Schema.Struct({ towns: Schema.Array(Schema.Int) }), Missing]),
  }),
  Rpc.make("Drives", {
    payload: { from: Schema.Number, town: Schema.Int },
    success: Schema.Union([
      Schema.Struct({
        sites: Schema.Array(
          Schema.Struct({
            site: Schema.Number,
            way: Schema.NullOr(Schema.Struct({ lanes: Schema.Number, roads: Schema.Number })),
          }),
        ),
      }),
      Missing,
    ]),
  }),
  Rpc.make("SiteMap", {
    payload: {
      sites: Schema.Array(Schema.Struct({ x: Schema.Int, y: Schema.Int, id: Schema.String, text: Schema.String })),
    },
    success: Schema.Struct({ bytes: Schema.Uint8Array }),
  }),
  Rpc.make("Land", {
    payload: { site: Schema.Number, reached: Reached },
    success: Schema.Union([
      Schema.Struct({ box: SiteBoxed, text: Schema.String }),
      Schema.Struct({ refused: Schema.Literals(["no_such_site", "town_not_open"]) }),
      Schema.Struct({ holdsNot: Schema.String }),
      Missing,
    ]),
  }),
) {}
