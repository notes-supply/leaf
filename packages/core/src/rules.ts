import type { AchievementRules } from "./achievements.ts";
import { type Activity, RAID_KEYS, type RaidKey } from "./activity.ts";
import type { QuestReward, QuestRules, QuestSlot, QuestTemplate } from "./quests.ts";

export interface Rules {
  readonly earning: EarningRules;
  readonly quests: QuestRules;
  readonly levels: LevelRules;
  readonly achievements: AchievementRules;
}

export interface EarningRules {
  readonly leafPerRaidSeasonRating: number;
  readonly leafPerWarPoint: number;
  readonly leafPerClaimWarPoint: number;
}

export interface LevelRules {
  readonly firstLevelXp: number;
  readonly xpGrowthPerLevel: number;
  readonly firstLevelLeaf: number;
  readonly leafGrowthPerLevel: number;
}

const WARS_PER_RAID = 3;

const HOUR_MS = 60 * 60 * 1000;

function raidsOrWars(
  slot: QuestSlot,
  raids: { readonly raid?: RaidKey; readonly count: number },
  raidsWorth: number,
  reward: QuestReward,
): QuestTemplate {
  const wars = raidsWorth * WARS_PER_RAID;
  return {
    id: `${slot}.raids.${raids.raid ?? "any"}.${raids.count}.or.wars.${wars}`,
    slot,
    objectives: [
      raids.raid === undefined
        ? { type: "raids", count: raids.count }
        : { type: "raids", raid: raids.raid, count: raids.count },
      { type: "wars", count: wars },
    ],
    reward,
  };
}

const QUEST_TEMPLATES: readonly QuestTemplate[] = [
  ...RAID_KEYS.map((raid) => raidsOrWars("daily", { raid, count: 3 }, 3, { leaf: 300, xp: 150 })),
  raidsOrWars("daily", { count: 2 }, 2, { leaf: 200, xp: 100 }),
  {
    id: "daily.season_rating.300",
    slot: "daily",
    objectives: [{ type: "season_rating", amount: 300 }],
    reward: { leaf: 250, xp: 125 },
  },
  ...RAID_KEYS.map((raid) => raidsOrWars("weekly", { raid, count: 12 }, 20, { leaf: 800, xp: 400 })),
  raidsOrWars("weekly", { count: 20 }, 20, { leaf: 800, xp: 400 }),
  {
    id: "weekly.season_rating.2000",
    slot: "weekly",
    objectives: [{ type: "season_rating", amount: 2000 }],
    reward: { leaf: 800, xp: 400 },
  },
  ...RAID_KEYS.map((raid) => raidsOrWars("timed", { raid, count: 2 }, 2, { leaf: 500, xp: 250 })),
  raidsOrWars("timed", { count: 3 }, 3, { leaf: 500, xp: 250 }),
  {
    id: "timed.season_rating.300",
    slot: "timed",
    objectives: [{ type: "season_rating", amount: 300 }],
    reward: { leaf: 500, xp: 250 },
  },
];

const ACHIEVEMENT_RULES: AchievementRules = {
  ladders: [
    {
      prefix: "raid:",
      leafByMilestone: new Map([
        ["bronze", 1000],
        ["silver", 1500],
        ["gold", 2500],
        ["platinum", 10_000],
        ["diamond", 15_000],
        ["obsidian", 30_000],
        ["mythril", 50_000],
      ]),
    },
    {
      prefix: "war:",
      leafByMilestone: new Map([
        ["bronze", 300],
        ["silver", 500],
        ["gold", 800],
        ["platinum", 3000],
        ["diamond", 5000],
        ["obsidian", 10_000],
        ["mythril", 15_000],
      ]),
    },
  ],
  grantsXp: false,
};

export const DEFAULT_RULES: Rules = {
  earning: {
    leafPerRaidSeasonRating: 1,
    leafPerWarPoint: 0.5,
    leafPerClaimWarPoint: 1,
  },
  quests: {
    templates: QUEST_TEMPLATES,
    dailyChargeCap: 3,
    timed: { everyMs: 4 * HOUR_MS, openMs: 2 * HOUR_MS, firstAt: Date.UTC(2026, 10, 19, 4) },
    reroll: { slots: ["daily", "weekly"], freePerDay: 1, leaf: 100, heldMs: 10 * 60_000 },
  },
  levels: {
    firstLevelXp: 1000,
    xpGrowthPerLevel: 250,
    firstLevelLeaf: 100,
    leafGrowthPerLevel: 25,
  },
  achievements: ACHIEVEMENT_RULES,
};

// The Leaf an activity pays, as a whole number that is never negative.
export function leafForActivity(activity: Activity, rules: EarningRules): number {
  const raw =
    activity.kind === "raid"
      ? activity.seasonRating * rules.leafPerRaidSeasonRating
      : activity.warPoints * (activity.inClaim === true ? rules.leafPerClaimWarPoint : rules.leafPerWarPoint);
  return Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
}

export interface LevelProgress {
  readonly level: number;
  readonly xpIntoLevel: number;
  readonly xpForNextLevel: number;
}

export function levelForXp(xp: number, rules: LevelRules): LevelProgress {
  let level = 1;
  let remaining = Math.max(0, xp);
  let needed = rules.firstLevelXp;
  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed += rules.xpGrowthPerLevel;
  }
  return { level, xpIntoLevel: remaining, xpForNextLevel: needed };
}

// The Leaf paid for reaching a level, as a whole number that is never negative.
export function leafForLevel(level: number, rules: LevelRules): number {
  if (!Number.isInteger(level) || level < 2) {
    return 0;
  }
  const raw = rules.firstLevelLeaf + (level - 2) * rules.leafGrowthPerLevel;
  return Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
}

export interface RuleChange {
  readonly date: string;
  readonly text: string;
}

export const RULE_CHANGES: readonly RuleChange[] = [
  {
    date: "2026-11-21",
    text: "Wars pay half their war points, or the full war points when we take back our own claim. Raid milestones pay 1,000 to 50,000 Leaf and war milestones 300 to 15,000, with no XP. Raids still pay by gambits.",
  },
  {
    date: "2026-11-19",
    text: "Swap a daily or weekly quest: once a day each for free, then 100 Leaf.",
  },
  {
    date: "2026-11-19",
    text: "Timed quests take the third slot: a new one every 4 hours, open for 2, the same for the whole guild.",
  },
  {
    date: "2026-11-19",
    text: "Raids pay your own share of the party's season rating, by the gambits you took, instead of the whole party's.",
  },
];
