/**
 * Stills (`docs/COUNTRY.md` 8 and 11): the yard that stands on a site as Leaf last kept it, for a
 * page to draw a neighbour's yard frozen and fetch it again each minute. A still is never caught up,
 * run or written: the stored text is read on its land, as the play service reads it (the land read
 * once while it is in use), and given as the game gives a still (`Game.still`: a visit's yard at the
 * moment it was kept), so that it depends on the revision alone. A yard nobody
 * has opened since it last stood still shows as it stood.
 *
 * Asked by the site, as the page knows the sites in view (the plan's, with their claims' marks) and
 * draws a still on its site's box: a site whose home moved away has none. The last still of each
 * site is kept in memory (the `STILLS_KEPT` asked for last, each as the JSON a page is sent) and
 * given as it is for `STILL_FRESH_MS`, as a browser keeps it; after that, the yard's stored revision
 * is looked at (one row) and the still made again only if it moved on. So a yard being played costs
 * at most one still each `STILL_FRESH_MS` however many look at it, one standing still one row
 * read, and a page that holds the still's tag is told it is the same (`same`). Shut, there is none of it.
 *
 * A still's tag (`tagOf`) is its revision and whose yard it is on which land: revisions are each
 * player's own, and two yards that hold the same plots are placed on one land record, so a site
 * taken by another player could hold a yard at the revision the page holds, on the same land.
 * The owner goes into the tag hashed, as the still names nobody.
 */
import { createHash } from "node:crypto";

import { Clock, Context, Effect, Layer, Option } from "effect";

import { AppConfig } from "../config.ts";
import { GAMES } from "../play/games.ts";
import { LandRecords } from "../play/lands.ts";
import { recent } from "../play/recent.ts";
import { PlayStore } from "../play/store.ts";
import { type Claim, Claims } from "./claims.ts";

/** How many stills Leaf keeps in memory, each as sent: those asked for last. */
export const STILLS_KEPT = 256;
/**
 * How long Leaf gives a still it made without looking at the yard again: as long as a browser keeps
 * one (`max-age`), so that a yard being played is made a still of at most once in that time,
 * however many look at it.
 */
export const STILL_FRESH_MS = 10_000;
/** How many sites one call may ask the stills of. */
export const STILLS_AT_ONCE = 16;

/** A still as a page is sent it: the site, its land record, the revision it was kept at, its tag, and the yard as a visit reads it, as JSON. */
export interface Still {
  readonly site: number;
  readonly land: string;
  readonly rev: number;
  readonly tag: string;
  readonly json: string;
}

/** A still's tag: the yard's revision, then 12 hex of the hash of whose yard it is and its land. */
export const tagOf = (player: string, land: string, rev: number): string =>
  `${rev}.${createHash("sha256").update(`${player}\n${land}`).digest("hex").slice(0, 12)}`;
/** A tag as `tagOf` writes it. */
export const TAG = /^\d{1,15}\.[0-9a-f]{12}$/;

/** What a page is told of a site's still: the country is shut; none (no home there, or no yard yet); the same as the tag it holds; or the still. */
export type Asked =
  | { readonly is: "shut" }
  | { readonly is: "none" }
  | { readonly is: "same"; readonly tag: string }
  | { readonly is: "still"; readonly still: Still };

const SHUT: Asked = { is: "shut" };
const NONE: Asked = { is: "none" };
/** A still as told to a page holding the tag `held` (null: none). */
const answer = (still: Still, held: string | null): Asked =>
  still.tag === held ? { is: "same", tag: held } : { is: "still", still };

/** A still Leaf made, whose yard it is, and when it was made, or last found the same. */
interface Made {
  readonly still: Still;
  readonly player: string;
  readonly at: number;
}

export class Stills extends Context.Service<
  Stills,
  {
    /** A site's still, or that it is the same as the one whose tag a page holds (`held`; null: none held). */
    readonly still: (site: number, held: string | null) => Effect.Effect<Asked>;
  }
>()("leaf/Stills") {
  static readonly layer = Layer.effect(
    Stills,
    Effect.gen(function* () {
      const { countryOpen } = yield* AppConfig;
      const claims = yield* Claims;
      const store = yield* PlayStore;
      const lands = yield* LandRecords;
      const kept = recent<Made>(STILLS_KEPT);
      const works = GAMES.works;
      /** A kept yard read on the lands it names, as the play service reads it, and given as anybody is shown it as it was kept; none for one that does not read. */
      const stillOf = (text: string) => Effect.map(lands.named(works.needs(text)), (named) => works.still(text, named));
      /** The site's yard made into a still now, and kept; none when it is not kept or does not read. */
      const make = (site: number, claim: Claim, now: number) =>
        Effect.gen(function* () {
          const found = yield* store.read(claim.playerId, works.id);
          if (Option.isNone(found)) return null;
          const view = yield* stillOf(found.value.state);
          if (view === null) return null;
          const { rev } = found.value;
          const tag = tagOf(claim.playerId, claim.landId, rev);
          const still: Still = { site, land: claim.landId, rev, tag, json: JSON.stringify(view) };
          kept.set(String(site), { still, player: claim.playerId, at: now });
          return still;
        });
      const still = (site: number, held: string | null) =>
        Effect.gen(function* (): Effect.fn.Return<Asked> {
          if (!countryOpen) return SHUT;
          const claim = yield* claims.ofSite(site);
          if (Option.isNone(claim)) return NONE;
          const { playerId: player, landId } = claim.value;
          const now = yield* Clock.currentTimeMillis;
          const had = kept.get(String(site));
          const ours = had?.player === player && had.still.land === landId ? had : undefined;
          // Made within the last seconds: served as it is, though the yard may have been written since.
          if (ours !== undefined && now - ours.at < STILL_FRESH_MS) return answer(ours.still, held);
          const at = yield* store.storedAt(player, works.id);
          if (Option.isNone(at)) return NONE;
          if (ours?.still.rev === at.value.rev) {
            kept.set(String(site), { ...ours, at: now });
            return answer(ours.still, held);
          }
          const tag = tagOf(player, landId, at.value.rev);
          if (tag === held) return { is: "same", tag };
          const made = yield* make(site, claim.value, now);
          return made === null ? NONE : answer(made, held);
        });
      return Stills.of({ still });
    }),
  );
}
