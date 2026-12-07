/**
 * Homes in the country (`docs/COUNTRY.md` 6 and 8), while it is open: which sites a player may take
 * (`choices`), taking one or moving a home to one (`take`), the claims of a town for a map
 * (`claims`), where the yard on a land record stands (`onLand`), and the room's marks kept to the
 * claims (`mark`). Shut, there is none of it: every answer is `shut`.
 *
 * A yard is offered every free home site of an open town that holds it (`holds`, for the plots it
 * holds anything of: `reachedPlots`); a yard within the first ring is held by every one, and nothing
 * is worked out for it. Where fewer than `SECONDS_UNDER` free home sites of the open towns hold it,
 * the capital's second-kind sites that hold it are offered too, its land made under the home rule on
 * the larger outline: only those whose land passes every check a home's land is held to
 * (`SOUND_SECONDS`). What takes seconds is worked out on the sites' thread and answered "coming"
 * meanwhile (`sites.ts`).
 *
 * A player with a home moves it by taking another site, while every plot their yard holds is the
 * guild land's (it holds none of its site's own land) and a day has passed since they last moved
 * (`movingOf`). Taking or moving, the site's land is made on the sites' thread, then kept in the
 * yard's one transaction (`home-keeping.ts`); after it the room's marks follow (the old site's
 * gone, the new one's put). A yard written meanwhile (`Lost`) has the whole take tried again.
 */
import { OPEN_TOWNS } from "@sequoia-leaf/country";
import { LAND, reachedPlots, type Yard } from "@sequoia-leaf/factory";
import { readParcelId } from "@sequoia-leaf/land";
import { Clock, Context, Effect, Layer, Option, Semaphore } from "effect";
import { SecureRandom } from "effect/crypto";
import { SqlClient } from "effect/sql";

import { PlayerNames } from "../game/names.ts";
import { Ledger } from "../ledger/store.ts";
import { CountryRoom } from "../live/country.ts";
import { Watchers } from "../live/watchers.ts";
import type { Changed } from "../play/change.ts";
import { Coins } from "../play/coins.ts";
import { keptPieces } from "../play/kept.ts";
import { LandRecords } from "../play/lands.ts";
import { Play, type Playing } from "../play/service.ts";
import { PlayStore } from "../play/store.ts";
import type { Lost } from "../play/write.ts";
import { type Claim, Claims } from "./claims.ts";
import {
  type Coming,
  type Deps,
  keepHome,
  type Now,
  type Read,
  type Refusal,
  refused,
  retried,
  type Shut,
  type Taking,
  throughNow,
  type Unreadable,
  yardOf,
} from "./home-keeping.ts";
import { markClaims, type MarkLegs } from "./marks.ts";
import { NaturalLands, naturalTaking } from "./natural.ts";
import { type GivingUp, type OutpostChoices, outpostsOn, type OutpostTaking, type Places } from "./outpost-keeping.ts";
import { type Buying, type Ends, type Joining, lengthsFor, routesOn, type Sending } from "./route-keeping.ts";
import { listOf, NO_ROUTES, type RoutesList, routesOf } from "./route-marks.ts";
import type { SiteBox } from "./site-work.ts";
import { type Asked, CountrySites, LAND_NOT_MADE, type Sites } from "./sites.ts";

export type { Coming, Refusal, Shut, Taking } from "./home-keeping.ts";

/** Under how many free home sites of the open towns holding a yard the capital's second-kind sites are offered too. */
export const SECONDS_UNDER = 20;
/** How long after moving a home a player must wait to move it again. */
export const MOVE_EVERY = 24 * 60 * 60_000;

const SHUT: Shut = { is: "shut" };

/** A site as a chooser shows it: whether it is free, whether it holds the player's yard, and whether it is their home. */
export interface Choice {
  readonly site: number;
  readonly kind: SiteBox["kind"];
  readonly free: boolean;
  readonly holds: boolean;
  readonly yours: boolean;
}

/** Whether a home may be moved now; if not, why, and from when for one moved lately. */
export type Moving =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly code: "bought_land" | "moved_lately";
      readonly message: string;
      readonly from: number | null;
    };

/** The sites of a town as a player may choose among them: their home, if any, and whether they may move it. */
export type Choosing =
  | Shut
  | Coming
  | Unreadable
  | { readonly is: "not_open" }
  | {
      readonly is: "chosen";
      readonly home: number | null;
      /** Whether the player has a Works yard at all: taking a home starts one for a player with none. */
      readonly yard: boolean;
      readonly sites: readonly Choice[];
      readonly move: Moving | null;
    };

/** A claim of a town as a map shows it. */
export interface TownClaim {
  readonly site: number;
  readonly kind: Claim["kind"];
  readonly name: string | null;
}

/** The guild land's plots, by id: a home whose yard holds only these may move. */
const GUILD_PLOTS = new Set(LAND.plots.map((p) => p.id));

/** Whether a yard has reached no further than the first ring: every home site holds it. */
const homestead = (reached: readonly string[]): boolean =>
  reached.every((id) => (LAND.plots.find((p) => p.id === id)?.ring ?? Infinity) <= 1);

/** An instant as a page reads it. */
const iso = (at: number): string => new Date(at).toISOString();

/**
 * Whether a home may move now: its yard holds no plot of its site's own (each it owns, has cleared,
 * is clearing or has smog on is the guild land's), and a day has passed since it last moved.
 */
export function movingOf(home: Claim, yard: Yard | null, now: number): Moving {
  const own = (yard === null ? [] : reachedPlots(yard)).find((id) => !GUILD_PLOTS.has(id));
  if (yard !== null && own !== undefined) {
    const name = yard.land.plots.find((p) => p.id === own)?.name ?? "land of its site's own";
    return {
      allowed: false,
      code: "bought_land",
      message: `Your yard holds ${name}, which is its site's own land, so it stays where it is`,
      from: null,
    };
  }
  const from = home.movedAt === null ? null : home.movedAt + MOVE_EVERY;
  if (from === null || now >= from) return { allowed: true };
  return {
    allowed: false,
    code: "moved_lately",
    message: `You moved less than a day ago. You may move again from ${iso(from)}`,
    from,
  };
}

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
    /** The claim whose yard stands on a land record, with its owner's name; none for a land on no claim. */
    readonly onLand: (
      landId: string,
    ) => Effect.Effect<Shut | Option.Option<{ readonly claim: Claim; readonly name: string | null }>>;
    /** Every cart route in the country, as the marks were last made (`listOf`). */
    readonly routes: Effect.Effect<Shut | RoutesList>;
    /** Keeps the room's marks to the claims kept; says how many it put and dropped. */
    readonly mark: Effect.Effect<{ readonly put: number; readonly dropped: number }>;
    /** A town's home sites as outposts, and what the next outpost costs or why one may not be taken (`outpost-keeping.ts`). */
    readonly outposts: (playing: Playing, town: number) => Effect.Effect<OutpostChoices>;
    /** The player's places, the home and each outpost, with the drive to each from the home's gate (`outpost-keeping.ts`). */
    readonly places: (playing: Playing) => Effect.Effect<Places>;
    /** Takes an outpost on a site at the price the player was shown (`asked`), or answers as taken one the player has there already. */
    readonly takeOutpost: (playing: Playing, site: number, asked: number) => Effect.Effect<OutpostTaking>;
    /** Gives up the player's outpost on a site, while nothing stands on it but its house. */
    readonly giveUpOutpost: (playing: Playing, site: number) => Effect.Effect<GivingUp>;
    /** Joins a loading dock to a cart dock in another of the player's yards by a route (`route-keeping.ts`). */
    readonly joinRoute: (playing: Playing, ends: Ends) => Effect.Effect<Joining>;
    /** Buys one of the player's routes another cart, at the price the page showed (`asked`). */
    /** Buys the route of a name (`Route.id`, given when it was joined and never again) another cart. */
    readonly buyCart: (playing: Playing, route: number, asked: number) => Effect.Effect<Buying>;
    /** Where a loading dock of the player's may send: each other yard of theirs, with the road's length and a cart's time there and back (`route-keeping.ts`). */
    readonly routeSends: (
      playing: Playing,
      from: number | null,
      load: { readonly x: number; readonly y: number },
    ) => Effect.Effect<Sending>;
  }
>()("leaf/Homes") {
  static readonly layer = Layer.effect(
    Homes,
    Effect.gen(function* () {
      const sites = yield* CountrySites;
      const deps: Deps = {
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
        play: yield* Play,
        natural: yield* NaturalLands,
      };
      const marked = new Map<number, string>();
      // Every route in the country as one list, made as the marks are: after each change of the country's and each minute.
      const listed = { now: NO_ROUTES };
      // Each route's legs by its two sites, worked out once on the sites' thread: the plan never changes.
      const legsKept = new Map<string, MarkLegs>();
      const legsOf = (from: number, to: number) =>
        Effect.gen(function* (): Effect.fn.Return<MarkLegs | null> {
          const had = legsKept.get(`${from}>${to}`);
          if (had !== undefined || sites === null) return had ?? null;
          const got = yield* sites.routeLength(from, to);
          if ("coming" in got || got.legs === null || got.towns === null) return null;
          const legs = { legs: got.legs, towns: got.towns };
          legsKept.set(`${from}>${to}`, legs);
          return legs;
        });
      // One refresh at a time, each reading the claims as it begins: one held up asking Mojang for a
      // name never puts its older list in the room after a newer one.
      const oneAtATime = yield* Semaphore.make(1);
      const mark = oneAtATime.withPermit(
        Effect.gen(function* () {
          if (sites === null) return { put: 0, dropped: 0 };
          const claims = yield* deps.claims.all;
          const names = yield* deps.names.of([...new Set(claims.map((c) => c.playerId))]);
          const routes = yield* routesOf(deps.store, claims, legsOf);
          listed.now = listOf(routes, claims, names);
          return markClaims(deps.room, claims, names, marked, routes);
        }),
      );
      // Loaded into the room as Leaf starts, and again after each home taken or moved: on a fiber of
      // its own, as an owner's name Leaf does not have yet is asked of Mojang, which nothing waits for.
      const scope = yield* Effect.scope;
      const markSoon = Effect.asVoid(Effect.forkIn(mark, scope));
      yield* markSoon;
      const homes = sites === null ? null : homesOn(sites, deps, markSoon);
      const outposts = sites === null ? null : outpostsOn(sites, deps, markSoon);
      const routes = sites === null ? null : routesOn({ sites, deps, markSoon });
      return Homes.of({
        choices: (playing, town) => (homes === null ? Effect.succeed(SHUT) : homes.choices(playing, town)),
        take: (playing, site) => (homes === null ? Effect.succeed(SHUT) : homes.take(playing, site)),
        claims: (town) => (homes === null ? Effect.succeed(SHUT) : homes.claims(town)),
        onLand: (landId) => (homes === null ? Effect.succeed(SHUT) : homes.onLand(landId)),
        routes: Effect.sync(() => (sites === null ? SHUT : listed.now)),
        mark,
        outposts: (playing, town) => (outposts === null ? Effect.succeed(SHUT) : outposts.choices(playing, town)),
        places: (playing) => (outposts === null ? Effect.succeed(SHUT) : outposts.places(playing)),
        takeOutpost: (playing, site, asked) =>
          outposts === null ? Effect.succeed(SHUT) : outposts.take(playing, site, asked),
        giveUpOutpost: (playing, site) => (outposts === null ? Effect.succeed(SHUT) : outposts.giveUp(playing, site)),
        joinRoute: (playing, ends) => (routes === null ? Effect.succeed(SHUT) : routes.join(playing, ends)),
        buyCart: (playing, route, asked) =>
          routes === null ? Effect.succeed(SHUT) : routes.buyCart(playing, route, asked),
        routeSends: (playing, from, load) =>
          routes === null ? Effect.succeed(SHUT) : routes.sends(playing, from, load),
      });
    }),
  );
}

/** What yards are offered, on the country's sites and the claims kept. */
function offersOn(sites: Sites, claims: Claims["Service"]) {
  /** An open town's home sites as offered to a yard that has reached these plots (none held where `held` is false); or coming. */
  const townOffer = (town: number, reached: readonly string[], home: number | null, held: boolean) =>
    Effect.gen(function* (): Effect.fn.Return<Asked<readonly Choice[]>> {
      const all = yield* sites.homes(town);
      if (all.is === "coming") return all;
      const holding = !held || homestead(reached) ? null : yield* sites.holding(town, reached);
      if (holding?.is === "coming") return holding;
      const taken = new Set((yield* claims.ofTown(town)).map((c) => c.site));
      const value = all.value.map((b): Choice => ({
        site: b.site,
        kind: b.kind,
        free: !taken.has(b.site),
        holds: held && !sites.unmade(b.site) && (holding?.value.has(b.site) ?? true),
        yours: b.site === home,
      }));
      return { is: "kept", value };
    });
  /** What a yard is offered across the open towns; coming while any of it is worked out. */
  const offered = (reached: readonly string[], home: number | null, held = true) =>
    Effect.gen(function* (): Effect.fn.Return<Asked<Offered>> {
      const homes = new Map<number, readonly Choice[]>();
      for (const town of OPEN_TOWNS) {
        const offer = yield* townOffer(town, reached, home, held);
        if (offer.is === "coming") return offer;
        homes.set(town, offer.value);
      }
      const free = [...homes.values()].flat().filter((c) => c.free && c.holds).length;
      if (!held || free >= SECONDS_UNDER) return { is: "kept", value: { homes, seconds: [] } };
      const second = yield* sites.seconds(reached);
      if (second.is === "coming") return second;
      const taken = new Set((yield* claims.ofTown(0)).map((c) => c.site));
      const seconds = second.value.map((b): Choice => ({
        site: b.site,
        kind: b.kind,
        free: !taken.has(b.site),
        holds: true,
        yours: b.site === home,
      }));
      return { is: "kept", value: { homes, seconds } };
    });
  return offered;
}

/** The home choices, takes and moves, on the country's sites. */
function homesOn(sites: Sites, deps: Deps, markSoon: Effect.Effect<void>) {
  const { claims } = deps;
  const offered = offersOn(sites, claims);

  const choices = (playing: Playing, town: number) =>
    Effect.gen(function* (): Effect.fn.Return<Choosing> {
      if (!OPEN_TOWNS.includes(town)) return { is: "not_open" };
      const read = yield* yardOf(deps, playing.playerId);
      if ("is" in read) return read;
      const home = Option.getOrNull(yield* claims.homeOf(playing.playerId));
      const move = home === null ? null : movingOf(home, read.yard, yield* Clock.currentTimeMillis);
      // A yard that holds land of its site's own is held by no other site: nothing is worked out for it.
      const held = move === null || move.allowed || move.code === "moved_lately";
      const offer = yield* offered(read.yard === null ? [] : reachedPlots(read.yard), home?.site ?? null, held);
      if (offer.is === "coming") return offer;
      const own = offer.value.homes.get(town) ?? [];
      const listed = town === 0 ? [...own, ...offer.value.seconds] : own;
      return { is: "chosen", home: home?.site ?? null, yard: read.yard !== null, sites: listed, move };
    });

  const take = (playing: Playing, site: number) =>
    Effect.gen(function* () {
      const began = yield* Clock.currentTimeMillis;
      const taking = yield* retried(
        takeOnce(playing, site),
        refused("site_taken", "Your yard changed as the site was taken. Try again"),
      );
      if (taking.is !== "taken") return taking;
      yield* markSoon;
      const took = (yield* Clock.currentTimeMillis) - began;
      yield* Effect.logInfo("country_home_taken").pipe(
        Effect.annotateLogs({ player: playing.playerId, site, moved: taking.claim.movedAt !== null, took_ms: took }),
      );
      return taking;
    });

  /** Why a player may not take this site now, as a home or a move; or nothing. */
  const refusalOf = (home: Claim | null, read: { readonly yard: Yard | null }, site: number) =>
    Effect.gen(function* (): Effect.fn.Return<Refusal | null> {
      if (home?.site === site) return refused("site_taken", "That site is your home already");
      if (home !== null) {
        const move = movingOf(home, read.yard, yield* Clock.currentTimeMillis);
        if (!move.allowed) return refused(move.code, move.message);
      }
      if ((yield* claims.all).some((c) => c.site === site))
        return refused("site_taken", "Somebody has taken that site");
      return null;
    });

  /** Whose the site is and whether the player may move now: refused before any work (`throughNow`'s first step). */
  const takeable = (playing: Playing, site: number) => (kept: Read) =>
    Effect.flatMap(claims.homeOf(playing.playerId), (home) => refusalOf(Option.getOrNull(home), kept, site));

  /** A take or a move, tried once through `throughNow`: refused, coming, or kept (`keepHome`); `Lost` where the yard was written meanwhile. */
  const takeOnce = (playing: Playing, site: number) =>
    throughNow(deps, playing, "home", takeable(playing, site), takeNow(playing, site));

  /**
   * A site's land as a home for a yard that has reached these plots, or why not: whether it may be taken
   * as a home asked first (`takeable`), whichever way its land then comes; then, for a yard within the
   * first ring, the site's natural land where it is made (the land its making would give), else made on
   * the sites' thread, which says too whether the site holds the yard.
   */
  const homeLandOf = (site: number, reached: readonly string[], second: boolean) =>
    Effect.gen(function* (): Effect.fn.Return<{ readonly box: SiteBox; readonly text: string } | Coming | Refusal> {
      const may = yield* sites.takeable(site, "home");
      if ("coming" in may) return { is: "coming", seconds: may.coming };
      if ("refused" in may) return refusedSite(may.refused, second);
      const natural = homestead(reached) ? yield* naturalTaking(deps.natural, deps.lands, may.box, "home") : null;
      const made = natural ?? (yield* sites.land(site, reached));
      if ("coming" in made) return { is: "coming", seconds: made.coming };
      if ("refused" in made) return refusedSite(made.refused, second);
      if ("holdsNot" in made) return refused("does_not_hold", `${plotName(made.holdsNot)} does not fit on that site`);
      return made;
    });

  /** A take or a move on the yard brought to now: checked again, its land made, kept with its claim. */
  const takeNow = (playing: Playing, site: number) => (now: Now) =>
    Effect.gen(function* (): Effect.fn.Return<Changed<Taking>, Lost> {
      const home = Option.getOrNull(yield* claims.homeOf(playing.playerId));
      const no = yield* refusalOf(home, now, site);
      if (no !== null) return { answer: no };
      const reached = now.yard === null ? [] : reachedPlots(now.yard);
      const offer = yield* offered(reached, home?.site ?? null);
      if (offer.is === "coming") return { answer: offer };
      const second = offer.value.seconds.some((c) => c.site === site);
      // A second-kind site the yard is not offered is refused before its land is made.
      if (readParcelId(site).kind === "second" && !second) return { answer: notOffered };
      const made = yield* homeLandOf(site, reached, second);
      if (!("box" in made)) return { answer: made };
      // A move takes the player's cart routes with it: each end at home measured anew from the plan.
      const routes = yield* lengthsFor(sites, now.yard, site);
      if (!("lengths" in routes)) return { answer: routes };
      return yield* keepHome(deps, playing, now, { box: made.box, text: made.text }, home, routes.lengths);
    });

  /** The claims of a town, each with its owner's name. */
  const townClaims = (town: number) =>
    Effect.gen(function* () {
      const kept = yield* claims.ofTown(town);
      const names = yield* deps.names.of([...new Set(kept.map((c) => c.playerId))]);
      return kept.map((c): TownClaim => ({ site: c.site, kind: c.kind, name: names.get(c.playerId) ?? null }));
    });

  /** The claim whose yard stands on a land, with its owner's name. */
  const onLand = (landId: string) =>
    Effect.gen(function* () {
      const claim = yield* claims.onLand(landId);
      if (Option.isNone(claim)) return Option.none();
      const names = yield* deps.names.of([claim.value.playerId]);
      return Option.some({ claim: claim.value, name: names.get(claim.value.playerId) ?? null });
    });

  return { choices, take, claims: townClaims, onLand };
}

// Offered only to a yard fewer than `SECONDS_UNDER` home sites hold, and only one whose land is sound (`SOUND_SECONDS`).
const notOffered = refused("not_offered", "That larger site is not offered to your yard");

const plotName = (id: string): string => LAND.plots.find((p) => p.id === id)?.name ?? "A plot of your yard";

const refusedSite = (why: "no_such_site" | "town_not_open" | "not_made", second: boolean): Refusal => {
  if (why === "not_made") return refused("land_not_made", LAND_NOT_MADE);
  return why === "no_such_site" && !second
    ? refused("no_such_site", "There is no such site")
    : refused("town_not_open", "That site is not in a town open for homes");
};
