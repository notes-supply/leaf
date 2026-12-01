/**
 * News reads in plain, direct English: every sentence of a note's `lines` is 25 words or fewer
 * (from 28 November 2026), and from 1 December 2026 23:00 UTC onward the same limit holds for
 * `more` points as well, without opaque internal terms like "way in" or "far mouth".
 */
import { describe, expect, test } from "bun:test";

import { type Note, NOTES } from "./notes.ts";

/** The most words a sentence of a note may have. */
const MOST = 25;
/** The first day the `lines` word limit holds for. */
const FROM = Date.UTC(2026, 10, 28);
/** When the `more` word limit and plain-wording check take effect. */
const PLAIN_FROM = Date.UTC(2026, 11, 1, 23, 0);
/** Internal/archaic phrasing that players found confusing in patch notes. */
const JARGON = /\b(?:way in|far mouth|as at a)\b/i;

/** Whether a date-gated rule holds for a note: dated on or after `since`, or not dated yet. */
const heldFrom = (n: Note, since: number): boolean => n.at === "TBD" || Date.parse(n.at) >= since;

/** The sentences of a line: each ends at a full stop, a question mark or an exclamation mark. */
const sentences = (line: string): string[] => line.split(/(?<=[.!?])\s+/).filter((s) => s.length > 0);

/** How many words a sentence has. */
const words = (s: string): number => s.split(/\s+/).filter((w) => w.length > 0).length;

/** Every text string inside a note's `more` sections. */
const morePoints = (n: Note): string[] => (n.more ?? []).flatMap((p) => p.points);

/** Every sentence of the notes the rule holds for that has too many words, with its note's id. */
function tooLong(notes: readonly Note[]): string[] {
  return notes.flatMap((n) => {
    const texts: string[] = [];
    if (heldFrom(n, FROM)) texts.push(...n.lines);
    if (heldFrom(n, PLAIN_FROM)) texts.push(...morePoints(n));
    return texts.flatMap(sentences).flatMap((s) => (words(s) > MOST ? [`${n.id}: ${s}`] : []));
  });
}

/** Every line or bullet in recent notes that slips into confusing internal phrasing. */
function opaqueWording(notes: readonly Note[]): string[] {
  return notes
    .filter((n) => heldFrom(n, PLAIN_FROM))
    .flatMap((n) =>
      [n.title, ...n.lines, ...morePoints(n)].flatMap((line) => (JARGON.test(line) ? [`${n.id}: ${line}`] : [])),
    );
}

describe("News", () => {
  test("every sentence of a note's lines (and recent full notes) is 25 words or fewer", () => {
    expect(tooLong(NOTES)).toEqual([]);
  });

  test("recent notes avoid confusing internal phrasing", () => {
    expect(opaqueWording(NOTES)).toEqual([]);
  });

  test("the rule catches a long sentence in a new note, and lets an older note be", () => {
    const long = `${"word ".repeat(MOST).trim()} more.`;
    const of = (at: string): Note => ({ id: at, at, title: "t", lines: [`Short one. ${long}`] });
    expect(tooLong([of("TBD"), of("2027-01-01T00:00Z"), of("2026-11-28T00:00Z"), of("2026-11-27T23:59Z")])).toEqual([
      `TBD: ${long}`,
      `2027-01-01T00:00Z: ${long}`,
      `2026-11-28T00:00Z: ${long}`,
    ]);
    const longMore: Note = {
      id: "new-more",
      at: "2026-12-02T00:00Z",
      title: "t",
      lines: ["Short."],
      more: [{ head: "Details", points: [long] }],
    };
    expect(tooLong([longMore])).toEqual([`new-more: ${long}`]);
    expect(
      opaqueWording([
        { id: "jargon", at: "2026-12-02T00:00Z", title: "t", lines: ["Turn a tunnel's far mouth left."] },
        { id: "old", at: "2026-11-29T00:00Z", title: "t", lines: ["Turn a tunnel's far mouth left."] },
      ]),
    ).toEqual(["jargon: Turn a tunnel's far mouth left."]);
  });
});
