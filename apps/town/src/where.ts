import { away } from "@sequoia-leaf/core";
import type { CampOwner, Place } from "@sequoia-leaf/kit/presence.ts";
import type { Stand } from "@sequoia-leaf/town/map/rows.ts";

export interface InRoom {
  id: string;
  name: string;
  rank: string | null;
}

export interface Here {
  id: string;
  name: string;
  rank: string | null;
  at: Place;
  camp: CampOwner | null;
  live: boolean | null;
  since: number | null;
  acted: number | null;
}

export interface Gone {
  id: string;
  name: string;
  rank: string | null;
  at: Place;
  camp: CampOwner | null;
  seen: number;
}

interface Someone {
  id: string;
  name: string;
  rank: string | null;
}

export type Where =
  | (Someone & { state: "live"; at: "town"; camp: null; since: number | null; acted: number | null })
  | (Someone & {
      state: "listed";
      at: Place;
      camp: CampOwner | null;
      live: boolean | null;
      since: number | null;
      acted: number | null;
    })
  | (Someone & { state: "gone"; at: Place; camp: CampOwner | null; seen: number; stays: boolean });

export const inGame = (w: Where): w is Extract<Where, { state: "live" | "listed" }> => w.state !== "gone";

export const awaySince = (last: number | null, now: number): boolean => last !== null && away(last, now);

export function awayFor(w: Extract<Where, { state: "live" | "listed" }>, now: number): number | null {
  const last = w.acted ?? w.since;
  if (last === null) return null;
  const unheard = w.state === "listed" && (w.at === "town" || w.at === "camp") && w.live === false;
  return unheard || awaySince(last, now) ? Math.max(0, now - last) : null;
}

export function whereabouts(o: {
  me: string;
  room: readonly InRoom[] | null;
  present: readonly Here[];
  resting: readonly Gone[];
  gone: readonly Gone[];
  ranks?: ReadonlyMap<string, string>;
  stirred?: ReadonlyMap<string, number>;
}): ReadonlyMap<string, Where> {
  const out = new Map<string, Where>();
  const listed = new Map(o.present.map((p) => [p.id, p]));
  const actedOf = (id: string): number | null => {
    const leaf = listed.get(id)?.acted ?? null;
    const seen = o.stirred?.get(id) ?? null;
    return leaf === null ? seen : seen === null ? leaf : Math.max(leaf, seen);
  };
  const put = (w: Where): void => {
    if (w.id === o.me || out.has(w.id)) return;
    const rank = w.rank ?? o.ranks?.get(w.id) ?? null;
    out.set(w.id, w.state === "gone" ? { ...w, rank } : { ...w, rank, acted: actedOf(w.id) });
  };

  const left = [
    ...o.resting.map((p) => ({ ...p, stays: true })),
    ...o.gone.map((p) => ({ ...p, stays: false })),
  ].toSorted((a, b) => b.seen - a.seen || (a.id < b.id ? -1 : 1));
  const gone = new Set(left.map((p) => p.id));
  for (const m of o.room ?? []) {
    const leaf = listed.get(m.id);
    if (leaf === undefined ? gone.has(m.id) : leaf.at !== "town") continue;
    const since = leaf?.since ?? null;
    put({ state: "live", id: m.id, name: m.name, rank: m.rank, at: "town", camp: null, since, acted: null });
  }
  for (const p of o.present) put({ state: "listed", ...p });
  for (const p of left) put({ state: "gone", ...p });
  return out;
}

export function atCamps(all: ReadonlyMap<string, Where>, mine: string | null): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  const add = (owner: string): void => void out.set(owner, (out.get(owner) ?? 0) + 1);
  for (const w of all.values()) if (inGame(w) && w.at === "camp" && w.camp !== null) add(w.camp.id);
  if (mine !== null) add(mine);
  return out;
}

export const isStand = (at: Place): at is Stand => at === "works" || at === "table" || at === "grove";

export const standing = (
  all: ReadonlyMap<string, Where>,
  most: number,
): (Extract<Where, { state: "listed" }> & { at: Stand })[] =>
  [...all.values()]
    .flatMap((w) => {
      if (w.state !== "listed") return [];
      const { at } = w;
      return isStand(at) ? [{ ...w, at }] : [];
    })
    .slice(0, most);

export const resters = (
  all: ReadonlyMap<string, Where>,
  most: number,
): (Extract<Where, { state: "gone" }> & { at: "town" | Stand })[] =>
  [...all.values()]
    .flatMap((w) => {
      if (w.state !== "gone") return [];
      const { at } = w;
      return at === "town" || isStand(at) ? [{ ...w, at }] : [];
    })
    .slice(0, most);
