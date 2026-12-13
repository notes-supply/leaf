import type { Spec } from "./commands.ts";
import { SKY_LOTS, type SkyChoice } from "./content/islands.ts";
import { done, priced } from "./did.ts";
import { whole } from "./fields.ts";
import { ANY_ROCKET, islandCount, nextFlight, spareLaunches } from "./islands.ts";
import { REASON } from "./reasons.ts";

export interface SkyCarries {
  flyIsland: {
    readonly from: number;
    readonly cargo: SkyChoice["id"];
    readonly price: number;
    readonly launches: number;
  };
  showIsland: { readonly island: number };
}

/** Matches the limit on the launch log. */
const MOST = 1e9;
const choices = SKY_LOTS.flatMap((lot): readonly SkyChoice[] => lot.choices);

export const SKY_COMMANDS: { [D in keyof SkyCarries]: Spec<D> } = {
  flyIsland: {
    refused: "cannot_fly",
    read: (v, f) => {
      const choice = choices.find((c) => c.id === v.cargo);
      return choice && whole(v.from, MOST) && whole(v.launches, MOST) && f.price !== null
        ? { do: "flyIsland", from: v.from, cargo: choice.id, price: f.price, launches: v.launches }
        : null;
    },
    write: ({ from, cargo, launches, price }) => ({ from, cargo, launches, price }),
    act: (y, a, coins, no) => {
      const { flights } = y.sky;
      const { lot, price, launches } = nextFlight(flights.length);
      const choice = lot.choices.find((c) => c.id === a.cargo);
      if (flights.length !== a.from || !choice) return no("Choose the next flight again");
      if (price !== a.price || launches !== a.launches) return no("Check the new flight price");
      if (spareLaunches(y.launches) < launches) return no("Not enough unspent rocket launches");
      if (coins < price) return no("Not enough Coins");
      y.launches.spent[ANY_ROCKET] = (y.launches.spent[ANY_ROCKET] ?? 0) + launches;
      y.sky = { ...y.sky, flights: flights + choice.mark };
      return done(priced(y, price, REASON.sky));
    },
  },
  showIsland: {
    refused: "cannot_show_island",
    read: (v) => (whole(v.island, MOST) ? { do: "showIsland", island: v.island } : null),
    write: ({ island }) => ({ island }),
    act: (y, a, _coins, no) => {
      if (a.island > islandCount(y.sky) || y.sky.show === a.island) return no("Choose another island");
      y.sky = { ...y.sky, show: a.island };
      return done();
    },
  },
};
