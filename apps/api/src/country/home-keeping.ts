/**
 * Keeping a home (`docs/COUNTRY.md` 8), and the one way every change of the country's reaches a yard
 * (`throughNow`). A home is taken, or moved, on the yard as the play service holds it brought to now
 * (`Play.change`): placed on the site's land (`placeOn`), or new there for a player with none, and kept
 * by the play service over the `rev` its copy came from, in one transaction with the site's land
 * record and the claim (for a move, the old claim let go and the new kept). A claim its table refuses
 * (a site taken first, or a second home) undoes the transaction. The old land record of a home moved
 * stays, as every record does. Each home kept is logged with what it took (`country_home_taken`).
 */
import type { PlayerId } from "@sequoia-leaf/core";
import { create, FACTORY, type Land, landFromRecord, landsNamed, placeOn, type Yard } from "@sequoia-leaf/factory";
import { Effect, Option, Schedule } from "effect";
import type { SecureRandom } from "effect/crypto";
import type { SqlClient } from "effect/sql";

import type { PlayerNames } from "../game/names.ts";
import type { Ledger } from "../ledger/store.ts";
import type { CountryRoom } from "../live/country.ts";
import type { Watchers } from "../live/watchers.ts";
import type { Changed } from "../play/change.ts";
import type { CoinEntry, Coins } from "../play/coins.ts";
import { GAMES } from "../play/games.ts";
import type { keptPieces } from "../play/kept.ts";
import { landId, type LandRecords } from "../play/lands.ts";
import type { Play, Playing } from "../play/service.ts";
import type { PlayStore, Stored } from "../play/store.ts";
import { Lost } from "../play/write.ts";
import type { Claim, Claims } from "./claims.ts";
import type { NaturalLands } from "./natural.ts";
import type { SiteBox } from "./site-work.ts";
import { decodeOn } from "./standing.ts";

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
    | "no_road"
    | "land_not_made";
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
  readonly play: Play["Service"];
  /** Every site's natural land, which a take of it gives where it is the land the take would make (`naturalTaking`). */
  readonly natural: NaturalLands["Service"];
};

/** The player's yard as stored, read on the land it names: none yet (`yard` null), or the yard. */
export interface Read {
  readonly yard: Yard | null;
  readonly stored: Stored | null;
}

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

/**
 * A yard changed, to keep (`Play.change`): its text, read back with the land records it names (one
 * not kept yet: `record`), the Coins it moves, what else the transaction writes, its answer, and
 * whether it sets the yard on a land (`places`: a home taken or moved).
 */
export const toKeep = <A>(
  deps: Deps,
  yard: Yard,
  record: { readonly id: string; readonly text: string } | null,
  entries: readonly CoinEntry[],
  also: Effect.Effect<void, Lost | { readonly refused: A }>,
  answer: (rev: number) => A,
  places = false,
) =>
  Effect.gen(function* (): Effect.fn.Return<Changed<A>> {
    const text = FACTORY.encode(yard);
    // A changed state's postcard is made anew as it is kept (`Held.post`), whatever was stored.
    const held = yield* heldOf(deps, text, null, record?.id ?? null, record?.text ?? null);
    if (held === null) return yield* Effect.die(new Error("A yard changed by the country does not read back"));
    return { text, held, entries, also, answer, places };
  });

const claimRefusal = (why: "site_taken" | "has_home"): Refusal =>
  why === "site_taken"
    ? refused("site_taken", "Somebody has taken that site")
    : refused("has_home", "You have a home already");

/**
 * A home on a site, to keep (`toKeep`): the yard as the play service holds it placed on the site's
 * land, or a new one there; moved from `from`, the player's home, if they have one, its cart routes'
 * ends at home moved with it, each of the length given (`lengths`, `route-keeping.ts`'s `lengthsFor`).
 * Its transaction keeps the land record, then the claim (or for a move lets the old one go and keeps
 * the new), a claim its table refuses undoing it all and answered as the page's refusal; and for a
 * player with no state yet opens their Coins, as any first state does.
 */
export function keepHome(
  deps: Deps,
  playing: Playing,
  now: Now,
  made: { readonly box: SiteBox; readonly text: string },
  from: Claim | null,
  lengths: readonly number[] = [],
) {
  return Effect.gen(function* (): Effect.fn.Return<Changed<Taking>, Lost> {
    const { box, text } = made;
    const player = playing.playerId;
    const { at } = now;
    const id = landId(text);
    const land = landFromRecord(text, id);
    if (land === null) return yield* Effect.die(new Error(`The land of site ${box.site} does not read back`));
    const placed = yield* yardOnLand(deps, now.yard, land, at, lengths);
    if (Option.isNone(placed)) return { answer: refused("does_not_hold", "Your yard does not fit on that site") };
    const claim = claimOf(box, player, id, at, from === null ? null : at);
    const also = Effect.gen(function* () {
      yield* deps.lands.keep(text, at);
      const claimed = yield* from === null ? deps.claims.keep(claim) : deps.claims.move(from.site, claim);
      if (claimed !== "kept") return yield* Effect.fail({ refused: claimRefusal(claimed) });
      if (now.yard === null) yield* deps.coins.open(player, at);
    });
    const answer = (rev: number): Taking => ({ is: "taken", claim, rev });
    // Set on the site's land: a page that read the yard before plays on it no more (`playsOn`).
    return yield* toKeep<Taking>(deps, placed.value, { id, text }, [], also, answer, true);
  });
}

/**
 * Every change of the country's to a yard, each by the one way in (`throughNow`), which is told which
 * it carries: a home taken or moved, an outpost taken or given up, a route joined, a cart bought. A
 * change outside the game's commands moves what the yards it touches hold in their owner's hand
 * (`yardHandOf`), so that neighbours' pages take them anew: `test/country-hands.test.ts` makes each
 * of these through Leaf, this list its list, so that a new one cannot be missed.
 */
export const COUNTRY_CHANGES = ["home", "outpost", "giving up", "route", "cart"] as const;
export type CountryChange = (typeof COUNTRY_CHANGES)[number];

/** The yard as the play service holds it for a change (`Play.change`), brought to the job's moment: none yet (null), the `rev` it came from (0: not stored yet), its generation, and the moment. */
export interface Now {
  readonly yard: Yard | null;
  readonly rev: number;
  readonly born: number;
  readonly at: number;
}

/**
 * The one way a change of the country's reaches a player's yard (a home taken or moved, an outpost
 * taken or given up, a route joined, a cart bought: `docs/COUNTRY.md` 8 and 10), tried once:
 *
 * 1. **checked on the yard as kept** (`before`): read, no tick of it run; what catching it up cannot
 *    change (whose a site is, a dock not standing) is refused here, before any work;
 * 2. **done as a job of its own in the yard's lane** (`Play.change`), in the one order of the page's
 *    opens and batches: the play service brings the yard it holds to now as an open does (on its
 *    catch-up workers, or in its slices with a turn of the thread between, so no tick runs here),
 *    and hands it to `after`, which checks it again and changes it;
 * 3. **kept by the play service** over the `rev` its copy came from, in one transaction with the
 *    change's other parts (the claim, the record, the Coins), the copy left as what was kept.
 *
 * Nothing comes between the yard `after` is given and its keeping. Written meanwhile by another Leaf
 * or a tool (`Lost`), the caller tries it all again from 1 (`retried`, `TRIES` times in all, then
 * answers that the yard changed). A change never reaches back through the time gone: a cart bought
 * after a night away carries nothing in the night.
 */
export const throughNow = <R, A>(
  deps: Deps,
  playing: Playing,
  what: CountryChange,
  before: (kept: Read) => Effect.Effect<R | null>,
  after: (now: Now) => Effect.Effect<Changed<A>, Lost>,
) =>
  Effect.gen(function* (): Effect.fn.Return<A | R | Unreadable, Lost> {
    const kept = yield* yardOf(deps, playing.playerId);
    if ("is" in kept) return kept;
    const no = yield* before(kept);
    if (no !== null) return no;
    const done = yield* deps.play.change(playing, GAMES.works, (now) =>
      Effect.gen(function* (): Effect.fn.Return<Changed<A | Unreadable>, Lost> {
        const yard = now.text === null ? null : yield* decodeOn(deps.lands, now.text);
        if (now.text !== null && yard === null) return { answer: UNREADABLE };
        return yield* after({ yard, rev: now.rev ?? 0, born: now.born, at: now.at });
      }),
    );
    return done.status === "unreadable" ? UNREADABLE : done.answer;
  }).pipe(Effect.annotateLogs({ country_change: what }));

/** How many times a change is tried in all while its yard is written under it (`Lost`). */
export const TRIES = 3;

/** A change through `throughNow` tried again from its first step while its yard is written under it, `TRIES` times in all, then answered `changed`. */
export const retried = <A>(once: Effect.Effect<A, Lost>, changed: A) =>
  once.pipe(
    Effect.retry({ while: (e) => e instanceof Lost, schedule: Schedule.recurs(TRIES - 1) }),
    Effect.catchTag("Lost", () => Effect.succeed(changed)),
  );

/** The player's yard as stored, read on the land record it names (`LandRecords`): none yet, the yard, or one that does not read. */
export const yardOf = (deps: Deps, player: PlayerId) =>
  Effect.gen(function* (): Effect.fn.Return<Read | Unreadable> {
    const found = yield* deps.store.read(player, GAMES.works.id);
    if (Option.isNone(found)) return { yard: null, stored: null };
    const yard = yield* decodeOn(deps.lands, found.value.state);
    return yard === null ? UNREADABLE : { yard, stored: found.value };
  });
