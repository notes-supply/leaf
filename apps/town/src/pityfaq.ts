/**
 * The few questions the Grove answers about top prizes, behind the "?" beside its count, for the
 * pool on show: a banner, by its headliner's name as the page shows it, or the always-open pool.
 * Each answer is a few plain sentences, one thing to a sentence, as a guildmate would say it out
 * loud. Every number is read from `RATES`. `grovefaq.ts` shows them.
 */

import { type Rarity, RATES } from "@sequoia-leaf/pulls";

import { EVERGREEN, pc, percent } from "./pulls.ts";

/** A question and its answer, a sentence to a string. */
export interface Asked {
  readonly q: string;
  readonly a: readonly string[];
}

/**
 * What the questions are about: the banner on show by its headliner's name (null on the
 * always-open pool), how many banners are open to choose from, and whether a lost 50/50 means the
 * next top prize on a banner is its headliner.
 */
export interface FaqOf {
  readonly name: string | null;
  readonly banners: number;
  readonly owed: boolean;
}

/** The top prize that is not a headliner. */
const TREANT: Rarity = "Treant";

/** A number as a place in a row: 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 66th. */
export function nth(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const ends: Readonly<Record<number, string>> = { 1: "st", 2: "nd", 3: "rd" };
  return `${n}${teen ? "th" : (ends[n % 10] ?? "th")}`;
}

/** The players' word for a banner's top prize being its headliner or not: "50/50". */
export const fiftyFifty = (): string => `${pc(RATES.top.headliner)}/${pc(1 - RATES.top.headliner)}`;

/** How likely a top prize is, and when it is certain: the same in every pool. */
function odds(): Asked[] {
  const { chance, rampAfter, certainAt } = RATES.top;
  return [
    {
      q: "How likely is a top prize?",
      a: [
        `Each pull has a ${percent(chance)} chance to give a top prize.`,
        `From your ${nth(rampAfter + 1)} pull after your last top prize, the chance goes up with every pull.`,
      ],
    },
    {
      q: "When am I sure to get one?",
      a: [
        `Your ${nth(certainAt)} pull after your last top prize is always a top prize.`,
        "The Top prize counter shows how many pulls you have made since your last top prize.",
        "Players call this count your pity.",
      ],
    },
  ];
}

/** On a banner whose headliner is `name`: who its top prize is, what a Treant brings, and how its count goes with the other pools. */
function onBanner(name: string, banners: number, owed: boolean): Asked[] {
  const yours: Asked = owed
    ? {
        q: `Will my top prize be ${name}?`,
        a: [
          `Yes, your next top prize on this banner is sure to be ${name}.`,
          `That is because your last top prize was a ${TREANT}.`,
        ],
      }
    : {
        q: `Will my top prize be ${name}?`,
        a: [
          `Each top prize on this banner has a ${percent(RATES.top.headliner)} chance to be ${name}.`,
          `Players call this the ${fiftyFifty()}.`,
          `If you get a ${TREANT} instead, your next top prize here is sure to be ${name}.`,
        ],
      };
  const others: Asked =
    banners > 1
      ? {
          q: "Do my pulls count on the other banners?",
          a: [
            "Yes, every banner adds to the same counter.",
            `After a ${TREANT}, your next top prize on any banner is sure to be that banner's headliner.`,
            "When a banner ends, your counter carries on to the next one.",
          ],
        }
      : {
          q: "What happens when this banner ends?",
          a: [
            "Your counter carries on to the next banner.",
            `If your last top prize was a ${TREANT}, your next top prize there is sure to be that banner's headliner.`,
          ],
        };
  return [
    {
      q: "What is a top prize?",
      a: [
        "A top prize is the rarest kind of prize.",
        `On this banner, a top prize is either ${name} or a ${TREANT} figure.`,
      ],
    },
    ...odds(),
    yours,
    others,
    {
      q: `What about ${EVERGREEN}?`,
      a: [
        `${EVERGREEN} keeps its own counter.`,
        `Pulls in ${EVERGREEN} do not count for banners.`,
        `Banner pulls do not count in ${EVERGREEN} either.`,
      ],
    },
  ];
}

/** In the always-open pool: its top prizes, that it has no 50/50, and that its count is its own, with banners open or not. */
function inEvergreen(banners: number): Asked[] {
  return [
    {
      q: "What is a top prize?",
      a: ["A top prize is the rarest kind of prize.", `In ${EVERGREEN}, every top prize is a ${TREANT} figure.`],
    },
    ...odds(),
    {
      q: `Is there a ${fiftyFifty()} in ${EVERGREEN}?`,
      a: [
        `No, ${EVERGREEN} has no headliner.`,
        `Only banners have a ${fiftyFifty()} between their headliner and a ${TREANT}.`,
      ],
    },
    banners > 0
      ? {
          q: "Do my pulls here count on the banners?",
          a: [`No, ${EVERGREEN} keeps its own counter.`, `Pulls on a banner do not count in ${EVERGREEN} either.`],
        }
      : {
          q: "Will my pulls here count on banners?",
          a: [`No, ${EVERGREEN} keeps its own counter.`, "All banners share a different counter."],
        },
  ];
}

/** The questions and answers for the pool on show (`FaqOf`). */
export const pityFaq = ({ name, banners, owed }: FaqOf): Asked[] =>
  name === null ? inEvergreen(banners) : onBanner(name, banners, owed);
