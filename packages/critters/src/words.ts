/**
 * Every refusal of Critters in plain words, in one place that imports nothing: a command's (`game.ts`, a match's
 * and a spar's among them) and a trade's (`trade.ts`). A page or a bot words a refusal from here without loading
 * the rules or the fight engine.
 */

/** Why a command was not done: one closed set, in plain words. */
export const REFUSALS = {
  not_started: "Pick your first critter first.",
  started: "You have your first critter already.",
  not_a_starter: "That is not one of the first critters.",
  no_such_critter: "There is no such critter in your hollow.",
  walking: "Your party is out on a walk.",
  not_walking: "Your party is not out.",
  no_party: "Pick a party first.",
  no_such_place: "There is no such place.",
  not_enough_sap: "You do not have that much sap.",
  no_such_sighting: "That critter is not waiting any more.",
  no_jar: "You have no jar of that kind.",
  no_honey: "You have no honey.",
  hollow_full: "Your hollow is full.",
  name_too_long: "That name is too long.",
  last_critter: "Somebody has to stay in the hollow.",
  bag_full: "Your bag cannot hold that many.",
  // A match's and a spar's.
  small_party: "A match takes a party of 3 critters or more.",
  nobody_to_meet: "Nobody else of your party's strength has a party to meet right now.",
  no_such_player: "There is no such player.",
  no_party_kept: "They have no party of 3 to meet.",
  yourself: "You cannot fight your own party.",
} as const;
export type Why = keyof typeof REFUSALS;

/** Why an offer cannot be made, or is void when accepted: one closed set, in plain words to whoever's it is and to the other. */
export const TRADE_REFUSALS = {
  empty: { you: "An offer gives or takes something.", they: "An offer gives or takes something." },
  twice: { you: "An offer names each thing once.", they: "An offer names each thing once." },
  not_started: { you: "Pick your first critter first.", they: "They have not picked their first critter." },
  no_such_critter: { you: "That critter is not in your hollow.", they: "That critter is not in their hollow." },
  walking: { you: "That critter is out on a walk.", they: "That critter of theirs is out on a walk." },
  last_critter: { you: "You would have no critter left.", they: "They would have no critter left." },
  not_enough: { you: "Your bag does not hold that many.", they: "Their bag does not hold that many." },
  hollow_full: { you: "Your hollow cannot hold them.", they: "Their hollow cannot hold them." },
  bag_full: { you: "Your bag cannot hold that many.", they: "Their bag cannot hold that many." },
} as const;
export type TradeWhy = keyof typeof TRADE_REFUSALS;
