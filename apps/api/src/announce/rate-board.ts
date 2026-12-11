/**
 * The rate card as Discord shows it: three pictures, each a sheet in the game's own panel (what play pays, quests,
 * milestones), drawn by the renderer (`apps/town/src/video/rates.ts`), and under them in words what is no table:
 * levels, quest swaps and the latest changes. It is posted under Leaf's own mark. With no picture it is the card in
 * words (`rate-card.ts`).
 */
import { createHash } from "node:crypto";

import { exact, type QuestSlot, whole } from "@sequoia-leaf/core";
import { Effect } from "effect";

import { type Card, embedded, type Message } from "./publish.ts";
import { goalsOf, rateCard } from "./rate-card.ts";
import type { Choice, Goal, Rates } from "./rates.ts";

/**
 * What the renderer is asked to draw: the sheet of what play pays, the sheet of quests, the sheet of milestones, or
 * Leaf's mark. It reads them as `RatesPicture` in `apps/town/src/video/rates.ts`.
 */
export type RatesPicture =
  | {
      readonly kind: "rates";
      readonly raids: readonly { readonly gambits: number; readonly leaf: number }[];
      readonly wars: { readonly open: number; readonly claim: number };
    }
  | {
      readonly kind: "quests";
      readonly slots: readonly {
        readonly name: string;
        readonly choices: readonly { readonly goals: readonly Goal[]; readonly leaf: number; readonly xp: number }[];
      }[];
    }
  | {
      readonly kind: "milestones";
      readonly ladders: readonly {
        readonly name: string;
        readonly tiers: readonly { readonly id: string; readonly name: string; readonly leaf: number }[];
      }[];
    }
  | { readonly kind: "mark" };

/**
 * Which drawing of the card this is. Raise it when the sheets or the mark are drawn another way: Discord's card is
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

/** The sheets, each with the name of its file: what play pays, quests, and milestones. */
export function boardsOf(rates: Rates): readonly (readonly [file: string, picture: RatesPicture])[] {
  return [
    ["leaf-rates.png", { kind: "rates", raids: rates.raids.byGambits, wars: rates.wars }],
    [
      "leaf-quests.png",
      {
        kind: "quests",
        slots: rates.quests.map((quests) => ({ name: SLOT_NAMES[quests.slot], choices: quests.choices })),
      },
    ],
    [
      "leaf-milestones.png",
      {
        kind: "milestones",
        ladders: rates.ladders.map((ladder) => ({ name: ladder.counts, tiers: ladder.tiers })),
      },
    ],
  ];
}

const paid = (choice: Choice): string => `${whole(choice.leaf)} Leaf and ${whole(choice.xp)} XP`;

/** Each sheet in words, for someone who cannot see it: every number on it. */
export function altsOf(rates: Rates): readonly [string, string, string] {
  const { raids, wars } = rates;
  const play = [
    "Leaf rates.",
    `Raids: ${raids.byGambits.map((by) => `${whole(by.leaf)} Leaf for ${by.gambits} ${by.gambits === 1 ? "gambit" : "gambits"}`).join(", ")}.`,
    `Wars: ${exact(wars.open)} Leaf per war point in FFA wars and snipes, ${exact(wars.claim)} per war point when we take back our own claim.`,
  ];
  const quests = [
    "Quests.",
    ...rates.quests.map(
      (held) =>
        `${SLOT_NAMES[held.slot]}, one of: ${held.choices.map((choice) => `${goalsOf(choice)} for ${paid(choice)}`).join("; ")}.`,
    ),
  ];
  const milestones = [
    "Milestones.",
    ...rates.ladders.map(
      (ladder) => `${ladder.name}: ${ladder.tiers.map((tier) => `${tier.name} ${whole(tier.leaf)}`).join(", ")} Leaf.`,
    ),
  ];
  return [play.join(" "), quests.join(" "), milestones.join(" ")];
}

/** The fields of the card in words that are said under the sheets as they are: none of them is a table. */
const SAID_UNDER: ReadonlySet<string> = new Set(["Levels", "Quest swaps", "Recent changes"]);

/** The words under the sheets: levels, quest swaps, the latest changes, and that the message keeps itself up to date. */
export function underOf(rates: Rates): string {
  const latest = rates.changes[0];
  const dated = latest === undefined ? "" : ` Last changed <t:${Date.parse(`${latest.date}T00:00:00Z`) / 1000}:D>.`;
  return [
    ...rateCard(rates)
      .fields.filter((field) => SAID_UNDER.has(field.name))
      .map((field) => `**${field.name}**\n${field.value}`),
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
    const files: { name: string; type: string; bytes: Uint8Array }[] = [];
    for (const [name, picture] of boardsOf(rates)) {
      const bytes = yield* draw(picture);
      if (bytes === null) return null;
      files.push({ name, type: "image/png", bytes });
    }
    const avatar = yield* draw(MARK);
    if (avatar === null) return null;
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
