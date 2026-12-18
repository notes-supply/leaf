/** The traveller keeps what the yard makes. Kills never substitute for a design. */
import { type Beast, beasts, type Bench, benches, samplesOf, specimens, teachers } from "@sequoia-leaf/core/field.ts";

import {
  arms,
  dressed,
  isOutfit,
  isPiece,
  type Outfit,
  patterns,
  type Piece,
  type Product,
  products,
  slotOf,
  unarmed,
} from "./content/gear/index.ts";

export * from "@sequoia-leaf/core/field.ts";
export * from "./content/gear/index.ts";
export const ranks = [
  { title: "Rambler", xp: 0 },
  { title: "Scout", xp: 8 },
  { title: "Tracker", xp: 32 },
  { title: "Ranger", xp: 75 },
  { title: "Warden", xp: 150 },
] as const;

export type Samples = Record<Beast, number>;
export interface FieldBook {
  samples: Samples;
  notes?: string[];
  made: Piece[];
  outfit: Outfit;
}
/** One lesson per maker and species. Multiple patterns can benefit from one visit. */
export const lessonKey = (at: Bench, sample: Beast) => at + "/" + sample;
export function canTeach(at: Bench, p: Product): boolean {
  const pattern = patterns[p];
  return pattern.bench === at || !!teachers[at].materials?.some((key) => Object.hasOwn(pattern.make.from, key));
}
/** Equivalent advice from two workshops never stacks. Keep both visits in the journal. */
export function learnedFrom(notes: readonly string[] | undefined, p: Product): Bench | undefined {
  return notes?.length
    ? benches.find(({ id }) => canTeach(id, p) && notes.includes(lessonKey(id, patterns[p].sample)))?.id
    : undefined;
}
export const hasLesson = (notes: readonly string[] | undefined, p: Product): boolean =>
  learnedFrom(notes, p) !== undefined;
export function showSample(book: FieldBook, at: Bench, sample: Beast): boolean {
  const key = lessonKey(at, sample);
  if (
    !book.samples[sample] ||
    book.notes?.includes(key) ||
    !products.some((p) => canTeach(at, p) && patterns[p].sample === sample)
  )
    return false;
  (book.notes ??= []).push(key);
  return true;
}

export const startingGear = (): FieldBook => ({
  samples: samplesOf(() => 0),
  made: [],
  outfit: unarmed(),
});
export const experience = (book: FieldBook) =>
  beasts.reduce((xp, beast) => xp + specimens[beast].xp * book.samples[beast], 0);
export function rankOf(book: FieldBook): number {
  const xp = experience(book);
  return ranks.findLastIndex((r) => xp >= r.xp);
}

export function isBook(v: unknown): v is FieldBook {
  if (!v || typeof v !== "object" || !("samples" in v) || !("made" in v) || !("outfit" in v)) return false;
  const { samples, made, outfit } = v;
  if (
    !isOutfit(outfit) ||
    !Array.isArray(made) ||
    !made.every(isPiece) ||
    !Object.values(outfit).every((p) => !isPiece(p) || made.includes(p)) ||
    ("notes" in v && (!Array.isArray(v.notes) || !v.notes.every((n) => typeof n === "string")))
  )
    return false;
  if (!samples || typeof samples !== "object") return false;
  return beasts.every((b) => {
    const n: unknown = Reflect.get(samples, b);
    return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
  });
}
/** Only fill in absent entries. Bad counts or lost ownership must not turn a
 * real traveller into a blank one on their next visit. */
export function readBook(raw: unknown): FieldBook | null {
  if (!raw || typeof raw !== "object" || !("samples" in raw) || !("outfit" in raw)) return null;
  const { samples, outfit } = raw;
  if (
    !samples ||
    typeof samples !== "object" ||
    Array.isArray(samples) ||
    !outfit ||
    typeof outfit !== "object" ||
    Array.isArray(outfit)
  )
    return null;
  const defaults = startingGear();
  const next = { ...raw, samples: { ...defaults.samples, ...samples }, outfit: { ...defaults.outfit, ...outfit } };
  return isBook(next) ? next : null;
}
/** Grant each manufactured item once. A first piece goes straight on an empty slot. */
export function collectPiece(book: FieldBook, piece: Piece, equip = true): boolean {
  if (book.made.includes(piece)) return false;
  book.made.push(piece);
  if (equip && !isPiece(book.outfit[slotOf(piece)])) wearPiece(book, piece);
  return true;
}
export function wearPiece(book: FieldBook, p: Piece): boolean {
  if (!book.made.includes(p)) return false;

  book.outfit = { ...book.outfit, [slotOf(p)]: p };
  return true;
}
/** Mastery helps on a hunt. Duels always use the weapon's base damage. */
export function hitPower(book: FieldBook, chain: number, againstPlayer: boolean): number {
  const weapon = arms[dressed(book.outfit).attack];
  const base = weapon.power + (chain === 3 ? (weapon.third ?? 0) : 0);
  return base + (againstPlayer ? 0 : 2 * rankOf(book));
}
