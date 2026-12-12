import type { Note } from "./notes.ts";

export const MOST = 25;
const FROM = Date.UTC(2026, 10, 28);
const PLAIN_FROM = Date.UTC(2026, 11, 1, 23, 0);
export const JARGON = /\b(?:way in|far mouth|as at a)\b/i;

const heldFrom = (n: Note, since: number): boolean => n.at === "TBD" || Date.parse(n.at) >= since;

export const sentences = (line: string): string[] => line.split(/(?<=[.!?])\s+/).filter((s) => s.length > 0);

const words = (s: string): number => s.split(/\s+/).filter((w) => w.length > 0).length;

const morePoints = (n: Note): string[] => (n.more ?? []).flatMap((p) => p.points);

export function tooLong(notes: readonly Note[]): string[] {
  return notes.flatMap((n) => {
    const texts: string[] = [];
    if (heldFrom(n, FROM)) texts.push(...n.lines);
    if (heldFrom(n, PLAIN_FROM)) texts.push(...morePoints(n));
    return texts.flatMap(sentences).flatMap((s) => (words(s) > MOST ? [`${n.id}: ${s}`] : []));
  });
}

export function opaqueWording(notes: readonly Note[]): string[] {
  return notes
    .filter((n) => heldFrom(n, PLAIN_FROM))
    .flatMap((n) =>
      [n.title, ...n.lines, ...morePoints(n)].flatMap((line) => (JARGON.test(line) ? [`${n.id}: ${line}`] : [])),
    );
}
