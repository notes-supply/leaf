/**
 * What smog alone was for, gone with it on 2026-12-12: two pieces of research and a track of endless
 * research. A yard kept before then may name them. It still reads: each is let go, and what was paid
 * for it comes back by the ways that already pay back. A piece of research done, or given folios
 * toward, pays those folios into the till at what the depot pays for them, as a lowered price does
 * (`applyGot` in `orders.ts`; `codec.ts` reads it). The track's levels give back the launches they
 * spent (`launches.ts`).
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

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * The folios a kept yard paid for the research gone with smog: what each it has done cost, and what
 * each it has not was given (`got`), as whole numbers no larger than a kept count holds.
 */
export function retiredFolios(raw: Rec): [string, number][] {
  const done = new Set(Array.isArray(raw.done) ? raw.done.filter(isRetired) : []);
  const got = isRec(raw.got) ? raw.got : {};
  return Object.entries(RETIRED_RESEARCH).flatMap(([id, cost]) => {
    const paid: unknown = done.has(id) ? cost : got[id];
    if (!isRec(paid)) return [];
    return Object.keys(cost).flatMap((name): [string, number][] => {
      const n = paid[name];
      return typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 1e6 ? [[name, n]] : [];
    });
  });
}

/**
 * How many goals a kept yard had told of that are still goals: `told` counts into the goals done in
 * order, and the research gone with smog is let go from among them.
 */
export function toldKept(done: unknown, told: number): number {
  const before = Array.isArray(done) ? done.slice(0, told) : [];
  return told - before.filter(isRetired).length;
}
