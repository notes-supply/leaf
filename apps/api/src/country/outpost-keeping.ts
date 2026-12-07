/**
 * Outposts (`docs/COUNTRY.md` 10): a town's home sites as outposts (every town but the capital,
 * `outpostTown`), taking one, and giving one up. Taking one is the Works' rules' (`takeOutpost`: its
 * tier, its price, its house) done in the yard's one transaction with the land record, the claim (of
 * kind `outpost`) and the Coins, as taking a home is (`home-keeping.ts`): the record kept first, the
 * claim kept or the transaction undone (a site taken first), the Coins weighed against the balance
 * the transaction reads and posted keyed as a command's are (`coinKey`), and the yard kept over the
 * `rev` it was read at. A take asked again for the player's own outpost is answered as taken, and
 * moves nothing: however often a page asks, the Coins move once. Giving one up (while nothing stands
 * on it but its house) lets go of the claim with the outpost, for no Coins back; its land record
 * stays, as every record does. Each is a change through `throughNow`, kept by the play service on the
 * yard it holds; after either, the marks follow. A town's sites as outposts each say the drive to
 * them from the player's home, and so do the player's places (`placesOf`).
 */
import type { CoinChange, PlayerId } from "@sequoia-leaf/core";
import { outpostTown } from "@sequoia-leaf/country";
import {
  giveUpOutpost,
  giveUpRefusal,
  landFromRecord,
  MILLI,
  OUTPOST_TIERS,
  outpostPrice,
  outpostRefusal,
  takeOutpost,
  type Yard,
} from "@sequoia-leaf/factory";
import { Effect, Option } from "effect";

import type { Changed } from "../play/change.ts";
import { type CoinEntry, coinKey } from "../play/coins.ts";
import { GAMES } from "../play/games.ts";
import { landId } from "../play/lands.ts";
import type { Playing } from "../play/service.ts";
import { Lost } from "../play/write.ts";
import type { Claim } from "./claims.ts";
import {
  claimOf,
  type Coming,
  type Deps,
  type Now,
  type Read,
  retried,
  type Shut,
  throughNow,
  toKeep,
  type Unreadable,
  yardOf,
} from "./home-keeping.ts";
import { naturalTaking } from "./natural.ts";
import type { SiteBox, Way } from "./site-work.ts";
import { LAND_NOT_MADE, type Sites } from "./sites.ts";

/** Why an outpost is not taken or given up, as a page shows it. */
export type OutpostRefusal = {
  readonly is: "refused";
  readonly code:
    | "site_taken"
    | "town_not_open"
    | "no_such_site"
    | "no_home"
    | "too_many"
    | "not_yet"
    | "price_moved"
    | "not_enough_coins"
    | "not_yours"
    | "not_bare"
    | "land_not_made";
  readonly message: string;
};
export type OutpostTaking =
  Shut | Coming | Unreadable | OutpostRefusal | { readonly is: "taken"; readonly claim: Claim; readonly rev: number };
export type GivingUp = Shut | Unreadable | OutpostRefusal | { readonly is: "given"; readonly rev: number };
/** A town's site as an outpost: whether it is free and the player's, and the drive to it from their home's gate (`drive`: its lanes' and roads' tiles; null with no home or no way). */
export interface OutpostChoice {
  readonly site: number;
  readonly free: boolean;
  readonly yours: boolean;
  readonly drive: Way | null;
}
/** A town's home sites as outposts (`OutpostChoice`); what the next outpost costs, or why one may not be taken. */
export type OutpostChoices =
  | Shut
  | Coming
  | Unreadable
  | { readonly is: "not_open" }
  | {
      readonly is: "chosen";
      readonly sites: readonly OutpostChoice[];
      readonly price: number | null;
      readonly refused: Pick<OutpostRefusal, "code" | "message"> | null;
    };

/** One of the player's places: their home or an outpost, its site and town, and the drive to it from the home's gate (its lanes' and roads' tiles, the home's none; null where no way joins them). */
export interface Place {
  readonly site: number;
  readonly kind: "home" | "outpost";
  readonly town: number;
  readonly drive: Way | null;
}
/** Your places (`placesOf`): the home first, then each outpost in the yard's order; none for a player with no home. */
export type Places = Shut | Coming | Unreadable | { readonly is: "places"; readonly places: readonly Place[] };

const no = (code: OutpostRefusal["code"], message: string): OutpostRefusal => ({ is: "refused", code, message });
/** A site that may not be taken as an outpost, in the take's words. */
const refusedOutpost = (why: "no_such_site" | "town_not_open"): OutpostRefusal =>
  why === "town_not_open"
    ? no("town_not_open", "That town takes no outposts")
    : no("no_such_site", "There is no such site");

/** The player's balance, as the price is weighed against it. */
export const purseOf = (deps: Deps, player: PlayerId) =>
  Effect.map(deps.coins.balance(player), (balance) => ({ balance }));
/** The Coins a yard may spend on an outpost: the purse's and the till's whole Coins. */
export const spendable = (y: Yard, balance: number): number => balance + Math.floor(y.till / MILLI);

/** The Coins a change moves, as entries keyed as a command's are, for the state's generation `born`. */
export const entriesOf = (coins: readonly CoinChange[], player: PlayerId, born: number): CoinEntry[] => {
  const game = GAMES.works.id;
  return coins
    .filter((c) => c.amount !== 0)
    .map((c) => ({
      amount: c.amount,
      reason: c.reason,
      game,
      key: coinKey(game, player, born, c.key),
      free: c.free === true,
    }));
};

/** What taking and giving up outposts work through: the country's sites, Leaf's services, and the marks' refresh. */
export interface Keeping {
  readonly sites: Sites;
  readonly deps: Deps;
  readonly markSoon: Effect.Effect<void>;
}

/**
 * The outpost on a site, to keep (`toKeep`): the rules' take on the yard as the play service holds
 * it, its transaction keeping the site's land record, the claim and the Coins. A claim refused, or the
 * balance the price was weighed against moved, is `Lost`: taken again from the start, as a yard written
 * meanwhile is, the site read again (the player's own outpost, a take of theirs at once with this one,
 * or somebody's).
 */
const keepOutpost = (
  cx: Keeping,
  playing: Playing,
  now: Now & { readonly yard: Yard },
  made: { readonly box: SiteBox; readonly text: string },
  asked: number,
) =>
  Effect.gen(function* (): Effect.fn.Return<Changed<OutpostTaking>, Lost> {
    const player = playing.playerId;
    const { at } = now;
    const { box, text } = made;
    const id = landId(text);
    const land = landFromRecord(text, id);
    if (land === null) return yield* Effect.die(new Error(`The land of site ${box.site} does not read back`));
    const purse = yield* purseOf(cx.deps, player);
    const took = takeOutpost(now.yard, land, box.site, purse.balance, asked);
    if (!took.ok) return { answer: no(took.code, took.why) };
    const claim = claimOf(box, player, id, at, null, "outpost");
    const also = Effect.gen(function* () {
      yield* cx.deps.lands.keep(text, at);
      if ((yield* cx.deps.claims.keep(claim)) !== "kept") return yield* new Lost();
      if ((yield* cx.deps.coins.balance(player)) !== purse.balance) return yield* new Lost();
    });
    const entries = entriesOf(took.coins, player, now.born);
    return yield* toKeep<OutpostTaking>(cx.deps, now.yard, { id, text }, entries, also, (rev) => ({
      is: "taken",
      claim,
      rev,
    }));
  });

/** A take's checks that need no catching up: a home, and whose the site is (the player's own outpost answered as taken, nothing moved). */
const takeable = (cx: Keeping, player: PlayerId, site: number) => (kept: Read) =>
  Effect.gen(function* (): Effect.fn.Return<OutpostTaking | null> {
    const home = yield* cx.deps.claims.homeOf(player);
    if (kept.yard === null || Option.isNone(home)) return no("no_home", "Take a home before an outpost");
    const held = yield* cx.deps.claims.ofSite(site);
    if (Option.isNone(held)) return null;
    const mine = held.value.playerId === player && held.value.kind === "outpost";
    return mine
      ? { is: "taken", claim: held.value, rev: kept.stored?.rev ?? 0 }
      : no("site_taken", "Somebody has taken that site");
  });

/** A take tried once through `throughNow`: refused, coming, the player's own outpost already (taken, nothing moved), or kept. */
const takeOnce = (cx: Keeping, playing: Playing, site: number, asked: number) =>
  throughNow(cx.deps, playing, "outpost", takeable(cx, playing.playerId, site), takeNow(cx, playing, site, asked));

/** A take on the yard brought to now: checked again, its land made, kept with its claim and the Coins. */
const takeNow = (cx: Keeping, playing: Playing, site: number, asked: number) => (now: Now) =>
  Effect.gen(function* (): Effect.fn.Return<Changed<OutpostTaking>, Lost> {
    const player = playing.playerId;
    const home = yield* cx.deps.claims.homeOf(player);
    if (now.yard === null || Option.isNone(home)) return { answer: no("no_home", "Take a home before an outpost") };
    const held = yield* cx.deps.claims.ofSite(site);
    if (Option.isSome(held)) {
      const mine = held.value.playerId === player && held.value.kind === "outpost";
      if (mine) return { answer: { is: "taken", claim: held.value, rev: now.rev } };
      return { answer: no("site_taken", "Somebody has taken that site") };
    }
    const { balance } = yield* purseOf(cx.deps, player);
    const before = outpostRefusal(now.yard, spendable(now.yard, balance), asked);
    if (before !== null) return { answer: no(before.code, before.why) };
    const land = yield* outpostLandOf(cx, site);
    if ("box" in land) return yield* keepOutpost(cx, playing, { ...now, yard: now.yard }, land, asked);
    return { answer: land };
  });

/**
 * A site's land as an outpost, or why not: whether it may be taken as one asked first (`takeable`),
 * whichever way its land then comes; then its natural land where it is made (the land every outpost
 * there is given), else made on the sites' thread.
 */
const outpostLandOf = (cx: Keeping, site: number) =>
  Effect.gen(function* (): Effect.fn.Return<
    { readonly box: SiteBox; readonly text: string } | Coming | OutpostRefusal
  > {
    const may = yield* cx.sites.takeable(site, "outpost");
    if ("coming" in may) return { is: "coming", seconds: may.coming };
    if ("refused" in may) return refusedOutpost(may.refused);
    const made =
      (yield* naturalTaking(cx.deps.natural, cx.deps.lands, may.box, "outpost")) ?? (yield* cx.sites.outpostLand(site));
    if ("coming" in made) return { is: "coming", seconds: made.coming };
    if ("box" in made) return made;
    if ("refused" in made && made.refused === "not_made") return no("land_not_made", LAND_NOT_MADE);
    return refusedOutpost("refused" in made && made.refused === "town_not_open" ? "town_not_open" : "no_such_site");
  });

/** A give-up's checks that need no catching up: the outpost the player's, and bare (catching up stands nothing on it). */
const givable = (cx: Keeping, player: PlayerId, site: number) => (kept: Read) =>
  Effect.gen(function* (): Effect.fn.Return<GivingUp | null> {
    const held = yield* cx.deps.claims.ofSite(site);
    const mine = Option.isSome(held) && held.value.playerId === player && held.value.kind === "outpost";
    if (!mine || kept.yard === null) return no("not_yours", "You have no outpost there");
    const why = giveUpRefusal(kept.yard, site);
    return why === null ? null : no("not_bare", why);
  });

/** A give-up tried once through `throughNow`: refused, or the outpost let go with its claim. */
const giveUpOnce = (cx: Keeping, playing: Playing, site: number) =>
  throughNow(cx.deps, playing, "giving up", givable(cx, playing.playerId, site), giveUpNow(cx, playing, site));

/** A give-up on the yard brought to now: checked again, kept with its claim let go. */
const giveUpNow = (cx: Keeping, playing: Playing, site: number) => (now: Now) =>
  Effect.gen(function* (): Effect.fn.Return<Changed<GivingUp>, Lost> {
    const player = playing.playerId;
    const held = yield* cx.deps.claims.ofSite(site);
    const mine = Option.isSome(held) && held.value.playerId === player && held.value.kind === "outpost";
    if (!mine || now.yard === null) return { answer: no("not_yours", "You have no outpost there") };
    const why = giveUpOutpost(now.yard, site);
    if (why !== null) return { answer: no("not_bare", why) };
    const also = Effect.asVoid(cx.deps.claims.release(site, player));
    return yield* toKeep<GivingUp>(cx.deps, now.yard, null, [], also, (rev) => ({ is: "given", rev }));
  });

/** A town's home sites as outposts, with what the next outpost costs, or why one may not be taken. */
const choicesOf = (cx: Keeping, playing: Playing, town: number) =>
  Effect.gen(function* (): Effect.fn.Return<OutpostChoices> {
    if (!outpostTown(town)) return { is: "not_open" };
    const read = yield* yardOf(cx.deps, playing.playerId);
    if ("is" in read) return read;
    const asked = yield* cx.sites.outposts(town);
    if (asked.is === "coming") return asked;
    const home = yield* cx.deps.claims.homeOf(playing.playerId);
    // The drive to each site from the home's gate, kept for the town and the home on the sites' thread.
    const drives = Option.isNone(home) ? null : yield* cx.sites.drives(home.value.site, town);
    if (drives?.is === "coming") return drives;
    const taken = new Map((yield* cx.deps.claims.ofTown(town)).map((c) => [c.site, c.playerId]));
    const { balance } = yield* purseOf(cx.deps, playing.playerId);
    // Refused as a take is: no home claimed (a yard of its own or not), then the rules' reasons.
    const y = read.yard;
    const refusal =
      y === null || Option.isNone(home)
        ? { code: "no_home" as const, why: "Take a home before an outpost" }
        : outpostRefusal(y, spendable(y, balance));
    const n = y?.outposts.length ?? 0;
    return {
      is: "chosen",
      sites: asked.value.map((s): OutpostChoice => ({
        site: s.site,
        free: !taken.has(s.site),
        yours: taken.get(s.site) === playing.playerId,
        drive: drives?.value.get(s.site) ?? null,
      })),
      price: y !== null && n < OUTPOST_TIERS.length ? outpostPrice(n) : null,
      refused: refusal === null ? null : { code: refusal.code, message: refusal.why },
    };
  });

/**
 * Your places: the home, then each outpost in the yard's order (as the page lists them), each with its
 * town (its claim's) and the drive to it from the home's gate, its lanes' and roads' tiles as a cart
 * route between them goes (the town's drives, kept on the sites' thread: `Sites.drives`); coming while one
 * is worked out. None for a player with no home.
 */
const placesOf = (cx: Keeping, playing: Playing) =>
  Effect.gen(function* (): Effect.fn.Return<Places> {
    const read = yield* yardOf(cx.deps, playing.playerId);
    if ("is" in read) return read;
    const home = yield* cx.deps.claims.homeOf(playing.playerId);
    if (read.yard === null || Option.isNone(home)) return { is: "places", places: [] };
    const from = home.value.site;
    const places: Place[] = [{ site: from, kind: "home", town: home.value.town, drive: { lanes: 0, roads: 0 } }];
    for (const { site } of read.yard.outposts) {
      const claim = site === null ? Option.none() : yield* cx.deps.claims.ofSite(site);
      if (site === null || Option.isNone(claim)) continue;
      const drives = yield* cx.sites.drives(from, claim.value.town);
      if (drives.is === "coming") return drives;
      places.push({ site, kind: "outpost", town: claim.value.town, drive: drives.value.get(site) ?? null });
    }
    return { is: "places", places };
  });

export function outpostsOn(sites: Sites, deps: Deps, markSoon: Effect.Effect<void>) {
  const cx: Keeping = { sites, deps, markSoon };
  return {
    take: (playing: Playing, site: number, asked: number) =>
      retried(
        takeOnce(cx, playing, site, asked),
        no("site_taken", "Your yard changed as the outpost was taken. Try again"),
      ).pipe(Effect.tap((taking) => (taking.is === "taken" ? markSoon : Effect.void))),
    giveUp: (playing: Playing, site: number) =>
      retried(
        giveUpOnce(cx, playing, site),
        no("not_bare", "Your yard changed as the outpost was given up. Try again"),
      ).pipe(Effect.tap((given) => (given.is === "given" ? markSoon : Effect.void))),
    choices: (playing: Playing, town: number) => choicesOf(cx, playing, town),
    places: (playing: Playing) => placesOf(cx, playing),
  };
}
