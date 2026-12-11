/**
 * What Leaf pays, said once: the rules' numbers and the names beside them. The rate card's pictures and the text under
 * them (`rate-board.ts`) and its words (`rate-card.ts`, which the website reads at `GET /v1/rates`) are all made from
 * this, so none of them can say another number.
 */
import {
  leafForLevel,
  type QuestObjective,
  type QuestSlot,
  type QuestTemplate,
  type RuleChange,
  type Rules,
} from "@sequoia-leaf/core";

/** One thing a quest asks for: `amount` of `what`, as in "3 of one raid". */
export interface Goal {
  readonly amount: number;
  readonly what: string;
}

/** One quest a slot may hold: any of its goals finishes it. */
export interface Choice {
  readonly goals: readonly Goal[];
  readonly leaf: number;
  readonly xp: number;
}

export interface Ladder {
  readonly name: string;
  /** What its milestones count, as "Raids": its name where there is little room. */
  readonly counts: string;
  readonly tiers: readonly { readonly id: string; readonly name: string; readonly leaf: number }[];
}

export interface Rates {
  readonly raids: {
    readonly perRating: number;
    readonly byGambits: readonly { readonly gambits: number; readonly leaf: number }[];
  };
  /** Leaf a war point: in FFA wars and snipes (`open`), and when we take back our own claim. */
  readonly wars: { readonly open: number; readonly claim: number };
  readonly quests: readonly { readonly slot: QuestSlot; readonly choices: readonly Choice[] }[];
  readonly dailyBanked: number;
  readonly timed: { readonly everyHours: number; readonly openHours: number } | null;
  readonly ladders: readonly Ladder[];
  readonly milestonesGiveXp: boolean;
  /** Level 2 takes `xp` and pays `leaf`; each level after takes `xpMore` more and pays `leafMore` more. */
  readonly levels: {
    readonly xp: number;
    readonly xpMore: number;
    readonly leaf: number;
    readonly leafMore: number;
    readonly tenth: number;
  };
  readonly swaps: { readonly slots: readonly QuestSlot[]; readonly freePerDay: number; readonly leaf: number } | null;
  /** The latest changes, newest first. */
  readonly changes: readonly RuleChange[];
}

const CHANGES_SHOWN = 5;

const SHARE_BY_GAMBITS = [110, 80, 60, 50] as const;

const TIER_NAMES: readonly (readonly [string, string])[] = [
  ["bronze", "Bronze"],
  ["silver", "Silver"],
  ["gold", "Gold"],
  ["platinum", "Platinum"],
  ["diamond", "Diamond"],
  ["obsidian", "Obsidian"],
  ["mythril", "Mythril"],
];

const LADDER_NAMES: Readonly<Record<string, readonly [name: string, counts: string]>> = {
  "raid:": ["Raid milestones", "Raids"],
  "war:": ["War milestones", "Wars"],
};

const SLOTS: readonly QuestSlot[] = ["daily", "weekly", "timed", "repeatable"];

const HOUR_MS = 60 * 60 * 1000;

function goal(objective: QuestObjective): Goal {
  switch (objective.type) {
    case "raids":
      return { amount: objective.count, what: objective.raid === undefined ? "raids" : "of one raid" };
    case "wars":
      return { amount: objective.count, what: "wars" };
    case "season_rating":
      return { amount: objective.amount, what: "season rating" };
  }
}

/** A slot's quests, each said once: a quest that any of the raids can name is one choice. */
function choices(templates: readonly QuestTemplate[], slot: QuestSlot): Choice[] {
  const said = new Map<string, Choice>();
  for (const template of templates) {
    if (template.slot !== slot) continue;
    const choice = { goals: template.objectives.map(goal), leaf: template.reward.leaf, xp: template.reward.xp };
    said.set(JSON.stringify(choice), choice);
  }
  return [...said.values()];
}

export function ratesOf(rules: Rules, changes: readonly RuleChange[]): Rates {
  const { earning, quests, levels, achievements } = rules;
  return {
    raids: {
      perRating: earning.leafPerRaidSeasonRating,
      byGambits: SHARE_BY_GAMBITS.map((share, i) => ({
        gambits: SHARE_BY_GAMBITS.length - 1 - i,
        leaf: Math.floor(share * earning.leafPerRaidSeasonRating),
      })),
    },
    wars: { open: earning.leafPerWarPoint, claim: earning.leafPerClaimWarPoint },
    quests: SLOTS.filter((slot) => slot !== "timed" || quests.timed !== undefined)
      .map((slot) => ({ slot, choices: choices(quests.templates, slot) }))
      .filter((held) => held.choices.length > 0),
    dailyBanked: quests.dailyChargeCap,
    timed:
      quests.timed === undefined
        ? null
        : { everyHours: quests.timed.everyMs / HOUR_MS, openHours: quests.timed.openMs / HOUR_MS },
    ladders: achievements.ladders.map((ladder) => ({
      name: LADDER_NAMES[ladder.prefix]?.[0] ?? `${ladder.prefix} milestones`,
      counts: LADDER_NAMES[ladder.prefix]?.[1] ?? ladder.prefix,
      tiers: TIER_NAMES.flatMap(([id, name]) => {
        const leaf = ladder.leafByMilestone.get(id);
        return leaf === undefined ? [] : [{ id, name, leaf }];
      }),
    })),
    milestonesGiveXp: achievements.grantsXp,
    levels: {
      xp: levels.firstLevelXp,
      xpMore: levels.xpGrowthPerLevel,
      leaf: leafForLevel(2, levels),
      leafMore: levels.leafGrowthPerLevel,
      tenth: leafForLevel(10, levels),
    },
    swaps:
      quests.reroll === undefined
        ? null
        : { slots: quests.reroll.slots, freePerDay: quests.reroll.freePerDay, leaf: quests.reroll.leaf },
    changes: changes.slice(0, CHANGES_SHOWN),
  };
}

/** A change's day, as "21 Nov". */
export function day(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}
