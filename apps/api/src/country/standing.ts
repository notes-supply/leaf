/**
 * Which yard of which player stands on a site (`docs/COUNTRY.md` 8 and 11): the one answer every read
 * of a site's yard takes (its still, its watch's room, where a yard stands). A site's claim says whose
 * it is and as what: a home's site holds the player's home; an outpost's, the outpost on that site
 * in the same player's state. A claim whose yard is not in its owner's state (a state written by a
 * tool, say) stands for none.
 */
import { type PlayerId, yardRoom } from "@sequoia-leaf/core";
import { FACTORY, type Land, landFromRecord, landsNamed, type Yard, yardAt } from "@sequoia-leaf/factory";
import { Effect } from "effect";

import { GAMES } from "../play/games.ts";
import type { LandRecords } from "../play/lands.ts";
import type { Claim } from "./claims.ts";

/** The yard on a site: whose, the site, as what it is claimed, which of their yards (null: the home; else the outpost on the site), and its land record. */
export interface Standing {
  readonly player: PlayerId;
  readonly site: number;
  readonly kind: Claim["kind"];
  readonly yard: number | null;
  readonly land: string;
}

/** Which yard stands on a site, by its claim. */
export const standingOf = (claim: Claim): Standing => ({
  player: claim.playerId,
  site: claim.site,
  kind: claim.kind,
  yard: claim.kind === "home" ? null : claim.site,
  land: claim.landId,
});

/** The yard that stands there in its player's state (`home`, with its outposts): the home, or the outpost on the site; null where the state holds none there. */
export const yardOn = (home: Yard, standing: Standing): Yard | null => yardAt(home, standing.yard);

/** The room of the yard that stands there (`yardRoom`): who watch it hear the commands done to it and to none of the player's other yards. */
export const roomOf = (standing: Standing): string => yardRoom(GAMES.works.id, standing.player, standing.yard);

/** A state's text read on the land records it names (`LandRecords`): the home with its outposts, or null for one that does not read. */
export const decodeOn = (lands: LandRecords["Service"], text: string) =>
  Effect.gen(function* () {
    const named = yield* lands.named(landsNamed(text));
    const read = new Map<string, Land>();
    for (const [id, body] of "records" in named ? named.records : []) {
      const land = landFromRecord(body, id);
      if (land) read.set(id, land);
    }
    return FACTORY.decode(text, read);
  });
