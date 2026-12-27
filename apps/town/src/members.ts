import { wearPeople } from "@sequoia-leaf/figures/member.ts";
import { PEOPLE, type People } from "@sequoia-leaf/figures/people.ts";
import { thingOf, thingWon } from "@sequoia-leaf/town/things.ts";

import type { CampArt } from "./campart.ts";

export const nameMembers = (art: Pick<CampArt, "stand">, store: People = PEOPLE): void =>
  wearPeople(store, (prize, name, body) => {
    const thing = thingOf(thingWon(`pull:${prize}`));
    if (!thing) return;
    thing.name = name;
    art.stand(thing.id, body);
  });
