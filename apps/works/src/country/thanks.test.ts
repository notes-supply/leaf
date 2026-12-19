import { expect, test } from "bun:test";

import { readThanks, sheets, type Thanks } from "./thanks.ts";

const title = "The notice on the green";
const board: Thanks = {
  title,
  from: "The night watch",
  plaques: [
    { name: "Dandelion", text: "A first line.\r\n\nAnother one.  A last one. ", site: null },
    { name: "Bluebell", text: "Longer than a line. ".repeat(30), site: 0 },
    { name: "Rose", text: "e\u0301".repeat(300), site: 218 },
    { name: "Olive", text: "👩‍🏭".repeat(120), site: null },
  ],
};
test("preserve every line and the order of the sign, including after resizing", () => {
  for (const width of [19, 26, 34, 41]) {
    for (const height of [3, 5, 8, 11]) {
      const letter = board.plaques.flatMap((_, i) => sheets(board, i, height, (s) => s.length <= width));
      expect(letter.every((p) => p.length > 0 && p.length <= height)).toBeTrue();
      const lines = letter.flat();
      const read = (kind: string) =>
        lines
          .filter((l) => l.kind === kind)
          .map((l) => l.words)
          .join("");
      expect(read("title")).toBe(title);
      expect(read("name")).toBe(board.plaques.map((p) => p.name).join(""));
      expect(read("text")).toBe(board.plaques.map((p) => p.text).join(""));
      expect(read("from")).toBe(board.from);
      expect(lines.at(-1)?.kind).toBe("from");
      expect(
        lines.every((l) => !l.words.startsWith("\u0301") && !l.words.startsWith("‍") && !l.words.endsWith("‍")),
      ).toBeTrue();
      expect(lines.every((l) => l.words.trimEnd().length <= width)).toBeTrue();
    }
  }
});
test("a full line wraps on the space, keeping the separator on the first row and deliberate indents intact", () => {
  const text = "Twine ropes and hooks.\n  Signed in red.";
  const letters = sheets({ ...board, plaques: [{ name: "Iris", text, site: null }] }, 0, 3, (s) => s.length <= 11);
  const rows = letters
    .flat()
    .filter((l) => l.kind === "text")
    .map((l) => l.words);
  expect(rows).toEqual(["Twine ropes ", "and hooks.\n", "  Signed in ", "red."]);
  expect(rows.join("")).toBe(text);
});
test("a full board keeps all long inscriptions and both ends of a signed letter", () => {
  const full = {
    title: "T".repeat(60),
    from: "S".repeat(120),
    plaques: Array.from({ length: 40 }, (_, i) => ({
      name: String(i).padStart(32, "A"),
      text: "W".repeat(600),
      site: i,
    })),
  };
  const verified = readThanks(full);
  expect(verified).toEqual(full);
  const pages = full.plaques.flatMap((_, i) => sheets(full, i, 4, (s) => s.length <= 23));
  expect(
    pages
      .flat()
      .map((r) => r.words)
      .join(""),
  ).toBe(full.title + full.plaques.map((p) => p.name + p.text).join("") + full.from);
});
test("a malformed plaque never turns a signed letter into a partial one", () => {
  expect(readThanks({ ...board, plaques: [board.plaques[0], null, board.plaques[1]] })).toBeNull();
  expect(readThanks({ ...board, plaques: [{ name: "A", text: "B", site: 1.5 }] })).toBeNull();
  expect(readThanks(board)).toEqual(board);
});
