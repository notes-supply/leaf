import { type PlayerId, visitRoom } from "@sequoia-leaf/core";
/**
 * Taking a home (`docs/COUNTRY.md` 6 and 8), while the country is open: which sites a player may
 * take (`choices`), taking one (`take`), the claims of a town for a map (`claims`), and the room's
 * marks kept to the claims (`mark`). Shut, there is none of it: every answer is `shut`.
 *
 * A yard is offered every free home site of an open town that holds it (`holds`, for the plots it
 * has reached: `reachedPlots`); a yard within the first ring is held by every one, and nothing is
 * worked out for it. Where fewer than `SECONDS_UNDER` free home sites of the open towns hold it, the
 * capital's second-kind sites that hold it are offered too, its land made under the home rule on the
 * larger outline. What takes seconds is worked out on the sites' thread and answered "coming" meanwhile (`sites.ts`).
 *
 * Taking one: the site's land is made on the sites' thread, as a record; then in the yard's one
 * transaction (the play service's writer, over the `rev` the yard was read at) the claim is kept,
 * which its primary key refuses for a site taken first and its index for a second home, the record
 * kept, and the yard placed on it (`placeOn`) and kept, or a new one made there for a player with
 * none. After it, the room is told the mark and the yard's watchers that it changed. Nothing of a
 * refused take is kept; a yard written meanwhile (`Lost`) has the whole take tried again.
 */
import { OPEN_TOWNS } from "@sequoia-leaf/country";
import {
  create,
  FACTORY,
  LAND,
  type Land,
  landFromRecord,
  placeOn,
  reachedPlots,
  type Yard,
} from "@sequoia-leaf/factory";
import { readParcelId } from "@sequoia-leaf/land";
import { Clock, Context, Data, Effect, Layer, Option, Result, Schedule } from "effect";
import { SecureRandom } from "effect/crypto";
import { SqlClient } from "effect/sql";

import { PlayerNames } from "../game/names.ts";
import { Ledger } from "../ledger/store.ts";
import { CountryRoom } from "../live/country.ts";
import { Watchers } from "../live/watchers.ts";
import { Coins } from "../play/coins.ts";
import { GAMES, type Held } from "../play/games.ts";
import { keptPieces } from "../play/kept.ts";
import { landId, LandRecords } from "../play/lands.ts";
import type { Playing } from "../play/service.ts";
import { PlayStore, type Stored } from "../play/store.ts";
import { standsStill } from "../play/tending.ts";
import { Lost, NOTHING_DONE, writer, type Writing } from "../play/write.ts";
import { type Claim, Claims } from "./claims.ts";
import { markClaims } from "./marks.ts";
import type { SiteBox } from "./site-work.ts";
import { type Asked, CountrySites, type Sites } from "./sites.ts";

/** A claim its table would not keep, which undoes the take's transaction: its site somebody's, or its player's home there already. */
class ClaimRefused extends Data.TaggedError("ClaimRefused")<{ readonly why: "site_taken" | "has_home" }> {}

/** Under how many free home sites of the open towns holding a yard the capital's second-kind sites are offered too. */
export const SECONDS_UNDER = 20;
/** How many times a take is tried, its yard having been written meanwhile. */
const TRIES = 3;

/** A site as a chooser shows it: whether it is free, and whether it holds the player's yard. */
export interface Choice {
  readonly site: number;
  readonly kind: SiteBox["kind"];
  readonly free: boolean;
  readonly holds: boolean;
}

export type Shut = { readonly is: "shut" };
export type Coming = { readonly is: "coming"; readonly seconds: number };
export type Unreadable = { readonly is: "unreadable" };
const SHUT: Shut = { is: "shut" };
const UNREADABLE: Unreadable = { is: "unreadable" };

/** Which sites of a town a player may take: their home, if they have one, else every site with whether it is free and holds their yard. */
export type Choosing =
  | Shut
  | Coming
  | Unreadable
  | { readonly is: "not_open" }
  | { readonly is: "chosen"; readonly home: number | null; readonly sites: readonly Choice[] };

/** Why a site is not taken, as a page shows it. */
export type Refusal = {
  readonly is: "refused";
  readonly code: "site_taken" | "town_not_open" | "does_not_hold" | "has_home" | "no_such_site" | "not_offered";
  readonly message: string;
};

export type Taking =
  Shut | Coming | Unreadable | Refusal | { readonly is: "taken"; readonly claim: Claim; readonly rev: number };

/** A claim of a town as a map shows it. */
export interface TownClaim {
  readonly site: number;
  readonly kind: Claim["kind"];
  readonly name: string | null;
}

const refused = (code: Refusal["code"], message: string): Refusal => ({ is: "refused", code, message });

/** Whether a yard has reached no further than the first ring: every home site holds it. */
const homestead = (reached: readonly string[]): boolean =>
  reached.every((id) => (LAND.plots.find((p) => p.id === id)?.ring ?? Infinity) <= 1);

/** The sites a yard is offered: each open town's home sites, and the capital's second-kind sites where it is held by few. */
interface Offered {
  readonly homes: ReadonlyMap<number, readonly Choice[]>;
  readonly seconds: readonly Choice[];
}

export class Homes extends Context.Service<
  Homes,
  {
    readonly choices: (playing: Playing, town: number) => Effect.Effect<Choosing>;
    readonly take: (playing: Playing, site: number) => Effect.Effect<Taking>;
    readonly claims: (town: number) => Effect.Effect<Shut | readonly TownClaim[]>;
    /** Keeps the room's marks to the claims kept; says how many it put and dropped. */
    readonly mark: Effect.Effect<{ readonly put: number; readonly dropped: number }>;
  }
>()("leaf/Homes") {
  static readonly layer = Layer.effect(
    Homes,
    Effect.gen(function* () {
      const sites = yield* CountrySites;
      const deps = {
        sql: yield* SqlClient.SqlClient,
        store: yield* PlayStore,
        coins: yield* Coins,
        ledger: yield* Ledger,
        kept: yield* keptPieces,
        claims: yield* Claims,
        lands: yield* LandRecords,
        names: yield* PlayerNames,
        room: yield* CountryRoom,
        watchers: yield* Watchers,
        random: yield* SecureRandom.SecureRandom,
      };
      const marked = new Map<number, string>();
      const mark = Effect.gen(function* () {
        if (sites === null) return { put: 0, dropped: 0 };
        const claims = yield* deps.claims.all;
        const names = yield* deps.names.of([...new Set(claims.map((c) => c.playerId))]);
        return markClaims(deps.room, claims, names, marked);
      });
      // Loaded into the room as Leaf starts, and again after each home taken: on a fiber of its own,
      // as an owner's name Leaf does not have yet is asked of Mojang, which nothing waits for.
      const scope = yield* Effect.scope;
      const markSoon = Effect.asVoid(Effect.forkIn(mark, scope));
      yield* markSoon;
      const homes = sites === null ? null : homesOn(sites, deps, markSoon);
      return Homes.of({
        choices: (playing, town) => (homes === null ? Effect.succeed(SHUT) : homes.choices(playing, town)),
        take: (playing, site) => (homes === null ? Effect.succeed(SHUT) : homes.take(playing, site)),
        claims: (town) => (homes === null ? Effect.succeed(SHUT) : homes.claims(town)),
        mark,
      });
    }),
  );
}

type Deps = {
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

/** The player's yard as stored: none yet, the yard (a guild-land one: a placed yard's owner has a home), or one that does not read. */
const yardOf = (store: PlayStore["Service"], player: PlayerId) =>
  Effect.map(store.read(player, GAMES.works.id), (found) => {
    if (Option.isNone(found)) return { yard: null, stored: null };
    const yard = FACTORY.decode(found.value.state);
    return yard === null ? UNREADABLE : { yard, stored: found.value };
  });

/** The home choices and takes, on the country's sites. */
function homesOn(sites: Sites, deps: Deps, markSoon: Effect.Effect<void>) {
  const { claims } = deps;
  /** An open town's home sites as offered to a yard that has reached these plots; or coming. */
  const townOffer = (town: number, reached: readonly string[]) =>
    Effect.gen(function* (): Effect.fn.Return<Asked<readonly Choice[]>> {
      const all = yield* sites.homes(town);
      if (all.is === "coming") return all;
      const holding = homestead(reached) ? null : yield* sites.holding(town, reached);
      if (holding?.is === "coming") return holding;
      const taken = new Set((yield* claims.ofTown(town)).map((c) => c.site));
      const value = all.value.map((b): Choice => ({
        site: b.site,
        kind: b.kind,
        free: !taken.has(b.site),
        holds: holding?.value.has(b.site) ?? true,
      }));
      return { is: "kept", value };
    });
  /** What a yard is offered across the open towns; coming while any of it is worked out. */
  const offered = (reached: readonly string[]) =>
    Effect.gen(function* (): Effect.fn.Return<Asked<Offered>> {
      const homes = new Map<number, readonly Choice[]>();
      for (const town of OPEN_TOWNS) {
        const offer = yield* townOffer(town, reached);
        if (offer.is === "coming") return offer;
        homes.set(town, offer.value);
      }
      const free = [...homes.values()].flat().filter((c) => c.free && c.holds).length;
      if (free >= SECONDS_UNDER) return { is: "kept", value: { homes, seconds: [] } };
      const held = yield* sites.seconds(reached);
      if (held.is === "coming") return held;
      const taken = new Set((yield* claims.ofTown(0)).map((c) => c.site));
      const seconds = held.value.map((b): Choice => ({
        site: b.site,
        kind: b.kind,
        free: !taken.has(b.site),
        holds: true,
      }));
      return { is: "kept", value: { homes, seconds } };
    });

  const choices = (playing: Playing, town: number) =>
    Effect.gen(function* (): Effect.fn.Return<Choosing> {
      if (!OPEN_TOWNS.includes(town)) return { is: "not_open" };
      const home = yield* claims.homeOf(playing.playerId);
      if (Option.isSome(home)) return { is: "chosen", home: home.value.site, sites: [] };
      const read = yield* yardOf(deps.store, playing.playerId);
      if ("is" in read) return read;
      const offer = yield* offered(read.yard === null ? [] : reachedPlots(read.yard));
      if (offer.is === "coming") return offer;
      const own = offer.value.homes.get(town) ?? [];
      return { is: "chosen", home: null, sites: town === 0 ? [...own, ...offer.value.seconds] : own };
    });

  const take = (playing: Playing, site: number) =>
    takeOnce(playing, site).pipe(
      Effect.retry({ while: (e) => e instanceof Lost, schedule: Schedule.recurs(TRIES - 1) }),
      Effect.catchTag("Lost", () =>
        Effect.succeed(refused("site_taken", "Your yard changed as the site was taken. Try again")),
      ),
      Effect.tap((taking) => (taking.is === "taken" ? markSoon : Effect.void)),
    );

  /** A take, tried once: refused, coming, or kept (`keepHome`); `Lost` where the yard was written meanwhile. */
  const takeOnce = (playing: Playing, site: number) =>
    Effect.gen(function* (): Effect.fn.Return<Taking, Lost> {
      const player = playing.playerId;
      if (Option.isSome(yield* claims.homeOf(player))) return refused("has_home", "You have a home already");
      if ((yield* claims.all).some((c) => c.site === site))
        return refused("site_taken", "Somebody has taken that site");
      const read = yield* yardOf(deps.store, player);
      if ("is" in read) return read;
      const reached = read.yard === null ? [] : reachedPlots(read.yard);
      const offer = yield* offered(reached);
      if (offer.is === "coming") return offer;
      const second = offer.value.seconds.some((c) => c.site === site);
      // A second-kind site the yard is not offered is refused before its land is made.
      if (readParcelId(site).kind === "second" && !second) return notOffered;
      const clock = yield* Clock.Clock;
      const began = clock.monotonicTimeNanosUnsafe();
      const made = yield* sites.land(site, reached);
      const landNs = clock.monotonicTimeNanosUnsafe() - began;
      if ("coming" in made) return { is: "coming", seconds: made.coming };
      if ("refused" in made) return refusedSite(made.refused, second);
      if ("holdsNot" in made) return refused("does_not_hold", `${plotName(made.holdsNot)} does not fit on that site`);
      return yield* keepHome(deps, playing, read, made.box, made.text, landNs);
    });

  const townClaims = (town: number) =>
    Effect.gen(function* () {
      const kept = yield* claims.ofTown(town);
      const names = yield* deps.names.of([...new Set(kept.map((c) => c.playerId))]);
      return kept.map((c): TownClaim => ({ site: c.site, kind: c.kind, name: names.get(c.playerId) ?? null }));
    });

  return { choices, take, claims: townClaims };
}

const notOffered = refused(
  "not_offered",
  `A larger site is offered only to a yard fewer than ${SECONDS_UNDER} homes hold`,
);

const plotName = (id: string): string => LAND.plots.find((p) => p.id === id)?.name ?? "A plot of your yard";

const refusedSite = (why: "no_such_site" | "town_not_open", second: boolean): Refusal =>
  why === "no_such_site" && !second
    ? refused("no_such_site", "There is no such site")
    : refused("town_not_open", "That site is not in a town open for homes");

/** Nanoseconds in milliseconds, to the microsecond. */
const ms = (ns: bigint): number => Number(ns / 1000n) / 1000;

/** The claim a home on a site is kept as. */
const claimOf = (box: SiteBox, player: PlayerId, land: string, now: number): Claim => ({
  site: box.site,
  playerId: player,
  kind: "home",
  town: box.town,
  x: box.x,
  y: box.y,
  w: box.w,
  h: box.h,
  gateX: box.gate[0],
  gateY: box.gate[1],
  landId: land,
  takenAt: now,
});

/**
 * The yard as a home on a land keeps it: placed there (`placeOn`), or for a player with none a new
 * one made there with Leaf's dice, as any first state is; none where it cannot be placed (the site
 * was asked whether it holds it).
 */
const yardOnLand = (deps: Deps, yard: Yard | null, land: Land, now: number) =>
  Effect.gen(function* () {
    if (yard !== null) {
      const did = placeOn(yard, land);
      return "refused" in did ? Option.none<Yard>() : Option.some(did.yard);
    }
    const made = create({ land, seed: yield* deps.random.intBetween(0, 0xffffffff) });
    made.at = now;
    return Option.some(made);
  });

/**
 * The yard's one transaction for a home: the land record first, which the claim names; the claim,
 * whose refusal (a site taken first, or a second home) undoes the transaction; and the yard kept
 * over the `rev` it was read at, as the play service keeps one (`writer`), a new yard's Coins opened
 * with the welcome as any first state's are.
 */
const keepAll = (deps: Deps, keeping: Writing, claim: Claim, text: string, first: boolean) =>
  deps.sql
    .withTransaction(
      Effect.gen(function* () {
        yield* deps.lands.keep(text, keeping.at);
        const claimed = yield* deps.claims.keep(claim);
        if (claimed !== "kept") return yield* new ClaimRefused({ why: claimed });
        if (first) yield* deps.coins.open(keeping.player, keeping.at);
        return yield* writer(deps)(keeping);
      }),
    )
    .pipe(Effect.catchTag("SqlError", Effect.die));

/**
 * What keeping a yard placed on its land writes, over the state stored (none: a new yard). The yard
 * is kept as it stood, placed, and not run on here: a yard behind its moment (its owner away) is
 * due a tend at once (unless it stands still), so Leaf catches it up as it catches any up, a slice
 * at a time or on a worker, never in one go on the thread that serves.
 */
function writingOf(playing: Playing, stored: Stored | null, made: string, held: Held, now: number): Writing {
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

const claimRefusal = (why: ClaimRefused["why"]): Refusal =>
  why === "site_taken"
    ? refused("site_taken", "Somebody has taken that site")
    : refused("has_home", "You have a home already");

/**
 * A home on a site, kept (`keepAll`): the yard placed on the site's land, or a new one there. After
 * it, the yard's watchers are told it changed. A claim refused comes back as the page's refusal;
 * `Lost` where the yard was written meanwhile, for the take to be tried again.
 */
function keepHome(
  deps: Deps,
  playing: Playing,
  read: { readonly yard: Yard | null; readonly stored: Stored | null },
  box: SiteBox,
  text: string,
  landNs: bigint,
) {
  return Effect.gen(function* (): Effect.fn.Return<Taking, Lost> {
    const { playerId: player } = playing;
    const now = yield* Clock.currentTimeMillis;
    const id = landId(text);
    const land = landFromRecord(text, id);
    if (land === null) return yield* Effect.die(new Error(`The land of site ${box.site} does not read back`));
    const placed = yield* yardOnLand(deps, read.yard, land, now);
    if (Option.isNone(placed)) return refused("does_not_hold", "Your yard does not fit on that site");
    const made = FACTORY.encode(placed.value);
    const played = GAMES.works;
    const held = played.read(made, read.stored?.postcard ?? null, { records: new Map([[id, text]]) });
    if (held === null) return yield* Effect.die(new Error(`The yard placed on site ${box.site} does not read back`));
    const keeping = writingOf(playing, read.stored, made, held, now);
    const claim = claimOf(box, player, id, now);
    const clock = yield* Clock.Clock;
    const began = clock.monotonicTimeNanosUnsafe();
    const kept = yield* Effect.result(keepAll(deps, keeping, claim, text, read.stored === null));
    const keepNs = clock.monotonicTimeNanosUnsafe() - began;
    if (Result.isFailure(kept)) {
      if (kept.failure instanceof Lost) return yield* kept.failure;
      return claimRefusal(kept.failure.why);
    }
    const room = visitRoom(played.id, player);
    if (deps.watchers.heard(room)) deps.watchers.tell(room, JSON.stringify({ t: "changed", rev: kept.success.rev }));
    // What it cost: the land's making off the thread that serves, and the transaction on it.
    yield* Effect.logInfo("country_home_taken").pipe(
      Effect.annotateLogs({ player, site: box.site, land_ms: ms(landNs), keep_ms: ms(keepNs) }),
    );
    return { is: "taken", claim, rev: kept.success.rev };
  });
}
