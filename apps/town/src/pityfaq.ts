import { type Rarity, RATES } from "@sequoia-leaf/pulls";

import { EVERGREEN, pc, percent } from "./pulls.ts";

export interface Asked {
  readonly q: string;
  readonly a: readonly string[];
}

export interface FaqOf {
  readonly name: string | null;
  readonly banners: number;
  readonly owed: boolean;
}

const TREANT: Rarity = "Treant";

export function nth(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const ends: Readonly<Record<number, string>> = { 1: "st", 2: "nd", 3: "rd" };
  return `${n}${teen ? "th" : (ends[n % 10] ?? "th")}`;
}

export const fiftyFifty = (): string => `${pc(RATES.top.headliner)}/${pc(1 - RATES.top.headliner)}`;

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

export const pityFaq = ({ name, banners, owed }: FaqOf): Asked[] =>
  name === null ? inEvergreen(banners) : onBanner(name, banners, owed);
