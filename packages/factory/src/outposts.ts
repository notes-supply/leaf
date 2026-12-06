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
 * player's. Everything else (its land, what stands on it, its power, plots, clearing and smog) is
 * the outpost's own, as plain fields: each yard is its own grid, and its smog its own.
 *
 * The yards tick together on the home's clock, the home first and then each outpost in the order it
 * was taken, every tick (`tick.ts`), so a state is the same whoever runs it. A command names its yard
 * by `site` (none: the home); Undo's entries name theirs.
 */
import type { Land } from "./land.ts";
import { emptyPlace, SHARED, type YardPlace } from "./newyard.ts";
import type { Yard } from "./yard.ts";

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
export function outpostOf(home: Yard, own: Omit<YardPlace, "home" | "outposts">): Yard {
  // The player's fields are the prototype's (`OUTPOST`): `own` brings only its place.
  const outpost: Yard = Object.assign(Object.create(OUTPOST), own, { home, outposts: [] });
  home.outposts.push(outpost);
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
  return outpostOf(home, { ...emptyPlace(land), site });
}

/** The player's yard a command names by its site: the home for none, else that outpost, or none. */
export function yardAt(home: Yard, site: number | null | undefined): Yard | null {
  if (site === null || site === undefined) return home;
  // A loop, not a search with a closure: the check asks it of every plan it mixes in.
  for (let k = 0; k < home.outposts.length; k++) if (home.outposts[k]?.site === site) return home.outposts[k] ?? null;
  return null;
}

/** Every yard of the player, the home first and then its outposts in the order they were taken. */
export const yardsOf = (y: Yard): readonly Yard[] => {
  const home = y.home ?? y;
  return [home, ...home.outposts];
};
