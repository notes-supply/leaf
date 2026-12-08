import type { FigureId, Stars, TroubleId } from "./figures.ts";

export const ECONOMY = {
  resolve: 20,
  lossBase: 2,
  lossMost: 7,
  startAcorns: 2,
  roomAcorns: 4,
  winAcorns: 1,
  interestPer: 10,
  interestMost: 5,
  streakAcorns: [0, 0, 0, 1, 1, 2],
  stall: 5,
  bench: 9,
  rustle: 2,
  freeRustles: 1,
  xpCost: 4,
  xpBought: 4,
  xpRoom: 2,
  levelXp: [2, 2, 6, 10, 18, 28, 40],
  starters: 3,
  componentsWon: 3,
  componentsLost: 2,
  boonRooms: [1, 4, 9],
  boonOptions: 3,
  boonRedraws: 1,
} as const;

export const MAX_LEVEL = ECONOMY.levelXp.length + 1;

export const VERSUS = {
  health: 100,
  perEnemy: 1,
  least: 1,
  stages: [
    { stage: 1, from: 0, damage: 0 },
    { stage: 2, from: 5, damage: 2 },
    { stage: 3, from: 10, damage: 6 },
    { stage: 4, from: 15, damage: 7 },
    { stage: 5, from: 20, damage: 10 },
    { stage: 6, from: 25, damage: 12 },
    { stage: 7, from: 30, damage: 17 },
    { stage: 8, from: 35, damage: 150 },
  ],
} as const;
export const versusStage = (room: number): (typeof VERSUS.stages)[number] =>
  VERSUS.stages.findLast((s) => s.from <= room) ?? VERSUS.stages[0];
export const mostResolve = (versus: boolean): number => (versus ? VERSUS.health : ECONOMY.resolve);

export const STALL_ODDS: readonly (readonly [number, number, number, number, number])[] = [
  [100, 0, 0, 0, 0],
  [80, 20, 0, 0, 0],
  [65, 30, 5, 0, 0],
  [50, 33, 15, 2, 0],
  [35, 35, 22, 8, 0],
  [24, 32, 28, 14, 2],
  [17, 26, 31, 21, 5],
  [12, 20, 30, 28, 10],
];

export const LEVELS = { most: 6, boost: 3 } as const;
export const levelBoost = (level: number): number => level * LEVELS.boost;

export const sellPrice = (tier: number, stars: Stars): number =>
  stars === 1 ? tier : stars === 2 ? tier * 3 - 1 : tier * 9 - 2;
export const worth = (tier: number, stars: Stars): number => tier * (stars === 1 ? 1 : stars === 2 ? 3 : 9);

export const FIGHT = {
  hz: 20,
  walk: 6,
  cast: 6,
  flight: 2,
  dash: 2,
  mendUnder: 85,
  crowdWait: 20,
  manaAttack: 10,
  manaHit: 10,
  hard: 50,
  dusk: 30,
  duskGrows: 3,
  cap: 45,
  drawMost: 2,
  drawLeast: -1,
  giftMost: 50,
  giftOver: 2,
} as const;

export type RoomKind = "trouble" | "spar" | "boss";
export type Muster = readonly [kind: TroubleId, stars: Stars, col: number, row: number, fromTrail?: number];
export interface Plan {
  readonly name: string;
  readonly party: readonly Muster[];
}
export interface SparStrength {
  readonly level: number;
  readonly spent: number;
  readonly components: number;
  readonly anyStars?: boolean;
}
export interface RoomSpec {
  readonly kind: RoomKind;
  readonly wing: 1 | 2 | 3;
  readonly plans: readonly Plan[];
  readonly spar: SparStrength | null;
}

const trouble = (wing: 1 | 2 | 3, ...plans: Plan[]): RoomSpec => ({ kind: "trouble", wing, plans, spar: null });
const boss = (wing: 1 | 2 | 3, ...plans: Plan[]): RoomSpec => ({ kind: "boss", wing, plans, spar: null });
const spar = (wing: 1 | 2 | 3, level: number, spent: number, components: number): RoomSpec => ({
  kind: "spar",
  wing,
  plans: [],
  spar: { level, spent, components },
});

export const ROOMS: readonly RoomSpec[] = [
  trouble(
    1,
    {
      name: "A few gnats",
      party: [
        ["gnat", 1, 2, 0],
        ["gnat", 1, 4, 0],
      ],
    },
    {
      name: "Gnats, in no particular order",
      party: [
        ["gnat", 1, 3, 0],
        ["gnat", 1, 5, 1],
      ],
    },
  ),
  trouble(
    1,
    {
      name: "Gnats in the brambles",
      party: [
        ["bramble", 1, 3, 0],
        ["gnat", 1, 2, 0],
        ["gnat", 1, 4, 0],
        ["gnat", 1, 3, 1],
        ["gnat", 1, 2, 2, 2],
      ],
    },
    {
      name: "Wasps over a puddle",
      party: [
        ["puddle", 1, 3, 0],
        ["wasp", 1, 2, 1],
        ["gnat", 1, 4, 0],
        ["gnat", 1, 5, 1, 2],
      ],
    },
  ),
  spar(1, 3, 5, 0),
  spar(1, 3, 8, 1),
  boss(1, {
    name: "Snag",
    party: [
      ["oldbramble", 1, 3, 0],
      ["bramble", 1, 1, 0],
      ["bramble", 1, 5, 0],
      ["toadstool", 1, 3, 2],
      ["wasp", 1, 5, 1],
      ["toadstool", 1, 1, 2, 1],
      ["wasp", 1, 1, 1, 2],
    ],
  }),

  spar(2, 4, 17, 1),
  trouble(
    2,
    {
      name: "A toadstool ring",
      party: [
        ["puddle", 2, 3, 0],
        ["bramble", 2, 1, 0],
        ["bramble", 2, 5, 0],
        ["toadstool", 2, 2, 2],
        ["toadstool", 2, 4, 2],
        ["wasp", 2, 3, 1],
        ["wasp", 2, 0, 1],
        ["toadstool", 2, 3, 3, 1],
        ["wasp", 2, 6, 1, 2],
      ],
    },
    {
      name: "A stiff wind",
      party: [
        ["mud", 2, 3, 0],
        ["bramble", 2, 2, 0],
        ["wasp", 2, 5, 0],
        ["gust", 2, 1, 2],
        ["gust", 2, 5, 2],
        ["magpie", 2, 3, 2],
        ["gust", 2, 3, 3, 1],
        ["magpie", 2, 0, 1, 2],
      ],
    },
  ),
  spar(2, 5, 25, 2),
  spar(2, 5, 30, 3),
  boss(2, {
    name: "Swipe",
    party: [
      ["hoardmagpie", 1, 3, 1],
      ["mud", 1, 2, 0],
      ["mud", 1, 4, 0],
      ["magpie", 2, 0, 1],
      ["magpie", 2, 6, 1],
      ["gust", 2, 3, 3],
      ["gust", 2, 1, 3, 1],
      ["gust", 2, 5, 3, 2],
    ],
  }),

  spar(3, 6, 40, 4),
  spar(3, 6, 47, 4),
  trouble(
    3,
    {
      name: "Crabs in the mud",
      party: [
        ["mud", 3, 3, 0],
        ["crab", 3, 2, 0],
        ["crab", 2, 4, 0],
        ["crab", 2, 1, 1],
        ["crab", 2, 5, 1],
        ["toadstool", 3, 3, 2],
        ["gust", 2, 1, 3],
        ["gust", 2, 5, 3],
        ["wasp", 2, 0, 1],
        ["wasp", 2, 6, 1],
        ["wasp", 3, 3, 3, 1],
        ["crab", 3, 3, 1, 2],
      ],
    },
    {
      name: "Everything at once",
      party: [
        ["mud", 3, 2, 0],
        ["puddle", 3, 4, 0],
        ["bramble", 3, 3, 0],
        ["wasp", 3, 1, 1],
        ["wasp", 2, 5, 1],
        ["magpie", 2, 0, 2],
        ["toadstool", 3, 3, 2],
        ["gust", 2, 4, 3],
        ["magpie", 2, 6, 2, 1],
        ["wasp", 3, 2, 3, 2],
      ],
    },
  ),
  spar(3, 7, 62, 5),
  boss(3, {
    name: "The Crab Nobody Counted",
    party: [
      ["bigcrab", 1, 3, 0],
      ["crab", 3, 1, 0],
      ["crab", 3, 5, 0],
      ["crab", 2, 2, 1],
      ["crab", 2, 4, 1],
      ["toadstool", 3, 3, 2],
      ["wasp", 3, 0, 1],
      ["wasp", 3, 6, 1],
      ["gust", 3, 3, 3, 1],
      ["crab", 3, 1, 2, 2],
      ["crab", 3, 5, 2, 2],
    ],
  }),
];
export const ROOM_COUNT = ROOMS.length;
export const MOST_ROOMS = Number.MAX_SAFE_INTEGER;
export const BOSS_ROOMS: readonly number[] = ROOMS.flatMap((room, i) => (room.kind === "boss" ? [i] : []));

export interface Trail {
  readonly name: string;
  readonly text: string;
  readonly trouble: number;
  readonly boss: number;
  readonly spent: number;
  readonly components: number;
  readonly pays: number;
}
export const TRAILS: readonly Trail[] = [
  {
    name: "The Easy Way",
    text: "The path everybody takes. The forest is only a little cross.",
    trouble: 100,
    boss: 100,
    spent: 100,
    components: 0,
    pays: 100,
  },
  {
    name: "The Brambly Way",
    text: "Shorter on the map. More of everything on the ground, and regulars at the table who have done this before.",
    trouble: 100,
    boss: 104,
    spent: 118,
    components: 1,
    pays: 125,
  },
  {
    name: "The Long Way Round",
    text: "Nobody remembers why it is called that. Everything out here has had practice.",
    trouble: 102,
    boss: 107,
    spent: 130,
    components: 2,
    pays: 150,
  },
];
export const TRAIL_COUNT = TRAILS.length;

export const REGULARS = [
  { name: "Greg", kind: "greg" },
  { name: "Vesta", kind: "hearthcat" },
  { name: "Hodge", kind: "barrowgnome" },
  { name: "Crab #7", kind: "crab7" },
  { name: "Orphion", kind: "whitefox" },
  { name: "Moth", kind: "moth" },
] as const satisfies readonly { name: string; kind: FigureId }[];

export const HANDLES: readonly string[] = REGULARS.map((r) => r.name);

// Old names a stored party may still be signed or titled with, and what each is called now.
const RENAMED: Readonly<Record<string, string>> = {
  "Old Bramble": "Snag",
  "The Magpie With The Hoard": "Swipe",
  "the Hearth Cat": "Vesta",
  "a Barrow Gnome": "Hodge",
  "a Moth": "Moth",
  Nipper: "Crab #7",
  Skip: "Crab #12",
  Fuss: "Crab #23",
  Barge: "Crab #40",
  Miscount: "Crab #??",
  "Big Miscount": "Big Crab #??",
  Zero: "The Crab Nobody Counted",
};
export const nowCalled = (name: string): string => RENAMED[name] ?? name;

export const regularOf = (party: { readonly who: string; readonly by?: string }): (typeof REGULARS)[number] | null =>
  party.by === undefined ? (REGULARS.find((r) => r.name === nowCalled(party.who)) ?? null) : null;
