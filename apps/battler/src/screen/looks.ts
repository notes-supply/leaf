import {
  BARK,
  CORAL,
  CREAM,
  EARTH,
  GOLD,
  GREEN,
  INK,
  LEAF,
  PAPER,
  SKY,
  STONE,
  WATER,
} from "@sequoia-leaf/kit/palette.ts";
import type { Fight, FightEvent } from "@sequoia-leaf/raid";
import type { Catalog } from "@sequoia-leaf/raid/content/catalog.ts";
import { figureIn, isFigureId, type UnitKind } from "@sequoia-leaf/raid/content/figures.ts";
import type { KinId } from "@sequoia-leaf/raid/content/traits.ts";

export type Body =
  | "rear"
  | "crouch"
  | "rise"
  | "shake"
  | "lean"
  | "puff"
  | "wobble"
  | "stare"
  | "still"
  | "rustle"
  | "dig"
  | "fade"
  | "spin";

export type Thrown =
  | "seed"
  | "pebble"
  | "cone"
  | "beam"
  | "cushion"
  | "tea"
  | "plaster"
  | "drop"
  | "dust"
  | "gust"
  | "spark"
  | "spoon"
  | "runner"
  | "bolt"
  | "cap"
  | "egg"
  | "snowball"
  | "card";

export type MarkId =
  | "spark"
  | "cushion"
  | "dust"
  | "surface"
  | "seed"
  | "pinch"
  | "barrow"
  | "steam"
  | "slime"
  | "split"
  | "bonk"
  | "temper"
  | "skip"
  | "lamplight"
  | "advice"
  | "breath"
  | "splash"
  | "pointedly"
  | "pounce"
  | "plaster"
  | "claws"
  | "fog"
  | "stab"
  | "stomp"
  | "tonic"
  | "sit"
  | "antlers"
  | "bat"
  | "caught"
  | "plain"
  | "sting"
  | "gust"
  | "peck"
  | "squelch"
  | "spores"
  | "runner"
  | "swoop"
  | "crabbier"
  | "roots"
  | "chips"
  | "bites"
  | "hatch"
  | "clack"
  | "nothere"
  | "called"
  | "bank"
  | "lane"
  | "splat"
  | "snowfall"
  | "fanfare"
  | "bubble"
  | "reload"
  | "dead"
  | "bricks"
  | "pip"
  | "rings"
  | "gathered";

export interface Voice {
  readonly n: number;
  readonly wave: OscillatorType;
  readonly two?: number;
  readonly hiss?: number;
  readonly slide?: number;
  readonly vol?: number;
  readonly lands?: Voice;
}

export interface Look {
  readonly wind: number;
  readonly body: Body;
  readonly gather?: readonly string[] | "own";
  readonly leap?: number;
  readonly lunge?: number;
  readonly shot?: Thrown;
  readonly ahead?: Thrown;
  readonly mark: MarkId;
  readonly lands?: Hangs;
  readonly slides?: true;
  readonly cut?: true;
  readonly each?: true;
  readonly gives?: "mana";
  readonly hides?: "pose";
  readonly aimed?: "drum" | "swing";
  readonly bump?: number;
  readonly stop?: number;
}

export type Hangs = "seal" | "shell" | "call" | "bubble";

export const LOOKS: Partial<Record<UnitKind, Look>> = {
  emberkit: { wind: 6, body: "shake", gather: [CORAL, GOLD[1]], ahead: "spark", mark: "spark" },
  mossmote: { wind: 6, body: "puff", gather: [GREEN[4], LEAF], shot: "cushion", mark: "cushion" },
  moth: { wind: 8, body: "shake", gather: [WATER[3], CREAM], shot: "dust", mark: "dust" },
  worm: { wind: 4, body: "dig", leap: 8, mark: "surface" },
  finch: { wind: 6, body: "puff", shot: "seed", mark: "seed" },
  crab7: { wind: 6, body: "rear", lunge: 4, mark: "pinch" },
  barrowgnome: { wind: 8, body: "lean", mark: "barrow" },
  peep: { wind: 6, body: "lean", shot: "cap", mark: "chips" },
  dibs: { wind: 6, body: "puff", mark: "bank" },
  vi: { wind: 4, body: "still", mark: "reload", gives: "mana" },
  kettle: { wind: 8, body: "wobble", gather: [CREAM, STONE[3]], shot: "tea", mark: "steam" },
  slug: { wind: 8, body: "puff", mark: "slime" },
  glorp: { wind: 8, body: "wobble", mark: "split" },
  chickaree: { wind: 6, body: "rear", shot: "cone", mark: "bonk" },
  jay: { wind: 6, body: "shake", mark: "temper" },
  crab12: { wind: 6, body: "lean", shot: "pebble", mark: "skip" },
  lanterngnome: { wind: 8, body: "rear", gather: [GOLD[1], GOLD[2]], shot: "beam", mark: "lamplight" },
  jet: { wind: 4, body: "crouch", leap: 6, mark: "lane", slides: true },
  flop: { wind: 4, body: "wobble", mark: "dead", hides: "pose" },
  leafling: { wind: 8, body: "rear", mark: "advice" },
  cindernewt: { wind: 8, body: "puff", gather: [CORAL, GOLD[1]], mark: "breath" },
  drizzlefrog: { wind: 8, body: "puff", shot: "drop", mark: "splash" },
  rock: { wind: 10, body: "still", mark: "pointedly" },
  bushgnome: { wind: 10, body: "shake", gather: [GREEN[3], GREEN[4]], lunge: 7, mark: "pounce" },
  crab23: { wind: 6, body: "rear", shot: "plaster", mark: "plaster" },
  munch: { wind: 6, body: "rear", lunge: 4, mark: "bites", each: true },
  crab31: { wind: 6, body: "rear", mark: "clack", gives: "mana" },
  larp: { wind: 6, body: "crouch", shot: "snowball", mark: "splat" },
  bhlue: { wind: 6, body: "rise", mark: "bricks" },
  badger: { wind: 8, body: "spin", mark: "claws" },
  fogowl: { wind: 6, body: "fade", leap: 8, mark: "fog" },
  heron: { wind: 8, body: "lean", mark: "stab" },
  crab40: { wind: 8, body: "crouch", mark: "stomp" },
  apothecary: { wind: 6, body: "rear", ahead: "spoon", mark: "tonic" },
  clutch: { wind: 8, body: "lean", mark: "hatch" },
  flurry: { wind: 8, body: "shake", mark: "snowfall" },
  pomp: { wind: 8, body: "lean", gather: [GOLD[1], GOLD[2]], mark: "fanfare", gives: "mana" },
  ace: { wind: 6, body: "lean", shot: "card", mark: "pip" },
  greg: { wind: 12, body: "rise", mark: "sit", bump: 2 },
  whitefox: { wind: 10, body: "rear", gather: [GOLD[1], GOLD[2]], mark: "antlers", bump: 1 },
  hearthcat: { wind: 12, body: "stare", lunge: 6, mark: "bat", bump: 1 },
  seqwawa: { wind: 22, body: "rustle", gather: [GOLD[1], LEAF], mark: "roots", bump: 1 },
  yule: { wind: 12, body: "puff", gather: [WATER[3], CREAM], mark: "bubble", lands: "bubble", bump: 1, stop: 0.12 },
  crab8: { wind: 10, body: "crouch", lunge: 5, mark: "nothere", lands: "shell", cut: true, bump: 1, stop: 0.12 },
  unc: { wind: 24, body: "lean", mark: "rings", each: true, aimed: "drum" },
  "banner-1": {
    wind: 12,
    body: "rear",
    gather: "own",
    mark: "caught",
    lands: "seal",
    bump: 2,
    stop: 0.12,
  },
  commodore: { wind: 12, body: "rear", gather: "own", mark: "called", lands: "call", bump: 2, stop: 0.12 },
  leetanns: { wind: 22, body: "rear", gather: "own", mark: "gathered", aimed: "swing", bump: 2, stop: 0.12 },
  firstlight: { wind: 12, body: "rear", gather: "own", mark: "lamplight", each: true, bump: 2, stop: 0.12 },
  caller: { wind: 12, body: "rear", gather: "own", mark: "fanfare", gives: "mana", bump: 1 },
  lunamoth: { wind: 10, body: "rear", gather: [WATER[3], CREAM], mark: "dust", each: true },
  fallenangel: { wind: 6, body: "crouch", leap: 8, mark: "bites", each: true, bump: 1 },
  nightcoat: { wind: 8, body: "fade", lunge: 5, mark: "nothere", cut: true, bump: 1 },
  longshot: { wind: 8, body: "lean", shot: "bolt", mark: "pip" },
  banker: { wind: 10, body: "rear", gather: [GOLD[1], GOLD[2]], mark: "bank" },
  suit: { wind: 8, body: "still", mark: "pointedly" },
  flowers: { wind: 10, body: "rear", gather: [SKY[2], SKY[4]], mark: "fog" },
  suspenders: { wind: 8, body: "lean", gather: [GOLD[1], CREAM], mark: "lane" },
  lastlight: { wind: 8, body: "lean", gather: "own", lunge: 6, mark: "claws", bump: 1 },
  paws: { wind: 6, body: "crouch", lunge: 4, mark: "claws", each: true },
  oracle: { wind: 6, body: "stare", gather: [SKY[4], CREAM], mark: "advice" },
  fieldkit: { wind: 6, body: "rear", shot: "plaster", mark: "plaster" },
  sergeant: { wind: 6, body: "wobble", gather: [GREEN[3], GREEN[4]], mark: "stomp", bump: 1 },
  violet: { wind: 4, body: "crouch", leap: 6, mark: "lane", slides: true },
  redcoat: { wind: 6, body: "lean", shot: "pebble", mark: "chips", bump: 1 },
  stripes: { wind: 6, body: "rear", mark: "reload", gives: "mana" },
  sketch: { wind: 8, body: "spin", gather: [CREAM, STONE[3]], mark: "rings" },
  ranger: { wind: 8, body: "fade", shot: "cone", mark: "stab", cut: true },
  hamster: { wind: 8, body: "puff", gather: "own", mark: "tonic", bump: 1 },
  cape: { wind: 8, body: "rise", leap: 8, mark: "stomp", bump: 2 },
  star: { wind: 10, body: "rear", gather: [GOLD[2], CREAM], mark: "splat", bump: 1 },
  ribbon: { wind: 8, body: "rear", gather: "own", mark: "steam" },
  knight: { wind: 8, body: "crouch", lunge: 6, mark: "barrow", bump: 1 },
  wasp: { wind: 6, body: "shake", lunge: 5, mark: "sting" },
  puddle: { wind: 6, body: "wobble", mark: "splash" },
  toadstool: { wind: 0, body: "still", mark: "spores" },
  gust: { wind: 8, body: "wobble", gather: [CREAM, WATER[3]], shot: "gust", mark: "gust" },
  magpie: { wind: 6, body: "lean", lunge: 4, mark: "peck" },
  mud: { wind: 8, body: "wobble", mark: "squelch" },
  oldbramble: { wind: 10, body: "shake", ahead: "runner", mark: "runner", bump: 1 },
  hoardmagpie: { wind: 6, body: "lean", leap: 8, mark: "swoop", bump: 2 },
  bigcrab: { wind: 12, body: "rear", lunge: 3, mark: "crabbier", bump: 2 },
};

export const VOICES: Partial<Record<UnitKind, Voice>> = {
  emberkit: { n: 7, wave: "square", hiss: 3000, slide: 1.8, vol: 0.06 },
  mossmote: { n: 12, wave: "sine", two: 7, vol: 0.06 },
  moth: { n: 19, wave: "triangle", hiss: 6000, vol: 0.05 },
  worm: { n: -12, wave: "sine", hiss: 300, slide: 2 },
  finch: { n: 16, wave: "square", two: 5, vol: 0.05 },
  crab7: { n: 10, wave: "square", hiss: 2400, slide: 0.6, vol: 0.06 },
  barrowgnome: { n: -5, wave: "triangle", hiss: 700, slide: 0.6 },
  peep: { n: 24, wave: "square", two: 5, vol: 0.04 },
  dibs: { n: -5, wave: "triangle", two: 0, hiss: 900, vol: 0.05 },
  vi: { n: 27, wave: "square", two: 5, slide: 1.3, vol: 0.04 },
  kettle: { n: 14, wave: "sine", two: 4, hiss: 5000, slide: 1.3, vol: 0.05 },
  slug: { n: -9, wave: "sine", hiss: 600, slide: 0.7 },
  glorp: { n: 0, wave: "sine", two: 12, slide: 1.6 },
  chickaree: { n: 5, wave: "triangle", two: -5 },
  jay: { n: 9, wave: "sawtooth", slide: 1.3, vol: 0.05 },
  crab12: { n: 12, wave: "triangle", two: 7 },
  lanterngnome: { n: 14, wave: "sine", two: 5 },
  jet: { n: 10, wave: "sine", hiss: 4200, slide: 0.6, vol: 0.05 },
  flop: { n: -14, wave: "sine", hiss: 500, slide: 0.6, vol: 0.06 },
  leafling: { n: 7, wave: "triangle", two: 4 },
  cindernewt: { n: -2, wave: "sawtooth", hiss: 1500, slide: 0.8, vol: 0.06 },
  drizzlefrog: { n: 2, wave: "sine", slide: 0.5 },
  rock: { n: -24, wave: "sine", vol: 0.04 },
  bushgnome: { n: 4, wave: "triangle", hiss: 2000 },
  crab23: { n: 9, wave: "triangle", two: 3, vol: 0.06 },
  munch: { n: -4, wave: "square", hiss: 2200, slide: 0.5, vol: 0.06 },
  crab31: { n: 15, wave: "triangle", two: 7, hiss: 3200, vol: 0.06 },
  larp: { n: 2, wave: "triangle", hiss: 2600, slide: 0.8, vol: 0.05 },
  bhlue: { n: 5, wave: "triangle", two: -7, hiss: 900, vol: 0.06 },
  badger: { n: -7, wave: "sawtooth", hiss: 1800, slide: 0.7, vol: 0.06 },
  fogowl: { n: -3, wave: "sine", two: -5, hiss: 900 },
  heron: { n: 17, wave: "sawtooth", slide: 0.5, vol: 0.05 },
  crab40: { n: -10, wave: "triangle", hiss: 400 },
  apothecary: { n: 12, wave: "sine", two: 7, hiss: 4000, vol: 0.06 },
  clutch: { n: -9, wave: "triangle", hiss: 2600, slide: 0.7, vol: 0.06 },
  flurry: { n: 26, wave: "sine", two: -5, hiss: 7000, slide: 0.7, vol: 0.04 },
  pomp: { n: 12, wave: "square", two: 7, slide: 1.06, vol: 0.06 },
  ace: { n: 17, wave: "square", hiss: 6000, slide: 1.2, vol: 0.04 },
  greg: { n: -19, wave: "triangle", hiss: 200, slide: 0.5, vol: 0.14 },
  whitefox: { n: 19, wave: "sine", two: 7, vol: 0.09 },
  hearthcat: { n: 3, wave: "triangle", hiss: 2500, slide: 0.6 },
  seqwawa: { n: -7, wave: "sine", two: 12, hiss: 300, vol: 0.08 },
  yule: {
    n: -2,
    wave: "sine",
    two: 12,
    slide: 1.4,
    vol: 0.06,
    lands: { n: 19, wave: "sine", hiss: 3000, slide: 0.5, vol: 0.09 },
  },
  crab8: { n: -12, wave: "sine", vol: 0.03, lands: { n: 10, wave: "square", hiss: 2400, slide: 0.6, vol: 0.08 } },
  unc: { n: -2, wave: "square", hiss: 1500, vol: 0.06 },
  "banner-1": {
    n: -14,
    wave: "triangle",
    two: -1,
    hiss: 500,
    slide: 0.94,
    vol: 0.1,
    lands: { n: -22, wave: "sine", two: 34, hiss: 260, slide: 0.5, vol: 0.14 },
  },
  commodore: {
    n: 19,
    wave: "triangle",
    two: 12,
    vol: 0.09,
    lands: { n: -10, wave: "triangle", hiss: 900, slide: 0.7, vol: 0.12 },
  },
  leetanns: { n: -9, wave: "triangle", hiss: 1200, slide: 0.6, vol: 0.1 },
  firstlight: { n: -9, wave: "sine", two: 19, hiss: 4000, slide: 1.3, vol: 0.09 },
  caller: { n: 7, wave: "triangle", two: 12, slide: 1.1, vol: 0.08 },
  lunamoth: { n: 16, wave: "sine", two: 7, hiss: 6000, vol: 0.06 },
  fallenangel: { n: -7, wave: "sawtooth", hiss: 2000, slide: 0.5, vol: 0.07 },
  nightcoat: { n: -10, wave: "sine", hiss: 700, slide: 0.7, vol: 0.06 },
  longshot: { n: 12, wave: "square", hiss: 3600, slide: 0.5, vol: 0.05 },
  banker: { n: 19, wave: "triangle", two: 4, vol: 0.06 },
  suit: { n: -17, wave: "sine", vol: 0.06 },
  flowers: { n: -14, wave: "sine", two: 5, hiss: 400, slide: 0.6, vol: 0.08 },
  suspenders: { n: 14, wave: "sawtooth", hiss: 5000, slide: 0.7, vol: 0.05 },
  lastlight: { n: -5, wave: "sawtooth", two: 7, hiss: 1500, slide: 0.6, vol: 0.08 },
  paws: { n: 5, wave: "square", hiss: 2600, slide: 0.7, vol: 0.05 },
  oracle: { n: 9, wave: "sine", two: 7, vol: 0.06 },
  fieldkit: { n: 11, wave: "triangle", two: 5, vol: 0.06 },
  sergeant: { n: -20, wave: "triangle", hiss: 1200, slide: 0.5, vol: 0.1 },
  violet: { n: 15, wave: "square", hiss: 3000, slide: 0.7, vol: 0.04 },
  redcoat: { n: 3, wave: "square", hiss: 2200, slide: 0.6, vol: 0.06 },
  stripes: { n: 17, wave: "triangle", two: 5, slide: 1.2, vol: 0.05 },
  sketch: { n: 2, wave: "triangle", hiss: 1800, vol: 0.06 },
  ranger: { n: 8, wave: "sawtooth", hiss: 3400, slide: 0.6, vol: 0.05 },
  hamster: { n: 10, wave: "sine", two: 4, slide: 1.2, vol: 0.08 },
  cape: { n: -12, wave: "triangle", two: 12, hiss: 500, slide: 0.6, vol: 0.12 },
  star: { n: 22, wave: "sine", hiss: 4500, slide: 0.4, vol: 0.07 },
  ribbon: { n: 13, wave: "sine", two: 7, vol: 0.07 },
  knight: { n: -15, wave: "triangle", hiss: 800, slide: 0.6, vol: 0.09 },
  wasp: { n: 21, wave: "sawtooth", slide: 0.8, vol: 0.04 },
  puddle: { n: 0, wave: "sine", hiss: 1200, slide: 0.6 },
  toadstool: { n: -3, wave: "triangle", hiss: 1000, vol: 0.06 },
  gust: { n: 5, wave: "sine", hiss: 2500, slide: 1.5 },
  magpie: { n: 14, wave: "square", vol: 0.05 },
  mud: { n: -12, wave: "sine", hiss: 400, slide: 0.6 },
  oldbramble: { n: -14, wave: "triangle", hiss: 600 },
  hoardmagpie: { n: 7, wave: "square", two: 12, vol: 0.07 },
  bigcrab: { n: -15, wave: "square", hiss: 1800, slide: 0.6, vol: 0.12 },
};

export function shotLook(
  ev: { readonly what: "attack" | "ability"; readonly card?: unknown },
  kind: UnitKind,
): Thrown | null {
  if (ev.card !== undefined) return "card";
  const look = (ev.what === "ability" ? LOOKS[kind]?.shot : undefined) ?? ATTACK_SHOT[kind]?.shot ?? null;
  return look === "card" ? null : look;
}
export const ATTACK_SHOT: Partial<
  Record<UnitKind, { readonly col: string; readonly trail?: boolean; readonly shot?: Thrown }>
> = {
  mossmote: { col: GREEN[4] },
  moth: { col: WATER[3] },
  finch: { col: EARTH[2] },
  kettle: { col: CREAM },
  chickaree: { col: BARK[4] },
  crab12: { col: STONE[3] },
  lanterngnome: { col: GOLD[2], trail: true },
  leafling: { col: GREEN[3] },
  cindernewt: { col: CORAL, trail: true },
  drizzlefrog: { col: WATER[2] },
  crab23: { col: PAPER[1] },
  peep: { col: CREAM },
  larp: { col: CREAM, shot: "snowball" },
  flurry: { col: WATER[3] },
  pomp: { col: GOLD[2], trail: true },
  yule: { col: WATER[3] },
  vi: { col: GOLD[1] },
  crab31: { col: STONE[3] },
  heron: { col: CREAM, trail: true },
  ace: { col: CREAM },
  unc: { col: BARK[3] },
  apothecary: { col: SKY[4] },
  "banner-1": { col: "own", trail: true, shot: "bolt" },
  commodore: { col: "own", trail: true, shot: "bolt" },
  firstlight: { col: "own", trail: true, shot: "bolt" },
  caller: { col: "own", trail: true, shot: "bolt" },
  lunamoth: { col: "own", trail: true, shot: "bolt" },
  longshot: { col: "own", trail: true, shot: "bolt" },
  suspenders: { col: "own", trail: true, shot: "bolt" },
  redcoat: { col: "own", trail: true, shot: "bolt" },
  flowers: { col: "own", trail: true, shot: "bolt" },
  stripes: { col: "own", trail: true, shot: "bolt" },
  sketch: { col: "own", trail: true, shot: "bolt" },
  oracle: { col: "own", trail: true, shot: "bolt" },
  fieldkit: { col: "own", trail: true, shot: "bolt" },
  ranger: { col: "own", trail: true, shot: "bolt" },
  star: { col: "own", trail: true, shot: "bolt" },
  ribbon: { col: "own", trail: true, shot: "bolt" },
  toadstool: { col: SKY[4] },
  gust: { col: CREAM, trail: true },
};

export interface Puff {
  readonly cols: readonly string[];
  readonly drift: "up" | "down" | "out";
}
const KIN_PUFF: Readonly<Record<KinId, Puff>> = {
  ember: { cols: [STONE[2], STONE[3], CORAL], drift: "up" },
  moss: { cols: [GREEN[3], GREEN[4]], drift: "down" },
  mist: { cols: [WATER[3], CREAM], drift: "up" },
  burrow: { cols: [EARTH[1], EARTH[2]], drift: "out" },
  feather: { cols: [PAPER[2], CREAM], drift: "down" },
  crab: { cols: ["#b0483a", PAPER[1]], drift: "out" },
  gnome: { cols: [SKY[4], PAPER[1]], drift: "out" },
  graid: { cols: [GOLD[1], GOLD[2], CREAM], drift: "up" },
  grooter: { cols: [CREAM, PAPER[1], GREEN[3]], drift: "out" },
  huddle: { cols: [CREAM, WATER[3]], drift: "down" },
  canopy: { cols: [CORAL, BARK[2], GREEN[3]], drift: "down" },
  lhz: { cols: ["#6fb0e8", GOLD[1]], drift: "out" },
  noler: { cols: [GOLD[2], CREAM, WATER[3]], drift: "up" },
};
const SHELL: Puff = KIN_PUFF.crab;
const LEAVES: Puff = { cols: [BARK[3], GREEN[3]], drift: "down" };
const PUFFS: Partial<Record<UnitKind, Puff>> = {
  rock: { cols: [STONE[1], STONE[2]], drift: "out" },
  bramble: LEAVES,
  sprout: LEAVES,
  oldbramble: LEAVES,
  wasp: { cols: [GOLD[1], INK], drift: "out" },
  puddle: { cols: [WATER[2], WATER[3]], drift: "out" },
  toadstool: { cols: [SKY[4], CREAM], drift: "up" },
  gust: { cols: [CREAM, WATER[3]], drift: "up" },
  magpie: { cols: [INK, PAPER[2]], drift: "down" },
  hoardmagpie: { cols: [INK, PAPER[2]], drift: "down" },
  mud: KIN_PUFF.burrow,
  crab: SHELL,
  bigcrab: SHELL,
  uncounted: SHELL,
  biguncounted: SHELL,
  glorplet: KIN_PUFF.mist,
  hatchling: KIN_PUFF.grooter,
  clutch: { cols: [BARK[2], BARK[4], CREAM], drift: "out" },
  unc: { cols: [INK, CREAM, CORAL], drift: "down" },
};
export const puffOf = (cat: Catalog, kind: UnitKind): Puff =>
  PUFFS[kind] ?? (isFigureId(kind) ? KIN_PUFF[figureIn(cat, kind).kin] : { cols: [PAPER[1], EARTH[2]], drift: "out" });

export const AIMED = {
  drum: { catch: 12, dread: 8, after: 10 },
  swing: { catch: 10, dread: 8, after: 10 },
} as const;

export const SWING_LEAD = 4;
export const THROW_LEAD = 3;

export function leadOf(ev: FightEvent, f: Fight): number {
  if (ev.t === "swing") return SWING_LEAD;
  if (ev.t === "shot") return ev.what === "attack" ? THROW_LEAD : 0;
  if (ev.t === "cast") {
    const look = LOOKS[ev.kind];
    return look ? look.wind + (look.leap ?? 0) : 0;
  }
  if (ev.t === "leap" && ev.why === "ability") {
    const kind = f.units[ev.id]?.kind;
    return (kind && LOOKS[kind]?.leap) || 0;
  }
  return 0;
}
