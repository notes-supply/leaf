import { bannersIn, PEOPLE } from "@sequoia-leaf/figures/people.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { openPlay, type Play, type Trouble } from "@sequoia-leaf/kit/play.ts";
import type { PullsCommand, PullsNote, PullsView } from "@sequoia-leaf/pulls";
import { readNotes, readView } from "@sequoia-leaf/pulls/wire.ts";
import { catalogOf } from "@sequoia-leaf/raid/content/catalog.ts";

import { troubleCard } from "./leaf.ts";

export type PullsPlay = Play<PullsView, PullsCommand, PullsNote>;

// The page has one play of the pulls: the Grove and the collection show the same state, and a pull is on the shelf with no question asked of Leaf.
const page: {
  play: PullsPlay | null;
  opening: Promise<PullsPlay | { trouble: Trouble }> | null;
  at: (() => boolean)[];
} = { play: null, opening: null, at: [] };

export const atPulls = (here: () => boolean): void => void page.at.push(here);

async function open(): Promise<PullsPlay | { trouble: Trouble }> {
  const me = member();
  if (!me) return { trouble: "closed" };
  const opened = await openPlay<PullsView, PullsCommand, PullsNote>(
    "pulls",
    { view: readView, notes: readNotes },
    { player: me.id, away: () => !page.at.some((here) => here()) },
  );
  if ("trouble" in opened) return opened;
  opened.onTrouble(troubleCard);
  opened.onState((v) => PEOPLE.see(bannersIn(catalogOf(v))));
  PEOPLE.see(bannersIn(catalogOf(opened.state)));
  page.play = opened;
  return opened;
}

export function pullsPlay(): Promise<PullsPlay | { trouble: Trouble }> {
  if (page.play) return Promise.resolve(page.play);
  page.opening ??= open().finally(() => (page.opening = null));
  return page.opening;
}
