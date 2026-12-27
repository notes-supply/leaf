import type { FigureSpec } from "./figures.ts";

export const PEOPLE_IDS = [
  "firstlight",
  "caller",
  "lunamoth",
  "fallenangel",
  "nightcoat",
  "longshot",
  "banker",
  "suit",
  "flowers",
  "suspenders",
  "lastlight",
  "paws",
  "oracle",
  "fieldkit",
  "sergeant",
  "violet",
  "redcoat",
  "stripes",
  "sketch",
  "ranger",
  "hamster",
  "cape",
  "star",
  "ribbon",
  "knight",
] as const;
// The first banner's member is known by its banner's id, as the pull game knows the banner; a later one by a title of its own, never the member's name.
export const MEMBER_IDS = ["banner-1", "commodore", ...PEOPLE_IDS] as const;
export type MemberId = (typeof MEMBER_IDS)[number];
export const isMemberId = (v: unknown): v is MemberId => MEMBER_IDS.some((id) => id === v);

export const MEMBERS: Readonly<Partial<Record<MemberId, FigureSpec>>> = {
  "banner-1": {
    name: "A guild member",
    tier: 5,
    kin: "feather",
    calling: "sage",
    extra: [],
    hp: 680,
    attack: 44,
    speed: 0.75,
    range: 4,
    armour: 25,
    ward: 35,
    mana: [50, 80],
    ability: {
      name: "I heard you weren't graiding.",
      shape: "bolt",
      text: "Picks the enemy who has taken the least damage so far, wherever they are, and stuns them for {stun} seconds. If several have taken the same, it picks the one who has dealt the least. One second later, {damage} magic damage to them and to every enemy touching them.",
      n: { stun: [2, 2.5, 3.5], damage: [550, 950, 2200] },
      short: "Stuns enemy with least damage taken {stun}s. 1s later, {damage} magic to them and those touching.",
    },
    quip: "Keeps the guild raid list. Checks it twice.",
  },
};
