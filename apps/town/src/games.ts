import { coinsText, type Postcards } from "@sequoia-leaf/core";
import { WORKS_STATS } from "@sequoia-leaf/factory/stats.ts";
import { RAID_STATS } from "@sequoia-leaf/raid/stats.ts";

import type { AwayLine } from "./guild.ts";

export type GameId = "works" | "table" | "country";

export interface Game {
  id: GameId;
  name: string;
  url: string;
  about: string;
  waiting: (doors: Postcards) => string;
  go: string;
  shut: readonly [string, string];
  also?: (doors: Postcards) => { readonly go: string; readonly toward: Toward } | null;
}

export type Toward = { readonly of: string } | { readonly home: "choose" };

const CHOOSING = "../works/index.html?home=choose";

export const doorFor = (game: Game, toward?: Toward): Game =>
  toward === undefined
    ? game
    : { ...game, url: "of" in toward ? `${game.url}?of=${encodeURIComponent(toward.of)}` : CHOOSING };

// In milliseconds.
export const READY_WAIT = 4500;

export const GAMES: Readonly<Record<GameId, Game>> = {
  works: {
    id: "works",
    name: WORKS_STATS.name,
    url: "../works/index.html",
    about: "Your own factory yard behind the workshop. Build belts, fill orders and earn Coins.",
    waiting: (doors) => doors.works?.waiting ?? "The yard is quiet. Somebody should start it up.",
    go: "Go in",
    shut: ["Door's stuck", "Fika has gone to find the key. The Works is not open yet."],
  },
  table: {
    id: "table",
    name: RAID_STATS.name,
    url: "../battler/index.html",
    about: "Sequoia's auto-battler, carved right into a great stump. Draft a squad and fight.",
    waiting: (doors) => doors.raid?.waiting ?? "The board is set out. One crab is uncounted.",
    go: "Sit down",
    shut: ["No game yet", "Somebody is still carving the figures. Not long now."],
  },
  country: {
    id: "country",
    name: "The country",
    url: "../works/index.html?at=square",
    about: "Guild Town's gate. Outside is the capital's square, and the land round it: roads, sites and other people.",
    waiting: (doors) =>
      doors.works?.home === true
        ? "Walk out onto the square, and on to your yard."
        : "Walk out onto the square. Your yard can stand on a free site out there.",
    go: "Go out",
    shut: ["Gate's stuck", "The way out is slow to open. Wait a moment, or go back to town."],
    also: (doors) => (doors.works?.home === true ? null : { go: "Choose your home", toward: { home: "choose" } }),
  },
};

export const isGame = (id: string): id is GameId => id === "works" || id === "table" || id === "country";

export function worksWaiting(doors: Postcards): AwayLine | null {
  const till = doors.works?.till ?? 0;
  if (till < 1) return null;
  return {
    art: "coin",
    text: `Your Works has ${coinsText(till)} waiting for you. Go in to collect ${till === 1 ? "it" : "them"}.`,
  };
}
