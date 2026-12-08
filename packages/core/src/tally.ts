import { RAID_KEYS, type RaidKey, RAIDS } from "./activity.ts";
import { LOGGED } from "./logged.ts";
import type { Logged } from "./play.ts";
import { DEFAULT_RULES, levelForXp } from "./rules.ts";

export const TALLY_GROUPS = ["guild", "works", "raid", "town"] as const;
export type TallyGroup = (typeof TALLY_GROUPS)[number];
export const GROUP_NAMES: Readonly<Record<TallyGroup, string>> = {
  guild: "The guild",
  works: "The Works",
  raid: "The Little Raid",
  town: "The town",
};

export type TallyUnit = "count" | "time" | "leaf" | "coins" | "level";

export const PERIODS = ["week", "all"] as const;
export type Period = (typeof PERIODS)[number];

export const TALLY_STATS = [
  "raid_wins",
  "raid_rooms",
  "works_orders",
  "crab",
  "greeted",
  "waves",
  "taps",
  "logs",
  "rolls",
  "played:town",
  "afk:town",
  "played:works",
  "played:raid",
] as const;
export type TallyStat = (typeof TALLY_STATS)[number];

export const TIMED: Readonly<Record<string, { readonly played: TallyStat; readonly afk?: TallyStat }>> = {
  town: { played: "played:town", afk: "afk:town" },
  works: { played: "played:works" },
  raid: { played: "played:raid" },
};

export interface TallyBoard {
  readonly id: string;
  readonly group: TallyGroup;
  readonly name: string;
  readonly counts?: string;
  readonly unit: TallyUnit;
  readonly week: boolean;
}

const raidBoard = (key: RaidKey): TallyBoard => ({
  id: `raid-${key}`,
  group: "guild",
  name: RAIDS[key],
  unit: "count",
  week: true,
});

export const TALLY_BOARDS: readonly [TallyBoard, ...TallyBoard[]] = [
  {
    id: "raids",
    group: "guild",
    name: "Guild raids",
    unit: "count",
    week: true,
  },
  ...RAID_KEYS.map(raidBoard),
  { id: "wars", group: "guild", name: "Wars", unit: "count", week: true },
  {
    id: "defences",
    group: "guild",
    name: "Defences",
    counts: "Wars over a territory in Sequoia's claim.",
    unit: "count",
    week: true,
  },
  {
    id: "rating",
    group: "guild",
    name: "Season rating",
    counts: "Each war's season rating, and a share of each raid's.",
    unit: "count",
    week: true,
  },
  {
    id: "quests",
    group: "guild",
    name: "Quests",
    unit: "count",
    week: true,
  },
  {
    id: "leaf",
    group: "guild",
    name: "Leaf earned",
    counts: "Spending does not lower it.",
    unit: "leaf",
    week: true,
  },
  { id: "level", group: "guild", name: "SEQ level", unit: "level", week: false },
  {
    id: "milestones",
    group: "guild",
    name: "Milestones",
    unit: "count",
    week: true,
  },
  { id: "yards", group: "works", name: "Top yards", unit: "coins", week: false },
  {
    id: "tier",
    group: "works",
    name: "Highest tier",
    unit: "count",
    week: false,
  },
  {
    id: "orders",
    group: "works",
    name: "Orders handed over",
    unit: "count",
    week: true,
  },
  {
    id: "works-time",
    group: "works",
    name: "Time in the Works",
    unit: "time",
    week: true,
  },
  {
    id: "runs-won",
    group: "raid",
    name: "Runs won",
    unit: "count",
    week: true,
  },
  { id: "rooms", group: "raid", name: "Rooms fought", counts: "Rooms fought, won or lost.", unit: "count", week: true },
  {
    id: "bosses",
    group: "raid",
    name: "Bosses beaten",
    counts: "Different bosses beaten, every trail together.",
    unit: "count",
    week: false,
  },
  {
    id: "raid-time",
    group: "raid",
    name: "Time at the table",
    unit: "time",
    week: true,
  },
  {
    id: "town-time",
    group: "town",
    name: "Time in town",
    counts: "Camp time counts too.",
    unit: "time",
    week: true,
  },
  {
    id: "dozing",
    group: "town",
    name: "Dozing",
    counts: "Time AFK in town and camp: 5 minutes or more with nothing done.",
    unit: "time",
    week: true,
  },
  {
    id: "crab",
    group: "town",
    name: "Crab No. 7 spotted",
    counts: "Times No. 7 was found where it hides.",
    unit: "count",
    week: true,
  },
  {
    id: "greeted",
    group: "town",
    name: "Callers greeted",
    counts: "The town's own greeted when they called at your camp.",
    unit: "count",
    week: true,
  },
  {
    id: "waves",
    group: "town",
    name: "Waves",
    counts: "One counts every 30 seconds.",
    unit: "count",
    week: true,
  },
  {
    id: "taps",
    group: "town",
    name: "Things tapped",
    counts: "One counts every 5 seconds.",
    unit: "count",
    week: true,
  },
  {
    id: "logs",
    group: "town",
    name: "Logs on the fire",
    counts: "One counts every 5 seconds.",
    unit: "count",
    week: true,
  },
  {
    id: "rolls",
    group: "town",
    name: "Roll calls",
    counts: "One counts every 10 seconds.",
    unit: "count",
    week: true,
  },
  {
    id: "camps",
    group: "town",
    name: "Camps visited",
    counts: "Other camps stayed in for 30 seconds or more.",
    unit: "count",
    week: true,
  },
  {
    id: "visitors",
    group: "town",
    name: "Visitors",
    counts: "People who stayed in your camp for 30 seconds or more.",
    unit: "count",
    week: true,
  },
  { id: "likes", group: "town", name: "Camp likes", unit: "count", week: false },
];

export const tallyBoard = (id: string): TallyBoard | undefined => TALLY_BOARDS.find((b) => b.id === id);

export const TALLY_SHOWN = 10;

export const TALLY_KEPT_MS = 60_000;

export const STAY_MS = 30_000;

export const tallyPath = (board: string, period: Period): string =>
  `/v1/game/tally/${encodeURIComponent(board)}/${period}`;

export interface Counted<Id extends string = string> {
  readonly playerId: Id;
  readonly value: number;
  readonly at: number;
}

export interface Ranked<Id extends string = string> {
  readonly playerId: Id;
  readonly place: number;
  readonly score: number;
}

export function scoreOf(unit: TallyUnit, value: number): number {
  if (unit === "time") return Math.floor(value / 1000);
  if (unit === "level") return value > 0 ? levelForXp(value, DEFAULT_RULES.levels).level : 0;
  return value;
}

export function rankTally<Id extends string>(unit: TallyUnit, counted: readonly Counted<Id>[]): Ranked<Id>[] {
  const scored = counted
    .map((c) => ({ ...c, score: scoreOf(unit, c.value) }))
    .filter((c) => c.score > 0)
    .toSorted((a, b) => b.score - a.score || b.value - a.value || a.at - b.at || (a.playerId < b.playerId ? -1 : 1));
  const ranked: Ranked<Id>[] = [];
  for (const [i, c] of scored.entries()) {
    const before = ranked[i - 1];
    ranked.push({ playerId: c.playerId, score: c.score, place: before?.score === c.score ? before.place : i + 1 });
  }
  return ranked;
}

export function talliedFrom(logged: readonly Logged[]): TallyStat[] {
  return logged.flatMap((l): TallyStat[] => {
    switch (l.kind) {
      case LOGGED.raidRoom:
        return l.data["tallied"] === true ? ["raid_rooms"] : [];
      case LOGGED.raidEnded:
        return l.data["ended"] === "won" && l.data["tallied"] === true ? ["raid_wins"] : [];
      case LOGGED.worksOrder:
        return ["works_orders"];
      case LOGGED.townCrab:
        return ["crab"];
      case LOGGED.townGreeted:
        return ["greeted"];
      default:
        return [];
    }
  });
}

export const ACT_EVERY_MS = { waves: 30_000, taps: 5_000, logs: 5_000, rolls: 10_000 } as const;
export type ActStat = keyof typeof ACT_EVERY_MS;

export function talliedActs(kind: string, arg: string): readonly ActStat[] {
  if (kind === "emote") return arg === "wave" ? ["waves"] : [];
  if (kind !== "touch") return [];
  const thing = arg.split(":")[0];
  return thing === "fire" ? ["taps", "logs"] : thing === "roll" ? ["taps", "rolls"] : ["taps"];
}
