/**
 * Keeping a home (`docs/COUNTRY.md` 8): the yard's one transaction when a site is taken or a home
 * moved to it (`homes.ts` decides whether it may be). The site's land record is kept first, which the
 * claim names; the claim is kept, or for a move the old one let go and the new kept, and a claim its
 * table refuses (a site taken first, or a second home) undoes the transaction; and the yard, placed
 * on the land (`placeOn`) or new there for a player with none, is kept over the `rev` it was read at
 * by the play service's writer. The old land record of a home moved stays, as every record does.
 *
 * The yard is kept as it stood and is due a tend at once (unless it stands still), so Leaf catches
 * it up as it catches up any yard, a slice at a time or on a worker, never in one go on the thread
 * that serves. Each home kept is logged with what it cost (`country_home_taken`).
 */
import { type PlayerId, visitRoom } from "@sequoia-leaf/core";
import { create, FACTORY, type Land, landFromRecord, landsNamed, placeOn, type Yard } from "@sequoia-leaf/factory";
import { Clock, Data, Effect, Option, Result } from "effect";
import type { SecureRandom } from "effect/crypto";
import type { SqlClient } from "effect/sql";

import type { PlayerNames } from "../game/names.ts";
import type { Ledger } from "../ledger/store.ts";
import type { CountryRoom } from "../live/country.ts";
import type { Watchers } from "../live/watchers.ts";
import type { Coins } from "../play/coins.ts";
import { ctxOf, GAMES, type Held, NOTHING_GIVEN } from "../play/games.ts";
import type { keptPieces } from "../play/kept.ts";
import { landId, type LandRecords } from "../play/lands.ts";
import type { Playing } from "../play/service.ts";
import type { PlayStore, Stored } from "../play/store.ts";
import { standsStill } from "../play/tending.ts";
import { Lost, NOTHING_DONE, writer, type Writing } from "../play/write.ts";
import type { Claim, Claims } from "./claims.ts";
import type { SiteBox } from "./site-work.ts";

export type Shut = { readonly is: "shut" };
export type Coming = { readonly is: "coming"; readonly seconds: number };
export type Unreadable = { readonly is: "unreadable" };
const UNREADABLE: Unreadable = { is: "unreadable" };

/** Why a site is not taken, or a home not moved, as a page shows it. */
export type Refusal = {
  readonly is: "refused";
  readonly code:
    | "site_taken"
    | "town_not_open"
    | "does_not_hold"
    | "has_home"
    | "no_such_site"
    | "not_offered"
    | "bought_land"
    | "moved_lately"
    | "no_road";
  readonly message: string;
};

export type Taking =
  Shut | Coming | Unreadable | Refusal | { readonly is: "taken"; readonly claim: Claim; readonly rev: number };

export const refused = (code: Refusal["code"], message: string): Refusal => ({ is: "refused", code, message });

/** What the homes are kept through. */
export type Deps = {
  readonly sql: SqlClient.SqlClient;
  readonly store: PlayStore["Service"];
  readonly coins: Coins["Service"];
  readonly ledger: Ledger["Service"];
  readonly kept: Effect.Success<typeof keptPieces>;
  readonly claims: Claims["Service"];
  readonly lands: LandRecords["Service"];
  readonly names: PlayerNames["Service"];
  readonly room: CountryRoom["Service"];
  readonly watchers: Watchers["Service"];
  readonly random: SecureRandom.SecureRandom["Service"];
};

/** The player's yard as stored, read on the land it names: none yet (`yard` null), or the yard. */
export interface Read {
  readonly yard: Yard | null;
  readonly stored: Stored | null;
}

/** A claim its table would not keep, which undoes the transaction: its site somebody's, or its player's home there already. */
class ClaimRefused extends Data.TaggedError("ClaimRefused")<{ readonly why: "site_taken" | "has_home" }> {}

/** Nanoseconds in milliseconds, to the microsecond. */
const ms = (ns: bigint): number => Number(ns / 1000n) / 1000;

/** The claim a site is kept as, a home unless said; `movedAt` when a home was moved there, null for a first take. */
export const claimOf = (
  box: SiteBox,
  player: PlayerId,
  land: string,
  now: number,
  movedAt: number | null,
  kind: Claim["kind"] = "home",
): Claim => ({
  site: box.site,
  playerId: player,
  kind,
  town: box.town,
  x: box.x,
  y: box.y,
  w: box.w,
  h: box.h,
  gateX: box.gate[0],
  gateY: box.gate[1],
  landId: land,
  takenAt: now,
  movedAt,
});

/** A state's text read back with the records it names, those kept and one not kept yet (`text`, of id `id`). */
export const heldOf = (deps: Deps, kept: string, postcard: string | null, id: string | null, text: string | null) =>
  Effect.gen(function* () {
    const named = yield* deps.lands.named(landsNamed(kept).filter((n) => n !== id));
    const records = new Map("records" in named ? named.records : []);
    if (id !== null && text !== null) records.set(id, text);
    return GAMES.works.read(kept, postcard, { records });
  });

/**
 * The yard as a home on a land keeps it: placed there (`placeOn`, from the guild land or the land of
 * its own it stands on), or for a player with none a new one made there with Leaf's dice, as any
 * first state is; none where it cannot be placed (the site was asked whether it holds it).
 */
const yardOnLand = (deps: Deps, yard: Yard | null, land: Land, now: number, lengths: readonly number[]) =>
  Effect.gen(function* () {
    if (yard !== null) {
      const did = placeOn(yard, land, lengths);
      return "refused" in did ? Option.none<Yard>() : Option.some(did.yard);
    }
    const made = create({ land, seed: yield* deps.random.intBetween(0, 0xffffffff) });
    made.at = now;
    return Option.some(made);
  });

/** What keeping a yard placed on its land writes, over the state stored (none: a new yard), as it stood. */
export function writingOf(playing: Playing, stored: Stored | null, made: string, held: Held, now: number): Writing {
  const { playerId: player, guest } = playing;
  const played = GAMES.works;
  const changed = made !== (stored?.state ?? made);
  return {
    player,
    played,
    rev: stored?.rev ?? null,
    made,
    stood: stored === null ? null : (played.read(stored.state, null)?.standing() ?? null),
    guest,
    at: now,
    left: {
      text: made,
      changed,
      standing: changed ? held.standing() : null,
      won: [],
      dueAt: standsStill(held, player, guest) ? null : now,
      postcard: held.post(changed),
    },
    done: NOTHING_DONE,
  };
}

/** The yard's one transaction (see the module's header): `from`, the home moved from, if any. */
const keepAll = (deps: Deps, keeping: Writing, claim: Claim, text: string, from: Claim | null) =>
  deps.sql
    .withTransaction(
      Effect.gen(function* () {
        yield* deps.lands.keep(text, keeping.at);
        const claimed = yield* from === null ? deps.claims.keep(claim) : deps.claims.move(from.site, claim);
        if (claimed !== "kept") return yield* new ClaimRefused({ why: claimed });
        if (keeping.rev === null) yield* deps.coins.open(keeping.player, keeping.at);
        return yield* writer(deps)(keeping);
      }),
    )
    .pipe(Effect.catchTag("SqlError", Effect.die));

const claimRefusal = (why: ClaimRefused["why"]): Refusal =>
  why === "site_taken"
    ? refused("site_taken", "Somebody has taken that site")
    : refused("has_home", "You have a home already");

/**
 * A home on a site, kept (`keepAll`): the yard placed on the site's land, or a new one there; moved
 * from `from`, the player's home, if they have one, its cart routes' ends at home moved with it, each
 * of the length given (`lengths`, `route-keeping.ts`'s `lengthsFor`). After it, the yard's watchers are told it
 * changed. A claim refused comes back as the page's refusal; `Lost` where the yard was written
 * meanwhile, for the take to be tried again.
 */
export function keepHome(
  deps: Deps,
  playing: Playing,
  read: Read,
  made: { readonly box: SiteBox; readonly text: string; readonly landNs: bigint },
  from: Claim | null,
  lengths: readonly number[] = [],
) {
  return Effect.gen(function* (): Effect.fn.Return<Taking, Lost> {
    const { box, text } = made;
    const player = playing.playerId;
    const now = yield* Clock.currentTimeMillis;
    const id = landId(text);
    const land = landFromRecord(text, id);
    if (land === null) return yield* Effect.die(new Error(`The land of site ${box.site} does not read back`));
    const placed = yield* yardOnLand(deps, read.yard, land, now, lengths);
    if (Option.isNone(placed)) return refused("does_not_hold", "Your yard does not fit on that site");
    const kept = FACTORY.encode(placed.value);
    const played = GAMES.works;
    // Read back with every land it names: the new one, and its outposts' own.
    const held = yield* heldOf(deps, kept, read.stored?.postcard ?? null, id, text);
    if (held === null) return yield* Effect.die(new Error(`The yard placed on site ${box.site} does not read back`));
    const keeping = writingOf(playing, read.stored, kept, held, now);
    const claim = claimOf(box, player, id, now, from === null ? null : now);
    const clock = yield* Clock.Clock;
    const began = clock.monotonicTimeNanosUnsafe();
    const done = yield* Effect.result(keepAll(deps, keeping, claim, text, from));
    const keepNs = clock.monotonicTimeNanosUnsafe() - began;
    if (Result.isFailure(done)) {
      if (done.failure instanceof Lost) return yield* done.failure;
      return claimRefusal(done.failure.why);
    }
    const room = visitRoom(played.id, player);
    if (deps.watchers.heard(room)) deps.watchers.tell(room, JSON.stringify({ t: "changed", rev: done.success.rev }));
    yield* Effect.logInfo("country_home_taken").pipe(
      Effect.annotateLogs({
        player,
        site: box.site,
        from: from?.site ?? null,
        land_ms: ms(made.landNs),
        keep_ms: ms(keepNs),
      }),
    );
    return { is: "taken", claim, rev: done.success.rev };
  });
}

/**
 * The player's yard as Leaf changes it outside the play service's commands (a home taken or moved, an
 * outpost taken or given up, a route joined, a cart bought): brought to now first, as a command's yard
 * is, so a change never reaches back through the time gone (a cart bought after a night away carries
 * nothing in the night). It is run on here from where it was kept, under what it was, as the play
 * service runs a yard on before a command (`Game.advance`), and kept with the change in its one
 * transaction, over the `rev` read. A yard that stands still is brought to now at once.
 */
export const yardNow = (deps: Deps, playing: Playing) =>
  Effect.gen(function* (): Effect.fn.Return<Read | Unreadable> {
    const read = yield* yardOf(deps, playing.playerId);
    if ("is" in read || read.yard === null) return read;
    FACTORY.advance(read.yard, ctxOf(playing, yield* Clock.currentTimeMillis, 0, 0, NOTHING_GIVEN));
    return read;
  });

/** The player's yard as stored, read on the land record it names (`LandRecords`): none yet, the yard, or one that does not read. */
export const yardOf = (deps: Deps, player: PlayerId) =>
  Effect.gen(function* (): Effect.fn.Return<Read | Unreadable> {
    const found = yield* deps.store.read(player, GAMES.works.id);
    if (Option.isNone(found)) return { yard: null, stored: null };
    const named = yield* deps.lands.named(landsNamed(found.value.state));
    const lands = new Map<string, Land>();
    for (const [id, body] of "records" in named ? named.records : []) {
      const land = landFromRecord(body, id);
      if (land) lands.set(id, land);
    }
    const yard = FACTORY.decode(found.value.state, lands);
    return yard === null ? UNREADABLE : { yard, stored: found.value };
  });
