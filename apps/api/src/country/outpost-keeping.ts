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
 * stays, as every record does. After either the yard's watchers are told it changed, and the marks
 * follow.
 */
import { type PlayerId, visitRoom } from "@sequoia-leaf/core";
import { outpostTown } from "@sequoia-leaf/country";
import {
  FACTORY,
  giveUpOutpost,
  landFromRecord,
  MILLI,
  OUTPOST_TIERS,
  outpostPrice,
  outpostRefusal,
  takeOutpost,
  type Yard,
} from "@sequoia-leaf/factory";
import { Clock, Data, Effect, Option, Result, Schedule } from "effect";

import { coinKey } from "../play/coins.ts";
import { GAMES } from "../play/games.ts";
import { landId } from "../play/lands.ts";
import type { Playing } from "../play/service.ts";
import { Lost, NOTHING_DONE, writer, type Writing } from "../play/write.ts";
import type { Claim } from "./claims.ts";
import {
  claimOf,
  type Coming,
  type Deps,
  heldOf,
  type Read,
  type Shut,
  type Unreadable,
  writingOf,
  yardNow,
  yardOf,
} from "./home-keeping.ts";
import type { SiteBox } from "./site-work.ts";
import type { Sites } from "./sites.ts";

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
    | "not_enough_coins"
    | "not_yours"
    | "not_bare";
  readonly message: string;
};
export type OutpostTaking =
  Shut | Coming | Unreadable | OutpostRefusal | { readonly is: "taken"; readonly claim: Claim; readonly rev: number };
export type GivingUp = Shut | Unreadable | OutpostRefusal | { readonly is: "given"; readonly rev: number };
/** A town's home sites as outposts: each, whether it is free and the player's; what the next outpost costs, or why one may not be taken. */
export type OutpostChoices =
  | Shut
  | Coming
  | Unreadable
  | { readonly is: "not_open" }
  | {
      readonly is: "chosen";
      readonly sites: readonly { readonly site: number; readonly free: boolean; readonly yours: boolean }[];
      readonly price: number | null;
      readonly refused: Pick<OutpostRefusal, "code" | "message"> | null;
    };

const no = (code: OutpostRefusal["code"], message: string): OutpostRefusal => ({ is: "refused", code, message });

/** How many times a take or a give-up is tried while the yard is written under it (`Lost`). */
const TRIES = 3;

/** A claim its table would not keep, which undoes the transaction: its site somebody's. */
class ClaimRefused extends Data.TaggedError("ClaimRefused") {}
/** The balance the price was weighed against moved meanwhile, which undoes the transaction. */
export class Moved extends Data.TaggedError("Moved") {}

/** The player's balance, as the price is weighed against it. */
export const purseOf = (deps: Deps, player: PlayerId) =>
  Effect.map(deps.coins.balance(player), (balance) => ({ balance }));
/** The Coins a yard may spend on an outpost: the purse's and the till's whole Coins. */
export const spendable = (y: Yard, balance: number): number => balance + Math.floor(y.till / MILLI);

/** Writes a state kept by a take or a give-up, after `first` (the claim's change) in its one transaction. */
export const keptWith = <E>(deps: Deps, keeping: Writing, first: Effect.Effect<void, E>) =>
  deps.sql.withTransaction(Effect.andThen(first, writer(deps)(keeping))).pipe(Effect.catchTag("SqlError", Effect.die));

/** What taking and giving up outposts work through: the country's sites, Leaf's services, and the marks' refresh. */
export interface Keeping {
  readonly sites: Sites;
  readonly deps: Deps;
  readonly markSoon: Effect.Effect<void>;
}

/** Told after a change: the yard's watchers, and the marks soon. */
export const told = (cx: Keeping, player: PlayerId, rev: number) =>
  Effect.andThen(
    Effect.sync(() => {
      const room = visitRoom(GAMES.works.id, player);
      if (cx.deps.watchers.heard(room)) cx.deps.watchers.tell(room, JSON.stringify({ t: "changed", rev }));
    }),
    cx.markSoon,
  );

/** The outpost on a site kept: the rules' take on the yard as read, then its one transaction. `Lost` where the yard was written meanwhile. */
const keepOutpost = (cx: Keeping, playing: Playing, read: Read & { readonly yard: Yard }, box: SiteBox, text: string) =>
  Effect.gen(function* (): Effect.fn.Return<OutpostTaking, Lost> {
    const player = playing.playerId;
    const now = yield* Clock.currentTimeMillis;
    const id = landId(text);
    const land = landFromRecord(text, id);
    if (land === null) return yield* Effect.die(new Error(`The land of site ${box.site} does not read back`));
    const purse = yield* purseOf(cx.deps, player);
    const took = takeOutpost(read.yard, land, box.site, purse.balance);
    if (!took.ok) return no(took.code, took.why);
    const kept = FACTORY.encode(read.yard);
    const held = yield* heldOf(cx.deps, kept, read.stored?.postcard ?? null, id, text);
    if (held === null)
      return yield* Effect.die(new Error(`The yard with an outpost on ${box.site} does not read back`));
    const born = read.stored?.born ?? 0;
    const game = GAMES.works.id;
    const entries = took.coins
      .filter((c) => c.amount !== 0)
      .map((c) => ({
        amount: c.amount,
        reason: c.reason,
        game,
        key: coinKey(game, player, born, c.key),
        free: c.free === true,
      }));
    const keeping = { ...writingOf(playing, read.stored, kept, held, now), done: { ...NOTHING_DONE, entries } };
    const claim = claimOf(box, player, id, now, null, "outpost");
    const first = Effect.gen(function* () {
      yield* cx.deps.lands.keep(text, now);
      if ((yield* cx.deps.claims.keep(claim)) !== "kept") return yield* new ClaimRefused();
      // The price weighed against the balance as this transaction reads it.
      if ((yield* cx.deps.coins.balance(player)) !== purse.balance) return yield* new Moved();
    });
    // A claim refused is taken again from the start, as a yard written meanwhile is: the site read
    // again, it is the player's own outpost (a take of theirs at once with this one) or somebody's.
    const done = yield* Effect.result(keptWith(cx.deps, keeping, first));
    if (Result.isFailure(done)) return yield* new Lost();
    yield* told(cx, player, done.success.rev);
    return { is: "taken", claim, rev: done.success.rev };
  });

/** A take tried once: refused, coming, the player's own outpost already (taken, nothing moved), or kept. */
const takeOnce = (cx: Keeping, playing: Playing, site: number) =>
  Effect.gen(function* (): Effect.fn.Return<OutpostTaking, Lost> {
    const player = playing.playerId;
    const read = yield* yardNow(cx.deps, playing);
    if ("is" in read) return read;
    const home = yield* cx.deps.claims.homeOf(player);
    if (read.yard === null || Option.isNone(home)) return no("no_home", "Take a home before an outpost");
    const held = yield* cx.deps.claims.ofSite(site);
    if (Option.isSome(held)) {
      const mine = held.value.playerId === player && held.value.kind === "outpost";
      if (mine) return { is: "taken", claim: held.value, rev: read.stored?.rev ?? 0 };
      return no("site_taken", "Somebody has taken that site");
    }
    const { balance } = yield* purseOf(cx.deps, player);
    const before = outpostRefusal(read.yard, spendable(read.yard, balance));
    if (before !== null) return no(before.code, before.why);
    const made = yield* cx.sites.outpostLand(site);
    if ("coming" in made) return { is: "coming", seconds: made.coming };
    if ("box" in made) return yield* keepOutpost(cx, playing, { ...read, yard: read.yard }, made.box, made.text);
    return "refused" in made && made.refused === "town_not_open"
      ? no("town_not_open", "That town takes no outposts")
      : no("no_such_site", "There is no such site");
  });

/** A give-up tried once: refused, or the outpost let go with its claim. */
const giveUpOnce = (cx: Keeping, playing: Playing, site: number) =>
  Effect.gen(function* (): Effect.fn.Return<GivingUp, Lost> {
    const player = playing.playerId;
    const read = yield* yardNow(cx.deps, playing);
    if ("is" in read) return read;
    const held = yield* cx.deps.claims.ofSite(site);
    const mine = Option.isSome(held) && held.value.playerId === player && held.value.kind === "outpost";
    if (!mine || read.yard === null) return no("not_yours", "You have no outpost there");
    const why = giveUpOutpost(read.yard, site);
    if (why !== null) return no("not_bare", why);
    const kept = FACTORY.encode(read.yard);
    const state = yield* heldOf(cx.deps, kept, read.stored?.postcard ?? null, null, null);
    if (state === null)
      return yield* Effect.die(new Error(`The yard without its outpost on ${site} does not read back`));
    const keeping = writingOf(playing, read.stored, kept, state, yield* Clock.currentTimeMillis);
    const done = yield* Effect.result(keptWith(cx.deps, keeping, Effect.asVoid(cx.deps.claims.release(site, player))));
    if (Result.isFailure(done)) return yield* new Lost();
    yield* told(cx, player, done.success.rev);
    return { is: "given", rev: done.success.rev };
  });

/** Tried again while the yard is written under it, then answered `changed`. */
export const retried = <A>(once: Effect.Effect<A, Lost>, changed: A) =>
  once.pipe(
    Effect.retry({ while: (e) => e instanceof Lost, schedule: Schedule.recurs(TRIES - 1) }),
    Effect.catchTag("Lost", () => Effect.succeed(changed)),
  );

/** A town's home sites as outposts, with what the next outpost costs, or why one may not be taken. */
const choicesOf = (cx: Keeping, playing: Playing, town: number) =>
  Effect.gen(function* (): Effect.fn.Return<OutpostChoices> {
    if (!outpostTown(town)) return { is: "not_open" };
    const read = yield* yardOf(cx.deps, playing.playerId);
    if ("is" in read) return read;
    const asked = yield* cx.sites.outposts(town);
    if (asked.is === "coming") return asked;
    const taken = new Map((yield* cx.deps.claims.ofTown(town)).map((c) => [c.site, c.playerId]));
    const { balance } = yield* purseOf(cx.deps, playing.playerId);
    // Refused as a take is: no home claimed (a yard of its own or not), then the rules' reasons.
    const home = yield* cx.deps.claims.homeOf(playing.playerId);
    const y = read.yard;
    const refusal =
      y === null || Option.isNone(home)
        ? { code: "no_home" as const, why: "Take a home before an outpost" }
        : outpostRefusal(y, spendable(y, balance));
    const n = y?.outposts.length ?? 0;
    return {
      is: "chosen",
      sites: asked.value.map((s) => ({
        site: s.site,
        free: !taken.has(s.site),
        yours: taken.get(s.site) === playing.playerId,
      })),
      price: y !== null && n < OUTPOST_TIERS.length ? outpostPrice(n) : null,
      refused: refusal === null ? null : { code: refusal.code, message: refusal.why },
    };
  });

export function outpostsOn(sites: Sites, deps: Deps, markSoon: Effect.Effect<void>) {
  const cx: Keeping = { sites, deps, markSoon };
  return {
    take: (playing: Playing, site: number) =>
      retried(takeOnce(cx, playing, site), no("site_taken", "Your yard changed as the outpost was taken. Try again")),
    giveUp: (playing: Playing, site: number) =>
      retried(
        giveUpOnce(cx, playing, site),
        no("not_bare", "Your yard changed as the outpost was given up. Try again"),
      ),
    choices: (playing: Playing, town: number) => choicesOf(cx, playing, town),
  };
}
