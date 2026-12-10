import { describe, expect, test } from "bun:test";

import { MOST, opaqueWording, tooLong } from "./notes-words.ts";
import { type Note, NOTES } from "./notes.ts";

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
