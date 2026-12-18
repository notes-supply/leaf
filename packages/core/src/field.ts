/** The yard makes the equipment. The traveller keeps it, the samples and the makers' advice. */
export const beasts = ["burr", "moth", "hart", "bell"] as const;
export type Beast = (typeof beasts)[number];
export const specimens = {
  burr: { name: "Burrback", sample: "Burr shell", xp: 8 },
  moth: { name: "Lamp moth", sample: "Lamp silk", xp: 12 },
  hart: { name: "Copper hart", sample: "Copper tine", xp: 18 },
  bell: { name: "Bellwether", sample: "Bell heart", xp: 34 },
} as const;
export const ranks = [
  { title: "Rambler", xp: 0 },
  { title: "Scout", xp: 8 },
  { title: "Tracker", xp: 32 },
  { title: "Ranger", xp: 75 },
  { title: "Warden", xp: 150 },
] as const;
export const weapons = [
  "mallet",
  "sling",
  "hook",
  "bow",
  "blunderbuss",
  "pike",
  "pistol",
  "rifle",
  "hammer",
  "arc",
  "pitchgun",
  "prism",
  "plasma",
  "rail",
  "nova",
  "sabre",
] as const;
export const coats = [
  "canvas",
  "shell",
  "glaze",
  "silk",
  "mantle",
  "mesh",
  "oilskin",
  "mirror",
  "flight",
  "plate",
  "halo",
] as const;
export const boots = [
  "work",
  "reed",
  "clogs",
  "skates",
  "spring",
  "spur",
  "grips",
  "skip",
  "jets",
  "piston",
  "phase",
] as const;
// Street inputs address a piece by position. New designs go at the end.
export const pieces = [
  "mallet",
  "hook",
  "pike",
  "hammer",
  "canvas",
  "shell",
  "silk",
  "mantle",
  "work",
  "reed",
  "spur",
  "spring",
  "sling",
  "bow",
  "blunderbuss",
  "pistol",
  "rifle",
  "arc",
  "pitchgun",
  "prism",
  "plasma",
  "rail",
  "nova",
  "sabre",
  "glaze",
  "mesh",
  "oilskin",
  "mirror",
  "flight",
  "plate",
  "halo",
  "clogs",
  "skates",
  "grips",
  "skip",
  "jets",
  "piston",
  "phase",
] as const;
export type Piece = (typeof pieces)[number];
export type Weapon = (typeof weapons)[number] | "hands";
export type Coat = (typeof coats)[number] | "shirt";
export type Boots = (typeof boots)[number] | "shoes";
export const products = [...pieces, "buggy"] as const;
export type Product = (typeof products)[number];
export type GearName = `field${Product}`;
export const gearName = (id: Product): GearName => `field${id}`;
/** The same typed names index goods, recipes and the belt art. */
export function gearTable<T>(of: (id: Product) => T): Record<GearName, T> {
  const values: Partial<Record<GearName, T>> = {};
  for (const id of products) values[gearName(id)] = of(id);
  return values as Record<GearName, T>;
}
export interface Outfit {
  weapon: Weapon;
  coat: Coat;
  boots: Boots;
}
export type Slot = keyof Outfit;
export type Bench = "tailor" | "clock" | "garage";
export const makers = { tailor: "Ida at Thimble", clock: "Bram at Small Hours", garage: "Winnie at West Gate Garage" };
export type Samples = Record<Beast, number>;
export interface FieldBook {
  samples: Samples;
  notes?: number;
  made: Piece[];
  outfit: Outfit;
}
/** One lesson per maker and species. Multiple patterns can benefit from one visit. */
export const lessonBit = (at: Bench, sample: Beast): number =>
  1 << (4 * (at === "tailor" ? 0 : at === "clock" ? 1 : 2) + beasts.indexOf(sample));
export const hasLesson = (notes: number, p: Product): boolean =>
  !!(notes & lessonBit(patterns[p].bench, patterns[p].sample));
export function showSample(book: FieldBook, at: Bench, sample: Beast): boolean {
  const bit = lessonBit(at, sample);
  if (
    !book.samples[sample] ||
    (book.notes ?? 0) & bit ||
    !products.some((p) => patterns[p].bench === at && patterns[p].sample === sample)
  )
    return false;
  book.notes = (book.notes ?? 0) | bit;
  return true;
}
interface Pattern {
  name: string;
  detail: string;
  tier: number;
  bench: Bench;
  sample: Beast;
}
function pattern(tier: number, bench: Bench, sample: Beast, name: string, detail: string): Pattern {
  return { tier, bench, sample, name, detail };
}
export const patterns: Record<Product, Pattern> = {
  mallet: pattern(
    0,
    "garage",
    "burr",
    "Yard mallet",
    "Sweep an arc in front of you. A solid blow for very little metal.",
  ),
  sling: pattern(0, "clock", "burr", "Stone sling", "A snappy shot from a leather cup. Keep moving between throws."),
  hook: pattern(1, "garage", "hart", "Briar hook", "Quick cuts. Land three in a row to tear through a shell."),
  bow: pattern(1, "clock", "hart", "Yew bow", "Draw, release, slip away. An arrow carries across a clearing."),
  blunderbuss: pattern(
    2,
    "garage",
    "bell",
    "Twin bore",
    "Two short barrels throw five pellets. Close the gap to land more than one.",
  ),
  pike: pattern(3, "clock", "hart", "Lamp pike", "A long, narrow thrust. Keep them at the tip."),
  pistol: pattern(3, "garage", "bell", "Spark pistol", "A short brass sidearm. Low kick and quick follow-up shots."),
  rifle: pattern(
    4,
    "clock",
    "burr",
    "Watch rifle",
    "A long sight and a long breath. Line up two targets with a single shot.",
  ),
  hammer: pattern(5, "garage", "bell", "Bell hammer", "A heavy blow interrupts a wind-up. Time it to break a charge."),
  arc: pattern(5, "clock", "moth", "Arc carbine", "A copper dart leaps to a second target. Aim for a pair."),
  pitchgun: pattern(6, "garage", "burr", "Cinder gun", "Pitch bursts in a ring on impact or at the end of its flight."),
  prism: pattern(
    7,
    "clock",
    "hart",
    "Prism repeater",
    "Three splinters of starlight leave the barrel a beat apart. Lead a moving target.",
  ),
  plasma: pattern(
    8,
    "garage",
    "bell",
    "Plasma driver",
    "A slow ball of plasma cuts through the whole pack and blooms on the far side.",
  ),
  rail: pattern(
    9,
    "clock",
    "bell",
    "Rail lance",
    "A tungsten streak through three targets. Holds its line even through a charge.",
  ),
  nova: pattern(
    10,
    "garage",
    "bell",
    "Orbit launcher",
    "A pair of guided stars peel apart, then turn towards their quarry.",
  ),
  sabre: pattern(10, "clock", "bell", "Phase sabre", "A broad arc of light. Every third cut releases a wave."),
  canvas: pattern(0, "tailor", "burr", "Canvas coat", "A sturdy first coat, with room to breathe."),
  shell: pattern(1, "tailor", "burr", "Burr coat", "Thick wood scales. More health, slower recovery."),
  glaze: pattern(2, "tailor", "burr", "Glaze jacket", "Overlapping ceramic discs spread a blow."),
  silk: pattern(3, "tailor", "moth", "Lamplighter", "Light sleeves give up protection to recover stamina quickly."),
  mantle: pattern(4, "tailor", "bell", "Warden mantle", "Warm brass lining. Health and recovery in balance."),
  mesh: pattern(5, "tailor", "hart", "Copper mesh", "Coiled wire gives the hem extra weight."),
  oilskin: pattern(6, "tailor", "moth", "Oilskin", "Resin seals the seams without weighing you down."),
  mirror: pattern(7, "tailor", "bell", "Mirror cloak", "Star crystal stitched into the collar catches the light."),
  flight: pattern(8, "tailor", "moth", "Flight suit", "A pressure shell with a slow, steady recovery."),
  plate: pattern(
    9,
    "tailor",
    "burr",
    "Forge plate",
    "The heaviest protection in the Works. Give yourself time to breathe.",
  ),
  halo: pattern(10, "tailor", "bell", "Halo suit", "A powered lining for long exchanges."),
  work: pattern(0, "tailor", "hart", "Work boots", "A short, sure step."),
  reed: pattern(1, "tailor", "hart", "Reed shoes", "Slip aside for very little stamina."),
  clogs: pattern(2, "tailor", "hart", "Barge clogs", "Take a single long stride over a patch of trouble."),
  skates: pattern(3, "clock", "burr", "Lantern skates", "A quick pair of short steps between swings."),
  spring: pattern(4, "clock", "hart", "Clock springs", "Dodge again sooner. Each leap costs more."),
  spur: pattern(5, "garage", "hart", "Hart spurs", "A long dash out of a charge."),
  grips: pattern(6, "tailor", "burr", "Road grips", "A light tread with an easy recovery."),
  skip: pattern(7, "tailor", "hart", "Signal steps", "A crystal heel kicks you well clear."),
  jets: pattern(8, "garage", "moth", "Jet boots", "A long burst of thrust. Keep enough breath for landing."),
  piston: pattern(9, "tailor", "bell", "Piston greaves", "A quick push from two tempered steel pistons."),
  phase: pattern(10, "tailor", "moth", "Phase treads", "Slip past a charge, then step back into reach."),
  buggy: pattern(
    7,
    "garage",
    "bell",
    "Ridge buggy",
    "Fit the motor at West Gate Garage, pick a paint and park where you like.",
  ),
};

export type Flight =
  "stone" | "arrow" | "pellet" | "round" | "rifle" | "arc" | "ember" | "prism" | "plasma" | "rail" | "nova" | "wave";
export interface Shot {
  readonly style: Flight;
  /** Art pixels per second and collision radius. */
  readonly speed: number;
  readonly radius: number;
  readonly count?: number;
  readonly spread?: number;
  readonly interval?: number;
  readonly hits?: number;
  readonly jump?: number;
  readonly burst?: number;
  readonly turn?: number;
  readonly every?: number;
  /** A wave released by a melee weapon travels further than its blade. */
  readonly distance?: number;
}
export interface Arm {
  readonly power: number;
  readonly reach: number;
  readonly arc: number;
  readonly wind: number;
  readonly recover: number;
  readonly cost: number;
  readonly shot?: Shot;
}
export const arms: Record<Weapon, Arm> = {
  hands: { power: 9, reach: 30, arc: 1.04, wind: 124, recover: 325, cost: 12 },
  mallet: { power: 18, reach: 44, arc: 1.27, wind: 170, recover: 360, cost: 17 },
  sling: {
    power: 15,
    reach: 150,
    arc: 0,
    wind: 145,
    recover: 332,
    cost: 13,
    shot: { style: "stone", speed: 252, radius: 4 },
  },
  hook: { power: 12, reach: 38, arc: 1.04, wind: 94, recover: 205, cost: 12 },
  bow: {
    power: 27,
    reach: 231,
    arc: 0,
    wind: 305,
    recover: 420,
    cost: 21,
    shot: { style: "arrow", speed: 335, radius: 3 },
  },
  blunderbuss: {
    power: 7,
    reach: 124,
    arc: 0,
    wind: 240,
    recover: 690,
    cost: 25,
    shot: { style: "pellet", speed: 342, radius: 3, count: 5, spread: 0.54 },
  },
  pike: { power: 23, reach: 72, arc: 0.53, wind: 220, recover: 410, cost: 20 },
  pistol: {
    power: 14,
    reach: 177,
    arc: 0,
    wind: 85,
    recover: 245,
    cost: 11,
    shot: { style: "round", speed: 440, radius: 3 },
  },
  rifle: {
    power: 40,
    reach: 298,
    arc: 0,
    wind: 436,
    recover: 648,
    cost: 29,
    shot: { style: "rifle", speed: 605, radius: 3, hits: 2 },
  },
  hammer: { power: 34, reach: 50, arc: 1.52, wind: 405, recover: 590, cost: 29 },
  arc: {
    power: 20,
    reach: 193,
    arc: 0,
    wind: 163,
    recover: 337,
    cost: 17,
    shot: { style: "arc", speed: 354, radius: 4, jump: 85 },
  },
  pitchgun: {
    power: 32,
    reach: 173,
    arc: 0,
    wind: 295,
    recover: 603,
    cost: 26,
    shot: { style: "ember", speed: 186, radius: 5, burst: 41 },
  },
  prism: {
    power: 12,
    reach: 235,
    arc: 0,
    wind: 136,
    recover: 626,
    cost: 23,
    shot: { style: "prism", speed: 428, radius: 3, count: 3, interval: 86 },
  },
  plasma: {
    power: 31,
    reach: 205,
    arc: 0,
    wind: 340,
    recover: 671,
    cost: 28,
    shot: { style: "plasma", speed: 164, radius: 9, burst: 52, hits: 3 },
  },
  rail: {
    power: 55,
    reach: 346,
    arc: 0,
    wind: 517,
    recover: 721,
    cost: 32,
    shot: { style: "rail", speed: 842, radius: 4, hits: 3 },
  },
  nova: {
    power: 22,
    reach: 263,
    arc: 0,
    wind: 260,
    recover: 730,
    cost: 26,
    shot: { style: "nova", speed: 226, radius: 5, count: 2, spread: 0.86, turn: 3.85, burst: 31 },
  },
  sabre: {
    power: 22,
    reach: 58,
    arc: 1.42,
    wind: 138,
    recover: 313,
    cost: 16,
    shot: { style: "wave", speed: 284, radius: 10, every: 3, distance: 187, hits: 3 },
  },
};
export const lining = {
  shirt: { life: 90, recovery: 22 },
  canvas: { life: 100, recovery: 26 },
  shell: { life: 134, recovery: 18 },
  glaze: { life: 118, recovery: 24 },
  silk: { life: 90, recovery: 36 },
  mantle: { life: 120, recovery: 27 },
  mesh: { life: 144, recovery: 22 },
  oilskin: { life: 116, recovery: 33 },
  mirror: { life: 132, recovery: 30 },
  flight: { life: 155, recovery: 23 },
  plate: { life: 176, recovery: 19 },
  halo: { life: 148, recovery: 37 },
};
export const stride = {
  shoes: { distance: 37, cost: 28, cooldown: 1060 },
  work: { distance: 45, cost: 26, cooldown: 920 },
  reed: { distance: 43, cost: 15, cooldown: 820 },
  clogs: { distance: 54, cost: 22, cooldown: 860 },
  skates: { distance: 40, cost: 18, cooldown: 638 },
  spring: { distance: 50, cost: 29, cooldown: 540 },
  spur: { distance: 66, cost: 24, cooldown: 980 },
  grips: { distance: 48, cost: 14, cooldown: 760 },
  skip: { distance: 61, cost: 21, cooldown: 702 },
  jets: { distance: 81, cost: 29, cooldown: 950 },
  piston: { distance: 53, cost: 19, cooldown: 499 },
  phase: { distance: 72, cost: 19, cooldown: 603 },
};
export const startingGear = (): FieldBook => ({
  samples: { burr: 0, moth: 0, hart: 0, bell: 0 },
  made: [],
  outfit: { weapon: "hands", coat: "shirt", boots: "shoes" },
});
export const experience = (book: FieldBook) =>
  beasts.reduce((xp, beast) => xp + specimens[beast].xp * book.samples[beast], 0);
export function rankOf(book: FieldBook): number {
  const xp = experience(book);
  return ranks.findLastIndex((r) => xp >= r.xp);
}
export const isWeapon = (p: unknown): p is Weapon => p === "hands" || weapons.some((w) => w === p);
export const isCoat = (p: unknown): p is Coat => p === "shirt" || coats.some((w) => w === p);
export const isBoots = (p: unknown): p is Boots => p === "shoes" || boots.some((w) => w === p);
export const isPiece = (p: unknown): p is Piece => pieces.some((w) => w === p);
export const slotOf = (p: Piece): Slot => (isWeapon(p) ? "weapon" : isCoat(p) ? "coat" : "boots");
export function isOutfit(v: unknown): v is Outfit {
  return (
    !!v &&
    typeof v === "object" &&
    "weapon" in v &&
    isWeapon(v.weapon) &&
    "coat" in v &&
    isCoat(v.coat) &&
    "boots" in v &&
    isBoots(v.boots)
  );
}
export function isBook(v: unknown): v is FieldBook {
  if (!v || typeof v !== "object" || !("samples" in v) || !("made" in v) || !("outfit" in v)) return false;
  const { samples, made, outfit } = v;
  if (
    !isOutfit(outfit) ||
    !Array.isArray(made) ||
    !made.every(isPiece) ||
    !Object.values(outfit).every((p) => !isPiece(p) || made.includes(p)) ||
    ("notes" in v && (typeof v.notes !== "number" || !Number.isInteger(v.notes) || v.notes < 0 || v.notes >= 4096))
  )
    return false;
  if (!samples || typeof samples !== "object") return false;
  return beasts.every((b) => {
    const n: unknown = Reflect.get(samples, b);
    return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
  });
}
/** Grant each manufactured item once. A first piece goes straight on an empty slot. */
export function collectPiece(book: FieldBook, piece: Piece): boolean {
  if (book.made.includes(piece)) return false;
  book.made.push(piece);
  if (!isPiece(book.outfit[slotOf(piece)])) wearPiece(book, piece);
  return true;
}
export function wearPiece(book: FieldBook, p: Piece): boolean {
  if (!book.made.includes(p)) return false;
  if (isWeapon(p)) book.outfit.weapon = p;
  else if (isCoat(p)) book.outfit.coat = p;
  else book.outfit.boots = p;
  return true;
}
/** Mastery helps on a hunt. Duels always use the weapon's base damage. */
export function hitPower(book: FieldBook, chain: number, againstPlayer: boolean): number {
  const weapon = book.outfit.weapon;
  const base = arms[weapon].power + (weapon === "hook" && chain === 3 ? 10 : 0);
  return base + (againstPlayer ? 0 : 2 * rankOf(book));
}

/** One shared clock in milliseconds. Reach and movement are measured in art pixels. */
export const fighting = {
  grace: 2200,
  invite: 12000,
  inviteReach: 90,
  sparReach: 202,
  ready: 1750,
  spar: 90000,
  roll: 220,
  dodgeRecovery: 240,
  recover: 440,
  respite: 5300,
  heal: 8,
  chain: 940,
  stagger: 1050,
  regather: 6500,
  return: 18000,
  help: 12500,
  preview: 720,
  reward: 4400,
};
export const quarry = {
  burr: { life: 66, pace: 44, reach: 57, wind: 790, travel: 210, radius: 17, recover: 1280, power: 18 },
  moth: { life: 91, pace: 39, reach: 114, wind: 1060, travel: 0, radius: 36, recover: 1000, power: 21 },
  hart: { life: 142, pace: 63, reach: 108, wind: 680, travel: 240, radius: 19, recover: 1110, power: 32 },
  bell: { life: 216, pace: 49, reach: 76, wind: 1010, travel: 0, radius: 63, recover: 1570, power: 25 },
};
