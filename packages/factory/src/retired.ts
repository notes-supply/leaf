/**
 * What smog alone was for, gone with it on 2026-12-12: two pieces of research and a track of endless
 * research. A yard kept before then may name them. It still reads.
 *
 * The research is no goal of today's tables, and the yard keeps naming it as it was kept (`Retired`: done, or
 * given folios toward) until the next command that pays the till in (`payIn` in `did.ts`) pays the folios as Coins
 * into the ledger, at what the depot pays for them, rounded up, and lets it go. The payback never passes through
 * the till, so it never takes the till past what a reader reads back (`TILL_MOST`). A Leaf from before this reads the
 * research as it always did.
 *
 * The track's levels are let go as the yard is read, and give back the launches they spent (`launches.ts`).
 */
import type { Wants } from "./content/items.ts";
import type { LaunchKind } from "./content/rockets.ts";

/** The research gone with smog, by id, and the folios each cost. */
export const RETIRED_RESEARCH: Readonly<Record<string, Wants>> = {
  cleanground: { spark: 20_000, brass: 8_000 },
  cleanerground: { star: 30_000, spark: 20_000 },
};

/** The track gone with smog, and the kind of launch its levels spent. */
export const RETIRED_TRACK: { readonly id: string; readonly fed: LaunchKind } = { id: "roots", fed: "heavy" };

/** Whether a goal's id is research gone with smog. */
export const isRetired = (id: unknown): boolean => typeof id === "string" && Object.hasOwn(RETIRED_RESEARCH, id);

/**
 * The research gone with smog a yard still names, not yet paid for: the ids it had done, what it had given toward each
 * other, by thing, and what they are owed, in thousandths of a Coin: the folios at what the depot paid for them as the
 * yard was read.
 */
export interface Retired {
  readonly done: readonly string[];
  readonly got: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly owed: number;
}
/** A yard that names none. */
export const NO_RETIRED: Retired = { done: [], got: {}, owed: 0 };
/** Whether a yard still names any. */
export const anyRetired = (r: Retired): boolean => r.done.length > 0 || Object.keys(r.got).length > 0;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * What a kept yard names of the research gone with smog: each it had done, once, and what it had given toward each
 * other, as whole numbers a kept count holds; owed what its folios are worth (`worth`, in thousandths of a Coin each).
 */
export function retiredOf(raw: Rec, worth: (name: string) => number): Retired {
  const done = [...new Set(Array.isArray(raw.done) ? raw.done.filter(isRetired) : [])].filter(
    (id) => typeof id === "string",
  );
  const kept = isRec(raw.got) ? raw.got : {};
  const got = Object.entries(RETIRED_RESEARCH).flatMap(([id, cost]): [string, Record<string, number>][] => {
    const given: unknown = kept[id];
    if (done.includes(id) || !isRec(given)) return [];
    const counts = Object.keys(cost).flatMap((name): [string, number][] => {
      const n = given[name];
      return typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 1e6 ? [[name, n]] : [];
    });
    return counts.length === 0 ? [] : [[id, Object.fromEntries(counts)]];
  });
  if (done.length === 0 && got.length === 0) return NO_RETIRED;
  const named = { done, got: Object.fromEntries(got) };
  return { ...named, owed: retiredFolios(named).reduce((s, [name, n]) => s + n * worth(name), 0) };
}

/** The folios a yard paid for the research gone with smog: what each it had done cost, and what it gave toward each other. */
export const retiredFolios = (r: Pick<Retired, "done" | "got">): [string, number][] => [
  ...r.done.flatMap((id) =>
    Object.entries(RETIRED_RESEARCH[id] ?? {}).map(([name, n]): [string, number] => [name, n ?? 0]),
  ),
  ...Object.values(r.got).flatMap((given) => Object.entries(given)),
];

/**
 * How many goals a kept yard had told of that are still goals: `told` counts into the goals done in
 * order, and the research gone with smog is not among them.
 */
export function toldKept(done: unknown, told: number): number {
  const before = Array.isArray(done) ? done.slice(0, told) : [];
  return told - before.filter(isRetired).length;
}
