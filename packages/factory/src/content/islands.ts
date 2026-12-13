/** Three flights to an island. The one-letter marks are permanent in saves, independent of the order on a card. */
export const SKY_LOTS = [
  {
    name: "Lookout",
    coins: 1_000_000,
    launches: 1,
    choices: [
      { id: "observatory", mark: "o", name: "Observatory" },
      { id: "beacon", mark: "b", name: "Beacon" },
      { id: "windmill", mark: "w", name: "Windmill" },
    ],
  },
  {
    name: "Garden",
    coins: 4_000_000,
    launches: 5,
    choices: [
      { id: "redwood", mark: "r", name: "Redwood" },
      { id: "glasshouse", mark: "g", name: "Glasshouse" },
      { id: "orchard", mark: "p", name: "Orchard" },
    ],
  },
  {
    name: "Skyfarer",
    coins: 15_000_000,
    launches: 12,
    choices: [
      { id: "whale", mark: "h", name: "Sky whale" },
      { id: "airship", mark: "a", name: "Airship" },
      { id: "moth", mark: "m", name: "Moon moth" },
    ],
  },
] as const;

/** Island N costs N times the first in Coins, up to here. The rocket cost stays put. */
export const LAST_SKY_PRICE = 10;

export type SkyChoice = (typeof SKY_LOTS)[number]["choices"][number];
