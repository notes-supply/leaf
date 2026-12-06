/**
 * Stills (`docs/COUNTRY.md` 8 and 11): the yard that stands on a site as Leaf last kept it, for a
 * page to draw a neighbour's yard frozen and fetch it again each minute. Which yard that is, a
 * player's home or one of their outposts, is the site's claim's to say (`standing.ts`). A still is
 * never caught up, run or written: the stored text is read on its land records, as the play service
 * reads it, and given as anybody is shown a yard as it was kept (`Game.still`): the player's whole
 * state, with which of its yards stands on the site (`kind`, and the site), so that it depends on what
 * was kept alone. A yard nobody has opened since it last stood still shows as it stood.
 *
 * Asked by the site, as the page knows the sites in view (the plan's, with their claims' marks) and
 * draws a still on its site's box: a site whose home moved away has none, and a claim whose yard is
 * not in its owner's state is missing. The last still of each site is kept in memory (the
 * `STILLS_KEPT` asked for last, each as the JSON a page is sent) and given as it is for
 * `STILL_FRESH_MS`, as a browser keeps it; after that, the state's stored revision is looked at (one
 * row) and the still made again only if it moved on. So a yard being played costs at most one still
 * each `STILL_FRESH_MS` however many look at it, one standing still one row read, and a page that
 * holds the still's tag is told it is the same (`same`). Shut, there is none of it.
 *
 * A still's tag (`tagOf`) is that yard in its owner's hand (`yardHandOf`, the rules' one answer to
 * whether a page's running copy of it is still the yard: what commands and Leaf change and ticks do
 * not, as the page's `keepsRunning` asks it), so it moves when the page must take the yard anew (a
 * piece built there, its owner back at a yard stood still) and never for ticks alone; and whose yard it
 * is on which land, as a site taken by another player could hold a yard the same in hand on the same
 * land record. Both go into the tag hashed, as the still names nobody.
 */
import { createHash } from "node:crypto";

import { FACTORY, yardHandOf } from "@sequoia-leaf/factory";
import { Clock, Context, Effect, Layer, Option } from "effect";

import { AppConfig } from "../config.ts";
import { GAMES } from "../play/games.ts";
import { LandRecords } from "../play/lands.ts";
import { recent } from "../play/recent.ts";
import { PlayStore } from "../play/store.ts";
import { Claims } from "./claims.ts";
import { decodeOn, type Standing, standingOf, yardOn } from "./standing.ts";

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

/**
 * A still as a page is sent it: the site, which yard of its player stands there (`kind`: the home, or
 * the outpost on the site), its land record, the revision of the player's state it was kept at, its
 * tag, and the player's state as a visit reads it, as JSON.
 */
export interface Still {
  readonly site: number;
  readonly kind: Standing["kind"];
  readonly land: string;
  readonly rev: number;
  readonly tag: string;
  readonly json: string;
}

/** 12 hex of a text's hash. */
const hashed = (text: string): string => createHash("sha256").update(text).digest("hex").slice(0, 12);
/** A still's tag: 8 hex of the hash of the yard in its owner's hand (`yardHandOf`), then 12 of whose yard it is and its land. */
export const tagOf = (player: string, land: string, hand: string): string =>
  `${hashed(hand).slice(0, 8)}.${hashed(`${player}\n${land}`)}`;
/** A tag as `tagOf` writes it. */
export const TAG = /^[0-9a-f]{8}\.[0-9a-f]{12}$/;

/**
 * What a page is told of a site's still: the country is shut; none (no claim there, or no state yet,
 * or one that does not read); missing (a claim whose yard is not in its owner's state); the same as
 * the tag it holds; or the still.
 */
export type Asked =
  | { readonly is: "shut" }
  | { readonly is: "none" }
  | { readonly is: "missing" }
  | { readonly is: "same"; readonly tag: string }
  | { readonly is: "still"; readonly still: Still };

const SHUT: Asked = { is: "shut" };
const NONE = { is: "none" } as const;
const MISSING = { is: "missing" } as const;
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
    /**
     * A site's still, or that it is the same as the one whose tag a page holds (`held`; null: none
     * held). `fresh`: at the revision Leaf keeps now, never the one made in the last seconds (a page
     * whose watch has just begun, which then does each batch above the still's revision).
     */
    readonly still: (site: number, held: string | null, fresh?: boolean) => Effect.Effect<Asked>;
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
      /** The yard standing on the site made into a still now, and kept; none when nothing is kept or it does not read, missing when the state holds no yard there. */
      const make = (standing: Standing, now: number) =>
        Effect.gen(function* () {
          const found = yield* store.read(standing.player, works.id);
          if (Option.isNone(found)) return NONE;
          const home = yield* decodeOn(lands, found.value.state);
          if (home === null) return NONE;
          const hand = yardOn(home, standing) === null ? null : yardHandOf(home, standing.yard);
          if (hand === null) return MISSING;
          const view = FACTORY.still?.(home) ?? null;
          if (view === null) return NONE;
          const { site, kind, land, player } = standing;
          const tag = tagOf(player, land, hand);
          const still: Still = { site, kind, land, rev: found.value.rev, tag, json: JSON.stringify(view) };
          kept.set(String(site), { still, player, at: now });
          return { is: "still" as const, still };
        });
      const still = (site: number, held: string | null, fresh = false) =>
        Effect.gen(function* (): Effect.fn.Return<Asked> {
          if (!countryOpen) return SHUT;
          const claim = yield* claims.ofSite(site);
          if (Option.isNone(claim)) return NONE;
          const standing = standingOf(claim.value);
          const now = yield* Clock.currentTimeMillis;
          const had = kept.get(String(site));
          const ours =
            had?.player === standing.player && had.still.land === standing.land && had.still.kind === standing.kind
              ? had
              : undefined;
          // Made within the last seconds: served as it is, though the yard may have been written since.
          if (!fresh && ours !== undefined && now - ours.at < STILL_FRESH_MS) return answer(ours.still, held);
          const at = yield* store.storedAt(standing.player, works.id);
          if (Option.isNone(at)) return NONE;
          if (ours?.still.rev === at.value.rev) {
            kept.set(String(site), { ...ours, at: now });
            return answer(ours.still, held);
          }
          const made = yield* make(standing, now);
          return made.is === "still" ? answer(made.still, held) : made;
        });
      return Stills.of({ still });
    }),
  );
}
