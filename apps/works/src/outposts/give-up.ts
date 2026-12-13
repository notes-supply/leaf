/**
 * Giving up the outpost you build on (its house's card, `kinds/house.ts`, behind its plain warning and a second press):
 * the rules' own refusal first (`giveUpRefusal`: anything but its house standing on it, or more routes between your
 * yards than the outposts left allow), else Leaf's release
 * (`calls.ts`), its refusal in its words. Given up, your yard is read again; with the yard you built on gone, the page
 * opens onto your home (`yard.ts`), and the choice kept for it is let go.
 */
import { giveUpRefusal } from "@sequoia-leaf/factory";

import { S } from "../state.ts";
import { feed } from "../ui/notes.ts";
import { again, member } from "../yard.ts";
import { keepBuildsOn } from "./builds-on.ts";
import { outpostCalls, UNASKED } from "./calls.ts";

/** Gives up the outpost you build on, saying why not where it may not be given up. */
export async function giveUpHere(say: (words: string) => void): Promise<void> {
  const site = S.world.site;
  if (site === null) return;
  const no = giveUpRefusal(S.home, site);
  if (no !== null) return say(`${no}.`);
  const answer = await outpostCalls.now.release(site);
  if (answer.is === "released") {
    keepBuildsOn(member(), null);
    feed("Your outpost is given up. Its gate is free again.", "gold");
    await again();
    return;
  }
  say(answer.is === "refused" ? answer.why : answer.is === "closed" ? "Outposts are not open yet." : UNASKED);
}
