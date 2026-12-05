import { describe, expect, test } from "bun:test";

import { RATES } from "@sequoia-leaf/pulls";

import { type Asked, nth, pityFaq } from "./pityfaq.ts";
import { EVERGREEN, pc, percent } from "./pulls.ts";

/** Each question with its answer as one paragraph, as the page shows them. */
const shown = (asked: readonly Asked[]): [string, string][] => asked.map(({ q, a }) => [q, a.join(" ")]);

// Every number below is read from `RATES`, as the page reads it: a change of the rates changes the words.
const { chance, rampAfter, certainAt, headliner } = RATES.top;
const fifty = `${pc(headliner)}/${pc(1 - headliner)}`;
const ODDS: [string, string][] = [
  [
    "How likely is a top prize?",
    `Each pull has a ${percent(chance)} chance to give a top prize. From your ${nth(rampAfter + 1)} pull after your last top prize, the chance goes up with every pull.`,
  ],
  [
    "When am I sure to get one?",
    `Your ${nth(certainAt)} pull after your last top prize is always a top prize. The Top prize counter shows how many pulls you have made since your last top prize. Players call this count your pity.`,
  ],
];
const WHAT = (where: string): [string, string] => [
  "What is a top prize?",
  `A top prize is the rarest kind of prize. ${where}`,
];
const FIFTY: [string, string] = [
  "Will my top prize be GaztheCat?",
  `Each top prize on this banner has a ${percent(headliner)} chance to be GaztheCat. Players call this the ${fifty}. If you get a Treant instead, your next top prize here is sure to be GaztheCat.`,
];
/** The always-open pool's questions, the last of them (`count`) as its count goes with the banners'. */
const evergreen = (count: [string, string]): [string, string][] => [
  WHAT(`In ${EVERGREEN}, every top prize is a Treant figure.`),
  ...ODDS,
  [
    `Is there a ${fifty} in ${EVERGREEN}?`,
    `No, ${EVERGREEN} has no headliner. Only banners have a ${fifty} between their headliner and a Treant.`,
  ],
  count,
];
const EVERGREEN_APART: [string, string] = [
  `What about ${EVERGREEN}?`,
  `${EVERGREEN} keeps its own counter. Pulls in ${EVERGREEN} do not count for banners. Banner pulls do not count in ${EVERGREEN} either.`,
];

describe("the questions behind the ? beside the count", () => {
  test("on a banner, the only one open: its headliner by name, the odds, and that its count carries on when it ends", () => {
    expect(shown(pityFaq({ name: "GaztheCat", banners: 1, owed: false }))).toEqual([
      WHAT("On this banner, a top prize is either GaztheCat or a Treant figure."),
      ...ODDS,
      FIFTY,
      [
        "What happens when this banner ends?",
        "Your counter carries on to the next banner. If your last top prize was a Treant, your next top prize there is sure to be that banner's headliner.",
      ],
      EVERGREEN_APART,
    ]);
  });

  test("on a banner among several: every banner adds to one count, and a Treant's promise is kept on any of them", () => {
    expect(shown(pityFaq({ name: "GaztheCat", banners: 4, owed: false }))).toEqual([
      WHAT("On this banner, a top prize is either GaztheCat or a Treant figure."),
      ...ODDS,
      FIFTY,
      [
        "Do my pulls count on the other banners?",
        "Yes, every banner adds to the same counter. After a Treant, your next top prize on any banner is sure to be that banner's headliner. When a banner ends, your counter carries on to the next one.",
      ],
      EVERGREEN_APART,
    ]);
  });

  test("after a lost 50/50, says the next top prize here is the headliner, and why", () => {
    const asked = shown(pityFaq({ name: "GaztheCat", banners: 4, owed: true }));
    expect(asked[3]).toEqual([
      "Will my top prize be GaztheCat?",
      "Yes, your next top prize on this banner is sure to be GaztheCat. That is because your last top prize was a Treant.",
    ]);
    // Everything else is as before the 50/50 was lost.
    const before = shown(pityFaq({ name: "GaztheCat", banners: 4, owed: false }));
    expect(asked.toSpliced(3, 1)).toEqual(before.toSpliced(3, 1));
  });

  test("in the always-open pool: every top prize a Treant, no 50/50, and its own count, with banners open or not", () => {
    expect(shown(pityFaq({ name: null, banners: 2, owed: false }))).toEqual(
      evergreen([
        "Do my pulls here count on the banners?",
        `No, ${EVERGREEN} keeps its own counter. Pulls on a banner do not count in ${EVERGREEN} either.`,
      ]),
    );
    expect(shown(pityFaq({ name: null, banners: 0, owed: false }))).toEqual(
      evergreen([
        "Will my pulls here count on banners?",
        `No, ${EVERGREEN} keeps its own counter. All banners share a different counter.`,
      ]),
    );
    // Owed or not, the always-open pool never names a headliner.
    expect(pityFaq({ name: null, banners: 1, owed: true })).toEqual(pityFaq({ name: null, banners: 1, owed: false }));
  });

  const every = [true, false].flatMap((owed) =>
    [0, 1, 4].flatMap((banners) => [
      pityFaq({ name: "GaztheCat", banners: Math.max(1, banners), owed }),
      pityFaq({ name: null, banners, owed }),
    ]),
  );

  test("each says a few things plainly: four to six questions, one to three short sentences each, no semicolon or dash", () => {
    for (const faq of every) {
      expect(faq.length).toBeGreaterThanOrEqual(4);
      expect(faq.length).toBeLessThanOrEqual(6);
      for (const { q, a } of faq) {
        expect(q).toEndWith("?");
        expect(a.length).toBeGreaterThanOrEqual(1);
        expect(a.length).toBeLessThanOrEqual(3);
        for (const said of [q, ...a]) {
          expect(said).not.toMatch(/[;\-‐-―−]/);
          expect(said.split(" ").length).toBeLessThanOrEqual(25);
        }
        for (const sentence of a) expect(sentence).toMatch(/^[A-Z].*\.$/);
      }
    }
  });

  test("every number in them is one of RATES': none is typed", () => {
    const fromRates = new Set([pc(chance), String(rampAfter + 1), String(certainAt), pc(headliner), pc(1 - headliner)]);
    for (const faq of every)
      for (const { q, a } of faq)
        for (const [n] of [q, ...a].join(" ").matchAll(/\d+(?:\.\d+)?/g)) expect(fromRates).toContain(n);
  });
});

test("a place in a row: 1st, 2nd, 3rd, then th, and 11th to 13th", () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 66, 80, 101, 111, 112, 113].map(nth)).toEqual([
    "1st",
    "2nd",
    "3rd",
    "4th",
    "11th",
    "12th",
    "13th",
    "21st",
    "22nd",
    "23rd",
    "66th",
    "80th",
    "101st",
    "111th",
    "112th",
    "113th",
  ]);
});
