import type { RaidKey } from "@sequoia-leaf/core";
import type { Look } from "@sequoia-leaf/kit/skin.ts";
import { must } from "@sequoia-leaf/kit/util.ts";
import type { Stand } from "@sequoia-leaf/town/map/rows.ts";

import { makeLive, prepared } from "./live.ts";
import type { InRoom, Where } from "./where.ts";

export interface Member {
  name: string;
  rank: string;
  level: number;
  voice: number;
  look: Look;
}

export interface Me extends Member {
  xp: number;
  next: number;
  skin: string;
  week: readonly Count[];
}

export type Count = readonly [label: string, value: string];

export interface Goal {
  have: number;
  need: number;
  unit: string;
}

export interface Quest {
  id: string;
  slot: string;
  title: string;
  raids: readonly RaidKey[];
  goals: readonly Goal[];
  reward: number;
  ends: number | null;
  reroll: number | null;
}

export interface Person {
  id: string;
  name: string;
  you: boolean;
}

export interface Visitor {
  id: string;
  name: string;
  rank: string | null;
  at: Stand;
  skin: string;
  acted: number | null;
}

export interface Rester extends Omit<Visitor, "at" | "acted"> {
  at: "town" | Stand;
  seen: number;
  stays: boolean;
}

export interface RoomSays {
  room(): readonly InRoom[] | null;
  readonly ranks: ReadonlyMap<string, string>;
  readonly stirred: ReadonlyMap<string, number>;
}

export type Tone = "gold" | "leaf" | "coral" | "rose";

export interface Moment {
  kind: "party" | "war";
  what: string;
  who: readonly Person[];
  happened: number;
  at: number;
}

export interface Deeds {
  moments: readonly Moment[];
  day: { from: number; party: number; war: number };
}

export type Happening =
  | { kind: "party"; who: readonly Person[]; raid: string; at: number }
  | { kind: "war"; who: readonly Person[]; land: string; at: number }
  | { kind: "reached"; who: Person; level: number }
  | { kind: "milestone"; who: Person; label: string };

export interface AwayLine {
  art: "leaf" | "coin" | "folk" | "crab" | "banner";
  text: string;
  // Leaf the guild's ledger has already paid for it: shown, and not paid again.
  got?: number;
  who?: readonly string[];
}

export interface Guild {
  me(): Me;
  quests(): readonly Quest[];
  reroll(id: string, leaf: number): Promise<{ spent: number } | { said: string } | null>;
  boardNote(): string | null;
  news(): readonly AwayLine[];
  hear(fn: (h: Happening) => void): () => void;
  say(h: Happening, feed: (text: string, tone: Tone) => void): void;
  step(dt: number): void;
  deeds(): Deeds;
  visitors(): readonly Visitor[];
  resting(): readonly Rester[];
  whereabouts(): ReadonlyMap<string, Where>;
  followRoom(says: RoomSays): void;
  here(place: "town" | "camp" | "grove" | null, camp?: string | null): void;
  stay(on: boolean): void;
  told(): number;
}

export const guild: Guild = makeLive(must(prepared(), "the guild's news"));
