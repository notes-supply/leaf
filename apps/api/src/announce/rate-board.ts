/**
 * The rate card as Discord shows it: two pictures of the town's notice board with what Leaf pays pinned to it, drawn
 * by the renderer (`apps/town/src/video/rates.ts`), and under them the latest changes in words. It is posted under
 * Leaf's own mark. With no picture it is the card in words (`rate-card.ts`).
 */
import { createHash } from "node:crypto";

import { exact, type QuestSlot, whole } from "@sequoia-leaf/core";
import { Effect } from "effect";

import { type Card, embedded, type Message } from "./publish.ts";
import { goalsOf, rateCard } from "./rate-card.ts";
import { type Choice, day, type Goal, type Rates } from "./rates.ts";

/**
 * What the renderer is asked to draw: the board of what play pays, the board of quests, or Leaf's mark. It reads them
 * as `RatesPicture` in `apps/town/src/video/rates.ts`.
 */
export type RatesPicture =
  | {
      readonly kind: "rates";
      readonly raids: readonly { readonly gambits: number; readonly leaf: number }[];
      readonly wars: { readonly open: number; readonly claim: number };
      readonly ladders: readonly {
        readonly name: string;
        readonly tiers: readonly { readonly id: string; readonly leaf: number }[];
      }[];
    }
  | {
      readonly kind: "quests";
      readonly slots: readonly {
        readonly name: string;
        readonly choices: readonly { readonly goals: readonly Goal[]; readonly leaf: number; readonly xp: number }[];
      }[];
      readonly levels: {
        readonly xp: number;
        readonly xpMore: number;
        readonly leaf: number;
        readonly leafMore: number;
      };
      readonly swaps: { readonly free: number; readonly leaf: number } | null;
    }
  | { readonly kind: "mark" };

/**
 * Which drawing of the card this is. Raise it when the boards or the mark are drawn another way: Discord's card is
 * drawn and sent again only when this or what it says changes.
 */
const LOOK = 1;

const COMPONENTS_V2 = 1 << 15;
const MEDIA = 12;
const TEXT = 10;

const SLOT_NAMES: Readonly<Record<QuestSlot, string>> = {
  daily: "Daily",
  weekly: "Weekly",
  timed: "Timed",
  repeatable: "Repeatable",
};

const MARK: RatesPicture = { kind: "mark" };

/** The two boards: what play pays, and quests. */
export function boardsOf(rates: Rates): readonly [RatesPicture, RatesPicture] {
  return [
    {
      kind: "rates",
      raids: rates.raids.byGambits,
      wars: rates.wars,
      ladders: rates.ladders.map((ladder) => ({
        name: ladder.name,
        tiers: ladder.tiers.map((tier) => ({ id: tier.id, leaf: tier.leaf })),
      })),
    },
    {
      kind: "quests",
      slots: rates.quests.map((quests) => ({ name: SLOT_NAMES[quests.slot], choices: quests.choices })),
      levels: {
        xp: rates.levels.xp,
        xpMore: rates.levels.xpMore,
        leaf: rates.levels.leaf,
        leafMore: rates.levels.leafMore,
      },
      swaps: rates.swaps === null ? null : { free: rates.swaps.freePerDay, leaf: rates.swaps.leaf },
    },
  ];
}

const paid = (choice: Choice): string => `${whole(choice.leaf)} Leaf and ${whole(choice.xp)} XP`;

/** Each board in words, for someone who cannot see it: every number on it. */
export function altsOf(rates: Rates): readonly [string, string] {
  const { raids, wars, levels, swaps } = rates;
  const play = [
    "Leaf rates, on the town's notice board.",
    `Raids: ${raids.byGambits.map((by) => `${whole(by.leaf)} Leaf for ${by.gambits} ${by.gambits === 1 ? "gambit" : "gambits"}`).join(", ")}.`,
    `Wars: ${exact(wars.open)} Leaf per war point in FFA wars and snipes, ${exact(wars.claim)} per war point when we take back our own claim.`,
    ...rates.ladders.map(
      (ladder) => `${ladder.name}: ${ladder.tiers.map((tier) => `${tier.name} ${whole(tier.leaf)}`).join(", ")} Leaf.`,
    ),
  ];
  const quests = [
    "Quests, on the town's notice board.",
    ...rates.quests.map(
      (held) =>
        `${SLOT_NAMES[held.slot]}, one of: ${held.choices.map((choice) => `${goalsOf(choice)} for ${paid(choice)}`).join("; ")}.`,
    ),
    `Levels: level 2 takes ${whole(levels.xp)} XP and pays ${whole(levels.leaf)} Leaf. Each level after takes ${whole(levels.xpMore)} XP more and pays ${whole(levels.leafMore)} Leaf more.`,
    ...(swaps === null
      ? []
      : [
          `Quest swaps: ${swaps.freePerDay} free a day for each ${swaps.slots.join(" or ")} quest, then ${whole(swaps.leaf)} Leaf a swap.`,
        ]),
  ];
  return [play.join(" "), quests.join(" ")];
}

/** The words under the boards: the latest changes, that the message keeps itself up to date, and when it last changed. */
export function underOf(rates: Rates): string {
  const latest = rates.changes[0];
  const dated = latest === undefined ? "" : ` Last changed <t:${Date.parse(`${latest.date}T00:00:00Z`) / 1000}:D>.`;
  return [
    ...(rates.changes.length === 0 ? [] : ["**Recent changes**"]),
    ...rates.changes.map((change) => `**${day(change.date)}**: ${change.text}`),
    `-# This message updates itself whenever the rates change.${dated}`,
  ].join("\n");
}

/** What the card with its pictures would say, known before a picture is drawn. */
const wantedOf = (rates: Rates): string =>
  createHash("sha256")
    .update(JSON.stringify({ look: LOOK, boards: boardsOf(rates), alts: altsOf(rates), under: underOf(rates) }))
    .digest("hex");

/**
 * The rate card to announce: its pictures drawn by `draw` (none if one cannot be made), and otherwise its words. The
 * pictures are asked for only when the card Discord has says something else.
 */
export function rateBoard<R>(
  rates: Rates,
  draw: (picture: RatesPicture) => Effect.Effect<Uint8Array | null, never, R>,
): Card<R> {
  const wanted = wantedOf(rates);
  const best = Effect.gen(function* () {
    const [play, quests] = boardsOf(rates);
    const first = yield* draw(play);
    const second = first === null ? null : yield* draw(quests);
    const avatar = second === null ? null : yield* draw(MARK);
    if (first === null || second === null || avatar === null) return null;
    const files = [
      { name: "leaf-rates.png", type: "image/png", bytes: first },
      { name: "leaf-quests.png", type: "image/png", bytes: second },
    ];
    const alts = altsOf(rates);
    return {
      digest: wanted,
      // A message keeps the face it was posted with, so one posted under another mark is posted again.
      form: `boards-${createHash("sha256").update(avatar).digest("hex").slice(0, 16)}`,
      face: { avatar },
      body: {
        username: "Leaf",
        flags: COMPONENTS_V2,
        allowed_mentions: { parse: [] },
        components: [
          ...files.map((file, i) => ({
            type: MEDIA,
            items: [{ media: { url: `attachment://${file.name}` }, description: alts[i] }],
          })),
          { type: TEXT, content: underOf(rates) },
        ],
        attachments: files.map((file, id) => ({ id, filename: file.name })),
      },
      files,
    } satisfies Message;
  });
  return { wanted, best, plain: embedded(rateCard(rates)) };
}
