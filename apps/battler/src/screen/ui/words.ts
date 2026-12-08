import { type Catalog, isCalling, isKin, type TraitId, traitNumber } from "@sequoia-leaf/raid";

const SORTS = { kin: "Origin", calling: "Class", own: "Its own" } as const;
export const sortWord = (t: TraitId): string => SORTS[isKin(t) ? "kin" : isCalling(t) ? "calling" : "own"];

export const fedLine = (cat: Catalog, fed: number): string =>
  `Fed: +${fed}% health (${traitNumber(cat, "greg", "most", 1)}% at most)`;
