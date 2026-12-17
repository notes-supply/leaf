/** Country gear belongs to the traveller. A pattern is learned by showing a maker
 * what you found. The samples stay in your field book and can teach several trades. */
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
export const weapons = ["mallet", "hook", "pike", "hammer"] as const;
export const coats = ["canvas", "shell", "silk", "mantle"] as const;
export const boots = ["work", "reed", "spur", "spring"] as const;
export const pieces = [...weapons, ...coats, ...boots] as const;
export type Weapon = (typeof weapons)[number];
export type Coat = (typeof coats)[number];
export type Boots = (typeof boots)[number];
export type Piece = (typeof pieces)[number];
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
  made: Piece[];
  outfit: Outfit;
}
interface Pattern {
  name: string;
  detail: string;
  bench?: Bench;
  rank?: number;
  needs?: Partial<Samples>;
}
export const patterns: Record<Piece, Pattern> = {
  mallet: { name: "Yard mallet", detail: "A broad swing. Hold Strike to keep swinging." },
  hook: {
    name: "Briar hook",
    detail: "Quick cuts. Land three in a row for a deep cut.",
    bench: "garage",
    rank: 1,
    needs: { burr: 1 },
  },
  pike: {
    name: "Lamp pike",
    detail: "A long, narrow thrust. Keep them at the tip.",
    bench: "clock",
    rank: 2,
    needs: { moth: 1 },
  },
  hammer: {
    name: "Bell hammer",
    detail: "A slow blow that interrupts a wind-up.",
    bench: "garage",
    rank: 3,
    needs: { hart: 1, bell: 1 },
  },
  canvas: { name: "Canvas coat", detail: "Room to breathe. Recover stamina quickly." },
  shell: {
    name: "Burr coat",
    detail: "Thick shell. More health, slower recovery.",
    bench: "tailor",
    rank: 1,
    needs: { burr: 2 },
  },
  silk: {
    name: "Lamplighter",
    detail: "A light coat. Less health, faster recovery.",
    bench: "tailor",
    rank: 2,
    needs: { moth: 2 },
  },
  mantle: {
    name: "Warden mantle",
    detail: "Warm brass lining. Health and recovery in balance.",
    bench: "tailor",
    rank: 4,
    needs: { moth: 2, bell: 2 },
  },
  work: { name: "Work boots", detail: "A short, sure step." },
  reed: { name: "Reed shoes", detail: "Slip aside for less stamina.", bench: "tailor", rank: 1, needs: { moth: 1 } },
  spur: { name: "Hart spurs", detail: "A longer dash out of a charge.", bench: "garage", rank: 2, needs: { hart: 1 } },
  spring: {
    name: "Clock springs",
    detail: "Dodge again sooner. Each leap costs more.",
    bench: "clock",
    rank: 3,
    needs: { hart: 2, burr: 2 },
  },
};
export const arms = {
  mallet: { power: 18, reach: 44, arc: 1.27, wind: 170, recover: 360, cost: 17 },
  hook: { power: 12, reach: 38, arc: 1.04, wind: 94, recover: 205, cost: 12 },
  pike: { power: 23, reach: 72, arc: 0.53, wind: 220, recover: 410, cost: 20 },
  hammer: { power: 34, reach: 50, arc: 1.52, wind: 405, recover: 590, cost: 29 },
};
export const lining = {
  canvas: { life: 100, recovery: 26 },
  shell: { life: 134, recovery: 18 },
  silk: { life: 90, recovery: 36 },
  mantle: { life: 120, recovery: 27 },
};
export const stride = {
  work: { distance: 45, cost: 26, cooldown: 920 },
  reed: { distance: 43, cost: 15, cooldown: 820 },
  spur: { distance: 66, cost: 24, cooldown: 980 },
  spring: { distance: 50, cost: 29, cooldown: 540 },
};
export const startingGear = (): FieldBook => ({
  samples: { burr: 0, moth: 0, hart: 0, bell: 0 },
  made: ["mallet", "canvas", "work"],
  outfit: { weapon: "mallet", coat: "canvas", boots: "work" },
});
export const experience = (book: FieldBook) =>
  beasts.reduce((xp, beast) => xp + specimens[beast].xp * book.samples[beast], 0);
export function rankOf(book: FieldBook): number {
  const xp = experience(book);
  return ranks.findLastIndex((r) => xp >= r.xp);
}
export const isWeapon = (p: unknown): p is Weapon => weapons.some((w) => w === p);
export const isCoat = (p: unknown): p is Coat => coats.some((w) => w === p);
export const isBoots = (p: unknown): p is Boots => boots.some((w) => w === p);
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
    !Object.values(outfit).every((p) => made.includes(p))
  )
    return false;
  if (!samples || typeof samples !== "object") return false;
  return beasts.every((b) => {
    const n: unknown = Reflect.get(samples, b);
    return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
  });
}
export function canMake(book: FieldBook, p: Piece): boolean {
  const recipe = patterns[p];
  return (
    !book.made.includes(p) &&
    rankOf(book) >= (recipe.rank ?? 0) &&
    beasts.every((b) => book.samples[b] >= (recipe.needs?.[b] ?? 0))
  );
}
export function makePiece(book: FieldBook, p: Piece, at: Bench): boolean {
  if (patterns[p].bench !== at || !canMake(book, p)) return false;
  book.made.push(p);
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
