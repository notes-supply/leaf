/**
 * Every home and outpost site's natural land (`docs/COUNTRY.md` 8): the land its rule makes for it with
 * no yard on it (`siteLand` under the home rule, nothing reached, for a town open for homes; under its
 * town's outpost rule for a town open for outposts), as a land record (`works_lands`, read at
 * `GET /land/<id>`), so a page draws a free site as the land it is, never the country's plan under it,
 * and never makes it itself.
 *
 * Made once per plan and rule (`MARK`), in the background from Leaf's start (`warm.ts`, the capital
 * first) or the first time a town's lands are asked of with the country open, a town at a time: its sites asked of the sites'
 * thread, each site's land made there (about 0.13 s; 56 s for the capital's 425) and kept, and which
 * record is whose kept in `country_natural_lands`, so a start of Leaf makes only what it has not made.
 * When a town's are all made, the log says so (`country_natural_lands`: the town, how many were made,
 * how many were kept already, and how long it took). Nothing is made while the country is shut.
 */
import { COUNTRY_SEED, HOME_VERSION, OPEN_TOWNS, OUTPOST_VERSION, outpostTown, STARTER } from "@sequoia-leaf/country";
import { LAND_VERSION, LAYOUT_VERSION } from "@sequoia-leaf/land";
import { codeMark } from "@sequoia-leaf/land/cache";
import { Clock, Context, Effect, Layer, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { LandRecords } from "../play/lands.ts";
import type { SiteBox } from "./site-work.ts";
import { type Asked, CountrySites, type Sites } from "./sites.ts";

/**
 * The land, the plan and the rule natural lands are made under, as a kept part of the plan is named
 * (`keptName`), and the home and outpost rules' versions: rows made under another are made again. In built files
 * the code's mark is the same for every release; a release that changes the land or the plan raises
 * its version.
 */
const MARK = `${LAND_VERSION}:${LAYOUT_VERSION}:${STARTER.planMark}:${codeMark()}:${COUNTRY_SEED}:${HOME_VERSION}:${OUTPOST_VERSION}`;

const Row = Schema.Struct({ site: Schema.Number, town: Schema.Int, landId: Schema.String });

export class NaturalLands extends Context.Service<
  NaturalLands,
  {
    /** A town's sites' natural lands made so far, each one's record id by its site; the town's first asking begins its making. */
    readonly of: (town: number) => Effect.Effect<ReadonlyMap<number, string>>;
    /** A site's natural land if it is made: its town and its record's id. */
    readonly site: (site: number) => { readonly town: number; readonly id: string } | undefined;
    /**
     * Whether a town's making has ended since it was last begun (every site made, or found it cannot be:
     * its land not made, or the making failed), and the sites it could not make. A town not begun has
     * not ended.
     */
    readonly ended: (town: number) => { readonly done: boolean; readonly unmade: readonly number[] };
  }
>()("leaf/NaturalLands") {
  static readonly layer = Layer.effect(
    NaturalLands,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const lands = yield* LandRecords;
      const sites = yield* CountrySites;
      const scope = yield* Effect.scope;
      const kept = SqlSchema.findAll({
        Request: Schema.String,
        Result: Row,
        execute: (mark) => sql`SELECT site, town, land_id AS "landId" FROM country_natural_lands WHERE mark = ${mark}`,
      });
      const made = new Map<number, Map<number, string>>();
      const bySite = new Map<number, { readonly town: number; readonly id: string }>();
      const note = (town: number, site: number, id: string): void => {
        const of = made.get(town) ?? new Map<number, string>();
        of.set(site, id);
        made.set(town, of);
        bySite.set(site, { town, id });
      };
      for (const row of yield* kept(MARK).pipe(Effect.orDie)) note(row.town, row.site, row.landId);
      /** Keeps a site's natural land: its record, and which record it is. */
      const keep = (town: number, site: number, text: string) =>
        Effect.gen(function* () {
          const id = yield* lands.keep(text, yield* Clock.currentTimeMillis);
          yield* sql`
            INSERT INTO country_natural_lands (site, mark, town, land_id) VALUES (${site}, ${MARK}, ${town}, ${id})
            ON CONFLICT (site, mark) DO NOTHING
          `.pipe(Effect.orDie);
          note(town, site, id);
        });
      // Each town's making, begun once at its first asking; begun again at the next only if it failed.
      const begun = new Set<number>();
      // Each town's making that has ended, and the sites it could not make: settled either way.
      const done = new Set<number>();
      const unmade = new Map<number, number[]>();
      const begin = (town: number) =>
        sites === null
          ? Effect.void
          : Effect.suspend(() => {
              if (begun.has(town)) return Effect.void;
              begun.add(town);
              done.delete(town);
              unmade.set(town, []);
              const notMade = (site: number): void => void unmade.get(town)?.push(site);
              const all = makeTown(sites, town, made.get(town), keep, notMade).pipe(
                Effect.onError(() => Effect.sync(() => begun.delete(town))),
                Effect.ensuring(Effect.sync(() => void done.add(town))),
              );
              return Effect.asVoid(Effect.forkIn(all, scope));
            });
      return NaturalLands.of({
        of: (town) => Effect.as(begin(town), made.get(town) ?? new Map<number, string>()),
        site: (site) => bySite.get(site),
        ended: (town) => ({ done: done.has(town), unmade: unmade.get(town) ?? [] }),
      });
    }),
  );
}

/** Asks until the sites' thread has it, waiting as long as it says between askings. */
const whenKept = <A>(ask: Effect.Effect<Asked<A>>): Effect.Effect<A> =>
  Effect.gen(function* () {
    for (;;) {
      const answer = yield* ask;
      if (answer.is === "kept") return answer.value;
      yield* Effect.sleep(`${Math.max(1, answer.seconds)} seconds`);
    }
  });

/** A site's land once the parts it needs are kept, asked again as often as the thread says. */
const whenMade = <A extends object>(ask: Effect.Effect<A | { readonly coming: number }>): Effect.Effect<A> =>
  whenKept(
    Effect.map(ask, (got): Asked<A> =>
      "coming" in got ? { is: "coming", seconds: got.coming } : { is: "kept", value: got },
    ),
  );

/**
 * A site's land as a take makes it (`Made`), where its natural land is made: its box (the take asked
 * `Sites.takeable` first, which refuses what the land's making would) and its kept record's text, read
 * not made. A home site's natural land is the home rule's with nothing reached,
 * the land a yard within the first ring is given (its stamp is the same: `stampOn`); an outpost site's
 * is its town's outpost rule's, the land every outpost there is given. Made again, either is the same
 * text, so the same record (a record's id is its text's hash). None while it is not made, or where it
 * was made under another rule or town than the take's: the take makes it on the sites' thread then.
 */
export const naturalTaking = (
  natural: NaturalLands["Service"],
  records: LandRecords["Service"],
  box: SiteBox,
  as: "home" | "outpost",
) =>
  Effect.gen(function* (): Effect.fn.Return<{ readonly box: SiteBox; readonly text: string } | null> {
    const at = natural.site(box.site);
    // Only a natural land made under the rule this take gives, in the site's own town.
    const rule = as === "home" ? OPEN_TOWNS.includes(box.town) : outpostTown(box.town);
    if (at === undefined || at.town !== box.town || !rule) return null;
    const named = yield* records.named([at.id]);
    const text = "records" in named ? named.records.get(at.id) : undefined;
    return text === undefined ? null : { box, text };
  });

/** A town's sites as its lands are listed: its home sites where it is open for homes, its sites as outposts where it is open for those, else none. */
export const townSites = (sites: Sites, town: number) =>
  OPEN_TOWNS.includes(town)
    ? sites.homes(town)
    : outpostTown(town)
      ? sites.outposts(town)
      : Effect.succeed<Asked<readonly SiteBox[]>>({ is: "kept", value: [] });

/** Makes the natural land of a town's every site not made yet (`made`), a site at a time, under the town's rule; a site whose land is not made is said (`notMade`). */
function makeTown(
  sites: Sites,
  town: number,
  made: ReadonlyMap<number, string> | undefined,
  keep: (town: number, site: number, text: string) => Effect.Effect<void>,
  notMade: (site: number) => void,
) {
  return Effect.gen(function* () {
    const home = OPEN_TOWNS.includes(town);
    const began = yield* Clock.currentTimeMillis;
    const boxes = yield* whenKept(townSites(sites, town));
    const making = boxes.filter((box) => made?.has(box.site) !== true);
    for (const box of making) {
      const land = yield* whenMade(home ? sites.land(box.site, []) : sites.outpostLand(box.site));
      if ("text" in land) yield* keep(town, box.site, land.text);
      else notMade(box.site);
    }
    const ms = (yield* Clock.currentTimeMillis) - began;
    yield* Effect.logInfo("country_natural_lands").pipe(
      Effect.annotateLogs({ town, made: making.length, kept: boxes.length - making.length, ms }),
    );
  });
}
