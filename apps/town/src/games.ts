import { coinsText, type Postcards } from "@sequoia-leaf/core";
import { WORKS_STATS } from "@sequoia-leaf/factory/stats.ts";
import { RAID_STATS } from "@sequoia-leaf/raid/stats.ts";

import type { AwayLine } from "./guild.ts";

export type GameId = "works" | "table";

export interface Game {
  id: GameId;
  name: string;
  url: string;
  about: string;
  waiting: (doors: Postcards) => string;
  go: string;
  threshold?: number;
  shut: readonly [string, string];
}

export type Toward = { readonly of: string };

export const doorFor = (game: Game, toward?: Toward): Game =>
  toward === undefined
    ? game.id === "works"
      ? { ...game, url: `${game.url}?at=city` }
      : game
    : { ...game, url: `${game.url}?of=${encodeURIComponent(toward.of)}` };

// In milliseconds.
export const READY_WAIT = 4500;

export const GAMES: Readonly<Record<GameId, Game>> = {
  works: {
    id: "works",
    name: WORKS_STATS.name,
    url: "../works/index.html",
    about: "Step into Guild City or head straight to your factory yard.",
    waiting: (doors) => doors.works?.waiting ?? "The yard is quiet.",
    go: "Go in",
    threshold: 26,
    shut: ["Door's stuck", `${WORKS_STATS.name} is not open yet.`],
  },
  table: {
    id: "table",
    name: RAID_STATS.name,
    url: "../battler/index.html",
    about: "Sequoia's auto-battler. Draft a squad and fight.",
    waiting: (doors) => doors.raid?.waiting ?? "The board is set out. One crab is uncounted.",
    go: "Sit down",
    shut: ["No game yet", `${RAID_STATS.name} is not open yet.`],
  },
};

export const isGame = (id: string): id is GameId => id === "works" || id === "table";

export function worksWaiting(doors: Postcards): AwayLine | null {
  const till = doors.works?.till ?? 0;
  if (till < 1) return null;
  return {
    art: "coin",
    text: `Your Works has ${coinsText(till)} waiting for you. Go in to collect ${till === 1 ? "it" : "them"}.`,
  };
}
