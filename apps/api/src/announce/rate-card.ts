/**
 * The rate card in words: what the website reads at `GET /v1/rates`, and what Discord is sent when no picture of it
 * can be made (`rate-board.ts`).
 */
import { exact, type QuestSlot, whole } from "@sequoia-leaf/core";

import { type Choice, day, type Rates } from "./rates.ts";

export interface Embed {
  readonly title: string;
  readonly description: string;
  readonly color: number;
  readonly fields: readonly EmbedField[];
  readonly footer: { readonly text: string };
  readonly timestamp?: string;
}

export interface EmbedField {
  readonly name: string;
  readonly value: string;
}

const COLOR = 0x4f9d5d;

/** A quest's goals in words, as "3 of one raid or 9 wars". */
export const goalsOf = (choice: Choice): string =>
  choice.goals.map((goal) => `${whole(goal.amount)} ${goal.what}`).join(" or ");

function questField(rates: Rates, slot: QuestSlot, name: string, intro: string): EmbedField[] {
  const held = rates.quests.find((quests) => quests.slot === slot);
  if (held === undefined) return [];
  const lines = held.choices.map(
    (choice) => `• ${goalsOf(choice)}: **${whole(choice.leaf)}** Leaf, ${whole(choice.xp)} XP`,
  );
  return [{ name, value: [intro, ...lines].join("\n") }];
}

export function rateCard(rates: Rates): Embed {
  const { raids, wars, levels, swaps, changes } = rates;
  const xpNote = rates.milestonesGiveXp ? "" : " No XP.";

  const fields: EmbedField[] = [
    {
      name: "Raids",
      value:
        `**${raids.byGambits.map((by) => whole(by.leaf)).join(" / ")}** Leaf for ${raids.byGambits.map((by) => by.gambits).join(" / ")} gambits: ${exact(raids.perRating)} Leaf per point of your share of the raid's season rating. ` +
        "When the mod didn't see your gambits, the party's rating is split evenly.",
    },
    {
      name: "Wars",
      value:
        `**${exact(wars.open)}** Leaf per war point in FFA wars and snipes, ` +
        `**${exact(wars.claim)}** per war point when we take back our own claim.`,
    },
    ...questField(
      rates,
      "daily",
      "Daily quests",
      `One a day, up to ${rates.dailyBanked} banked, so missing days costs nothing. One of:`,
    ),
    ...questField(rates, "weekly", "Weekly quest", "Monday to Monday (UTC). One of:"),
    ...(rates.timed === null
      ? []
      : questField(
          rates,
          "timed",
          "Timed quest",
          `A new one every ${rates.timed.everyHours} hours (UTC), open for ${rates.timed.openHours}, the same for the whole guild. One of:`,
        )),
    ...questField(rates, "repeatable", "Repeatable quest", "Finish one and the next begins. One of:"),
    ...rates.ladders.map((ladder) => ({
      name: ladder.name,
      value: ladder.tiers.map((tier) => `${tier.name} **${whole(tier.leaf)}**`).join(" · ") + `.${xpNote}`,
    })),
    {
      name: "Levels",
      value:
        `Raids and wars give as much XP as Leaf, quests the XP they list. Level 2 takes ${whole(levels.xp)} XP and each level after it ${whole(levels.xpMore)} more. ` +
        `Each level pays Leaf: ${whole(levels.leaf)} for level 2, ${whole(levels.leafMore)} more for each one after (${whole(levels.tenth)} for level 10).`,
    },
    ...(swaps === null
      ? []
      : [
          {
            name: "Quest swaps",
            value: `Swap a ${swaps.slots.join(" or ")} quest you don't fancy: ${swaps.freePerDay} free a day for each, then **${whole(swaps.leaf)}** Leaf a swap.`,
          },
        ]),
    ...(changes.length === 0
      ? []
      : [
          {
            name: "Recent changes",
            value: changes.map((change) => `**${day(change.date)}**: ${change.text}`).join("\n"),
          },
        ]),
  ];

  const latest = changes[0];
  return {
    title: "Leaf rates",
    description: "What Leaf pays right now. This message updates itself whenever the rates change.",
    color: COLOR,
    fields,
    footer: { text: "Last changed" },
    ...(latest === undefined ? {} : { timestamp: `${latest.date}T00:00:00.000Z` }),
  };
}
