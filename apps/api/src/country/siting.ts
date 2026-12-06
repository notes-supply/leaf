/**
 * What the serving thread asks the sites' thread (`site-thread.ts`, `site-work.ts`), and what it
 * hears back: an open town's home sites (`Homes`), which of them hold a yard (`Holding`), the
 * capital's second-kind sites that do (`Seconds`), and a site's land as a record (`Land`). Each is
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
