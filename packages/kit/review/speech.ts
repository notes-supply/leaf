/** The two paper speech bubbles, for comparison with a game's dark ones on the same play server. */
const visit = (app: string): unknown[] => [
  ["eval", `(location.href = "/play/${app}/")`],
  ["wait", 3000],
];
const bounds = (selector: string): unknown[] => [
  "eval",
  `({ bubble: "${selector}", box: document.querySelector("${selector}").getBoundingClientRect().toJSON() })`,
];

const size = { w: 1280, h: 800, ratio: 1 };
export const paperBubbles = [
  {
    ...size,
    name: "market",
    what: "A stall keeper speaking",
    acts: [
      ...visit("town"),
      ["eval", "document.querySelector('#arrival .k-btn')?.click()"],
      ["wait", 1000],
      ["eval", "(town.visit('market'), town.skip(6), town.hold(true))"],
      ["wait", 600],
      bounds("#panel .k-say"),
    ],
  },
  {
    ...size,
    name: "raid",
    what: "The first room",
    acts: [
      ...visit("battler"),
      ["eval", "raid.fresh().then(() => { raid.hold(true); return raid.start(11, 0); }).then(() => raid.skip(1.2))"],
      ["wait", 700],
      ["click", "[data-pick='0']"],
      ["eval", "raid.settled()"],
      ["tap", 3, 3],
      ["eval", "raid.settled().then(() => raid.skip(1.6))"],
      ["wait", 500],
      bounds("#nudge .k-say"),
    ],
  },
];
