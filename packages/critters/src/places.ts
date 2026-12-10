/**
 * Where a party walks: a habitat by a town of the world's first region (`packages/world`, town ids and
 * names as `data/world.json` has them; `places.test.ts` checks them), and the level its critters are met at.
 * Who lives there is every species whose `lives` names its habitat.
 */
import type { Habitat } from "./shapes.ts";

export interface Place {
  readonly id: string;
  readonly name: string;
  readonly habitat: Habitat;
  /** The world's town it lies by. */
  readonly town: number;
  readonly level: number;
}

export const PLACES: readonly Place[] = [
  { id: "guild-lanes", name: "the lanes of Guild Town", habitat: "town", town: 0, level: 1 },
  { id: "cornton-fields", name: "the fields by Cornton", habitat: "fields", town: 5, level: 4 },
  { id: "birchley-copse", name: "the copse by Birchley", habitat: "woods", town: 4, level: 8 },
  { id: "stonebridge-pond", name: "the pond by Stonebridge", habitat: "pond", town: 2, level: 12 },
  { id: "saltby-shore", name: "the shore by Saltby", habitat: "shore", town: 1, level: 16 },
  { id: "wheatley-marsh", name: "the marsh by Wheatley", habitat: "marsh", town: 6, level: 20 },
  { id: "windhill-hills", name: "the hills by Windhill", habitat: "hills", town: 3, level: 25 },
  { id: "birchley-deepwood", name: "the deep wood by Birchley", habitat: "woods", town: 4, level: 30 },
];

export const placeOf = (id: string): Place | undefined => PLACES.find((p) => p.id === id);
