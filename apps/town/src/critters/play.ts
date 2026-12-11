import type { Command } from "@sequoia-leaf/critters";
import { member } from "@sequoia-leaf/kit/live.ts";
import { openPlay, type Play, type Trouble } from "@sequoia-leaf/kit/play.ts";

import { troubleCard } from "../leaf.ts";
import { type PageNote, type PageView, readNotes, readView } from "./wire.ts";

export type CrittersPlay = Play<PageView, Command, PageNote>;

// The page has one play of Critters, kept between visits to its screen; it asks Leaf nothing while the screen is shut.
const page: {
  play: CrittersPlay | null;
  opening: Promise<CrittersPlay | { trouble: Trouble }> | null;
  watched: () => boolean;
} = { play: null, opening: null, watched: () => false };

async function open(): Promise<CrittersPlay | { trouble: Trouble }> {
  const me = member();
  if (!me) return { trouble: "closed" };
  const opened = await openPlay<PageView, Command, PageNote>(
    "critters",
    { view: readView, notes: readNotes },
    { player: me.id, away: () => !page.watched() },
  );
  if ("trouble" in opened) return opened;
  opened.onTrouble(troubleCard);
  page.play = opened;
  return opened;
}

export function crittersPlay(watched: () => boolean): Promise<CrittersPlay | { trouble: Trouble }> {
  page.watched = watched;
  if (page.play) return Promise.resolve(page.play);
  page.opening ??= open().finally(() => (page.opening = null));
  return page.opening;
}

/** The page's play of Critters if it has opened one: what the town shows of it asks Leaf nothing. */
export const crittersKept = (): CrittersPlay | null => page.play;
