import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { root } from "./graph.ts";

// Phrases a player never reads (docs/game-text.md). Exact phrases only: a check that guesses at style is worse than none.
const BANNED = ["everyone sees it", "that's for good", "here before the country opened", "you were here"] as const;

// Lines still shipped that an open rewrite cuts. Each entry fails once its phrase is gone, so the list only shrinks.
const WAITING: readonly (readonly [file: string, phrase: string])[] = [
  ["apps/works/src/country/card.ts", "everyone sees it"],
  ["apps/works/src/country/card.ts", "you were here"],
  ["apps/works/src/country/card.ts", "here before the country opened"],
];

// What ships to players: every page's and package's source and page HTML, not tests, review tools or demos.
const SHIPPED = ["{apps,packages}/*/src/**/*.ts", "apps/*/index.html"];

const code = new Bun.Transpiler({ loader: "ts", deadCodeElimination: false });

/** TypeScript with its comments and types dropped; a macro import is read as a plain import, which is not run. */
const strings = (ts: string): string =>
  code.transformSync(ts.replaceAll(/\bwith\s*\{\s*type:\s*["']macro["']\s*\}/g, ""));

/** A file's text a player can read: TypeScript's strings and code, HTML without its comments. */
const readable = (path: string, text: string): string =>
  (path.endsWith(".html") ? text.replaceAll(/<!--[\s\S]*?-->/g, "") : strings(text)).toLowerCase().replaceAll("’", "'");

const shipped = (): string[] =>
  SHIPPED.flatMap((p) => Array.from(new Bun.Glob(p).scanSync({ cwd: root })))
    .filter((f) => !f.endsWith(".test.ts") && !f.includes("node_modules/"))
    .toSorted();

const found = (): string[] =>
  shipped().flatMap((f) => {
    const text = readable(f, readFileSync(join(root, f), "utf8"));
    return BANNED.filter((b) => text.includes(b)).map((b) => `${f}: ${b}`);
  });

describe("the game's words", () => {
  const all = found();
  const waiting = WAITING.map(([f, b]) => `${f}: ${b}`);
  test("no line a player reads has a banned phrase", () => {
    expect(all.filter((f) => !waiting.includes(f))).toEqual([]);
  });
  test("every line waiting on a rewrite is still there", () => {
    expect(waiting.filter((w) => !all.includes(w))).toEqual([]);
  });
  test("reads strings and leaves comments", () => {
    const ts = readable(
      "a.ts",
      '// Everyone sees it\nexport const a = "That’s for good";\nexport const b = `You were here ${a}`;',
    );
    expect(BANNED.filter((b) => ts.includes(b))).toEqual(["that's for good", "you were here"]);
    expect(readable("a.html", "<!-- everyone sees it --><p>Hi</p>")).not.toContain("everyone");
  });
});
