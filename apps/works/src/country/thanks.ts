import { isRecord } from "@sequoia-leaf/kit/net.ts";

export interface Plaque {
  readonly name: string;
  readonly text: string;
  /** The site its member holds now, if any. */
  readonly site: number | null;
}
export interface Thanks {
  readonly title: string;
  readonly from: string;
  readonly plaques: readonly Plaque[];
}

export function readThanks(v: unknown): Thanks | null {
  if (!isRecord(v) || typeof v.title !== "string" || typeof v.from !== "string" || !Array.isArray(v.plaques))
    return null;
  const plaques: Plaque[] = [];
  for (const p of v.plaques) {
    if (
      !isRecord(p) ||
      typeof p.name !== "string" ||
      typeof p.text !== "string" ||
      (p.site !== undefined &&
        p.site !== null &&
        (typeof p.site !== "number" || !Number.isSafeInteger(p.site) || p.site < 0))
    )
      return null;
    plaques.push({ name: p.name, text: p.text, site: p.site ?? null });
  }
  return { title: v.title, from: v.from, plaques };
}
