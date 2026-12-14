import type { Spec } from "./commands.ts";
import { deckAt, PROJECTS, STAGES } from "./content/projects.ts";
import { deckLand } from "./deck.ts";
import { done, priced } from "./did.ts";
import { addOutpost, yardAt } from "./outposts.ts";
import { hasProjectKey, projectWait } from "./projects.ts";
import { REASON } from "./reasons.ts";
import { reopen } from "./yard.ts";

export interface ProjectCarries {
  openDeck: { readonly deck: number };
  fundStage: { readonly stage: string; readonly price: number };
}

export const FUND_STAGE: Spec<"fundStage"> = {
  refused: "cannot_fund_stage",
  read: (v, f) =>
    typeof v.stage === "string" && f.price !== null && STAGES.some((s) => s.key === v.stage)
      ? { do: "fundStage", stage: v.stage, price: f.price }
      : null,
  write: ({ stage, price }) => ({ stage, price }),
  act: (y, a, coins, no) => {
    const s = STAGES.find((stage) => stage.key === a.stage);
    const p = s && PROJECTS.find((project) => project.stages.includes(s));
    if (!p || !s || !y.projects) return no("There is no such project");
    const why = projectWait(y, p, s);
    if (why !== null) return no(why);
    if (a.price !== s.coins) return no("Check the stage price again");
    if (coins < s.coins) return no("Not enough Coins");
    y.projects.stages[s.key] = Object.fromEntries(s.flights.map((f) => [f.rocket, 0]));
    reopen(y);
    return done(priced(y, s.coins, REASON.project));
  },
};

/** Stand the outpost on a member's first visit. A launch never allocates a yard in the tick. */
export const OPEN_DECK: Spec<"openDeck"> = {
  refused: "cannot_open_deck",
  read: (v) => (typeof v.deck === "number" && deckAt(v.deck) ? { do: "openDeck", deck: v.deck } : null),
  write: ({ deck }) => ({ deck }),
  act: (y, a, _coins, no) => {
    const home = y.home ?? y;
    const deck = deckAt(a.deck);
    if (!deck || !hasProjectKey(home, deck.key)) return no("Finish the project first");
    if (yardAt(home, deck.site)) return no("You have built this deck already");
    addOutpost(home, deckLand(deck), deck.site);
    return done();
  },
};
