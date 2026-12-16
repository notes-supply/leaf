/**
 * A player's state of several yards (`docs/COUNTRY.md` 10): the home yard, and a list of outpost
 * yards (`Yard.outposts`), each a whole yard on its own land record, named by its site's number.
 *
 * What is the player's and not a place's (`SHARED`: the clock, Coins and the till, goals and research
 * and what they open, the board, the depot's stock, the pieces to hand, blueprints, launches, news
 * and Undo's history) is the home's alone. An outpost is a yard like any other to every rule that
 * reads one, but those fields of it are its home's: read and written on the home, through accessors
 * every outpost shares (`OUTPOST`), never kept on the outpost. So an outpost cannot hold Coins or a
 * goal of its own, and a rule that spends Coins or finishes a goal in an outpost does it to the
 * player's. Everything else (its land, what stands on it, its power, plots and clearing) is
 * the outpost's own, as plain fields: each yard is its own grid.
 *
 * The yards tick together on the home's clock, the home first and then each outpost in the order it
 * was taken, every tick (`tick.ts`), so a state is the same whoever runs it. A command names its yard
 * by `site` (none: the home); Undo's entries name theirs.
 *
 * An outpost has a house where a home has its depot (`kinds/house.ts`), stood with it. Taking one
 * (`takeOutpost`) costs Coins (`outpostPrice`), the first three once the commission of their tier
 * (`OUTPOST_TIERS`) is done, every one after for Coins alone; it may be given up (`giveUpOutpost`)
 * while nothing stands on it but its house, for no Coins back. Leaf takes and gives up outposts in the
 * yard's one transaction with the claim and the land record (`apps/api/src/country/outposts.ts`).
 */
import { type CoinChange, whole } from "@sequoia-leaf/core";

import { deckAt } from "./content/projects.ts";
import { priced } from "./did.ts";
import type { Land } from "./land.ts";
import { emptyPlace, SHARED, type YardPlace } from "./newyard.ts";
import { REASON } from "./reasons.ts";
import { HOUSE, MILLI, NONE } from "./tables.ts";
import { openFor, place, type Yard } from "./yard.ts";

/** The first three outposts open with their commissions. Every later one asks for Coins alone. */
export const OUTPOST_TIERS: readonly number[] = [4, 5, 6];
const PRICES = [15_000, 50_000, 150_000] as const;
export const OUTPOST_FIRST = PRICES[0];
export const OUTPOST_ONWARD = 1.5;
/** The tenth outpost and every one after cost the same. */
export const OUTPOST_FLAT = 10;

/** Only gates on the ground raise the price of another gate. */
export const groundOutposts = (home: Yard): number =>
  !home.projects ? home.outposts.length : home.outposts.reduce((n, o) => (deckAt(o.site) ? n : n + 1), 0);

/** Price with `held` outposts already. Each rise starts from the whole Coins quoted for the last one. */
export function outpostPrice(held: number): number {
  const last = PRICES.length - 1;
  let price: number = PRICES[held] ?? PRICES[2];
  for (let n = last; n < Math.min(held, OUTPOST_FLAT - 1); n++) price = Math.round(price * OUTPOST_ONWARD);
  return price;
}

/** What every outpost is made from: the player's fields, each read and written on its home. */
const OUTPOST: object = Object.create(
  Object.prototype,
  Object.fromEntries(
    SHARED.map((k): [string, PropertyDescriptor] => [
      k,
      {
        get(this: { readonly home: Yard }): unknown {
          return Reflect.get(this.home, k);
        },
        set(this: { readonly home: Yard }, v: unknown): void {
          Reflect.set(this.home, k, v);
        },
      },
    ]),
  ),
);

/**
 * Makes `own` an outpost of `home` and adds it after the home's others: its place as given (a new
 * one, or one copied), everything else the home's. Says the outpost.
 */
export function placeOf(home: Yard, own: Omit<YardPlace, "home" | "outposts">): Yard {
  return Object.assign(Object.create(OUTPOST), own, { home, outposts: [] });
}

export function outpostOf(home: Yard, own: Omit<YardPlace, "home" | "outposts">): Yard {
  const outpost = placeOf(home, own);
  home.outposts.push(outpost);
  // With an outpost come the docks a cart route joins (`openFor`).
  home.open = openFor(home, home.outposts.length);
  return outpost;
}

/**
 * Adds an outpost on `land`, its site `site`, to a home: a new place with nothing on it, owning what
 * a new yard owns of its land. Only a test's hand calls it yet: taking an outpost is `docs/COUNTRY.md`
 * 10's next part. Says the outpost; refuses a yard that is itself an outpost, or a site the home has.
 */
export function addOutpost(home: Yard, land: Land, site: number): Yard {
  if (home.home !== null) throw new Error("An outpost has no outposts");
  if (home.outposts.some((o) => o.site === site)) throw new Error(`The home has an outpost on site ${site}`);
  return standHouse(outpostOf(home, { ...emptyPlace(land), site }));
}

/** Stands an outpost's house where its land's depot is: on a new outpost, and on one read back. Says the outpost. */
export function standHouse(outpost: Yard): Yard {
  const [x, z] = outpost.land.depot;
  place(outpost, z * outpost.land.w + x, HOUSE, 0);
  return outpost;
}

/** Why a home may not take another outpost: its tier's commission not done, the price moved since it was shown, or Coins short; with what the page says. */
export interface OutpostRefusal {
  readonly code: "too_many" | "not_yet" | "price_moved" | "not_enough_coins";
  readonly why: string;
}

/**
 * Why a home may not take another outpost now, with `coins` to spend (the purse's and the till's whole
 * Coins), and where `asked`, at the price it was shown (a price shown is a price asked: one that has
 * moved since is refused, saying what it is now); null if it may.
 */
export function outpostRefusal(home: Yard, coins: number, asked?: number): OutpostRefusal | null {
  const n = groundOutposts(home);
  const tier = OUTPOST_TIERS[n];
  if (tier !== undefined && home.open.tier <= tier)
    return {
      code: "not_yet",
      why: `Finish the tier ${tier} commission to take your ${n === 0 ? "first" : "next"} outpost`,
    };
  const price = outpostPrice(n);
  if (asked !== undefined && asked !== price)
    return { code: "price_moved", why: `The price is now ${whole(price)} Coins` };
  return coins < price ? { code: "not_enough_coins", why: `Not enough Coins: ${whole(price - coins)} short` } : null;
}

/**
 * Takes an outpost on `land`, its site `site`, for a home with `coins` in the purse, at the price the
 * player was shown (`asked`): refused, saying why (`outpostRefusal`, the till's whole Coins counted
 * with the purse's), or done: the new outpost,
 * and the Coins it moved (what was in the till paid in, and its price), keyed by the home's count of
 * changes as every command's are. What Undo would undo is let go, as on any change of land.
 */
export function takeOutpost(
  home: Yard,
  land: Land,
  site: number,
  coins: number,
  asked: number,
):
  | { readonly ok: true; readonly outpost: Yard; readonly coins: CoinChange[] }
  | ({ readonly ok: false } & OutpostRefusal) {
  if (home.home !== null || deckAt(site) || yardAt(home, site) !== null)
    return { ok: false, code: "too_many", why: "You have that outpost already" };
  const no = outpostRefusal(home, coins + Math.floor(home.till / MILLI), asked);
  if (no !== null) return { ok: false, ...no };
  const paid = priced(home, outpostPrice(groundOutposts(home)), REASON.outpost);
  home.history = [];
  home.redo = [];
  return { ok: true, outpost: addOutpost(home, land, site), coins: paid };
}

/** Why an outpost may not be given up: none of that site, something standing on it but its house, or more routes between the player's yards than the outposts left allow; null if it may. */
export function giveUpRefusal(home: Yard, site: number): string | null {
  const o = yardAt(home, site);
  if (o === null || o === home || deckAt(site)) return "You have no outpost there";
  if (o.kind.some((k) => k !== NONE && k !== HOUSE)) return "Take up everything on the outpost first";
  // Its docks taken up, its own routes have ended: those left between the player's yards are counted against the outposts left.
  const over = betweenYards(home) - ROUTES_EACH * (home.outposts.length - 1);
  return over > 0
    ? `Take up ${over} route${over === 1 ? "" : "s"} between your yards first: you may have ${ROUTES_EACH} for each outpost you hold`
    : null;
}

/**
 * The routes a player may have between their yards for each outpost they hold: eight, 24 with three.
 * A bound on the server's work, measured: one more full route (60 carts) costs a home about 1 to 1.5
 * millionths of a second a tick at 12, 24 and 48 routes, and 12,726 bytes of rings held; three
 * outposts feeding 288,000 raw a minute home by loads take 12 of them.
 */
export const ROUTES_EACH = 8;

/** How many of the player's routes join two of their yards: a route to a town is not one. */
export const betweenYards = (home: Yard): number => home.routes.filter((r) => r.town === null).length;

/** Gives up an outpost, for no Coins back, letting go of what Undo would undo: refused, saying why (`giveUpRefusal`), or done. */
export function giveUpOutpost(home: Yard, site: number): string | null {
  const why = giveUpRefusal(home, site);
  if (why !== null) return why;
  home.outposts.splice(
    home.outposts.findIndex((o) => o.site === site),
    1,
  );
  home.open = openFor(home, home.outposts.length);
  home.history = [];
  home.redo = [];
  home.rev++;
  return null;
}

/** The player's yard a command names by its site: the home for none, else that outpost, or none. */
export function yardAt(home: Yard, site: number | null | undefined): Yard | null {
  if (site === null || site === undefined) return home;
  if (site < 0) {
    for (let j = -1; j < home.outposts.length; j++) {
      const y = j < 0 ? home : home.outposts[j];
      if (!y?.factories.size) continue;
      // Use the tick's list when ready. Looking up a floor during a build or
      // while reopening the Works must not rewire a half-built yard.
      const list = y.wire?.factories;
      if (list) {
        for (let i = 0; i < list.length; i++) {
          const floor = list[i]?.floor;
          if (floor?.site === site) return floor;
        }
      } else {
        for (let i = 0; i < y.kind.length; i++) {
          if (y.kind[i] === NONE) continue;
          const floor = y.factories.get(i)?.floor;
          if (floor?.site === site) return floor;
        }
      }
    }
    return null;
  }
  // A loop, not a search with a closure: the check asks it of every plan it mixes in.
  for (let k = 0; k < home.outposts.length; k++) if (home.outposts[k]?.site === site) return home.outposts[k] ?? null;
  return null;
}

/** Every yard of the player, the home first and then its outposts in the order they were taken. */
export const yardsOf = (y: Yard): readonly Yard[] => {
  const home = y.home ?? y;
  return [home, ...home.outposts];
};
