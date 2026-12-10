import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { isRefused, rulesModules } from "@sequoia-leaf/core";

import type { Command } from "./game.ts";
import { NUMBERS } from "./numbers.ts";
import { ctxAt, GAME, MINUTE, T0 } from "./testkit.ts";

// Critters never touches Leaf: no module of its rules is the ledger's or Leaf's own, nothing it imports names
// either, no price is in Leaf, and no command it does spends any.
const ROOT = join(import.meta.dir, "..", "..", "..");
const read = (path: string): string | null => {
  try {
    return readFileSync(join(ROOT, path), "utf8");
  } catch {
    return null;
  }
};
const OWN = readdirSync(import.meta.dir).filter(
  (f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "testkit.ts",
);
const LEAFISH = /leaf|ledger|entr(y|ies)|postcard/i;

describe("Leaf, in Critters", () => {
  test("no module its rules run is the ledger, Leaf's own amounts, an app's or another game's", () => {
    const run = [...rulesModules("critters", read).keys()];
    expect(run).toContain("packages/critters/src/game.ts");
    expect(run).not.toContain("packages/core/src/ledger.ts");
    expect(run).not.toContain("packages/core/src/leaf.ts");
    expect(run.filter((path) => !/^packages\/(core|raid|critters)\//.test(path))).toEqual([]);
  });

  test("its own modules import nothing but core, the raid's fight and content, and each other, and no name of Leaf's", () => {
    for (const file of OWN) {
      const text = readFileSync(join(import.meta.dir, file), "utf8");
      for (const [, names = "", from = ""] of text.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+"([^"]+)"/g)) {
        expect([file, from]).toEqual([
          file,
          from.match(/^(@sequoia-leaf\/core|@sequoia-leaf\/raid\/[\w/.-]+|\.\/[\w.-]+)$/)?.[0] ?? "?",
        ]);
        const leafish = names.split(",").filter((name) => LEAFISH.test(name));
        expect([file, leafish]).toEqual([file, []]);
      }
    }
  });

  test("no number of the game is named for Leaf, and every price is in Coins", () => {
    expect(JSON.stringify(NUMBERS)).not.toMatch(/\bleaf\b/i);
    expect(Object.keys(NUMBERS.prices).toSorted()).toEqual(["amber", "glass", "honey", "sap"]);
  });

  test("no command spends Leaf", () => {
    const script: Command[] = [
      { do: "start", species: "fern" },
      { do: "buy", item: "glass", count: 3 },
      { do: "buy", item: "amber", count: 1 },
      { do: "buy", item: "sap", count: 2 },
      { do: "buy", item: "honey", count: 1 },
      { do: "walk", place: "guild-lanes", minutes: 60, sap: 2 },
      { do: "home" },
      { do: "name", n: 1, name: "Sprout" },
    ];
    let s = GAME.create(ctxAt(T0));
    for (const [i, c] of script.entries()) {
      const at = ctxAt(T0 + i * 10 * MINUTE, i + 1);
      const answer = GAME.apply(GAME.advance(s, at), c, at);
      if (isRefused(answer)) throw new Error(answer.refused);
      expect(answer.leaf).toBeUndefined();
      s = answer.state;
    }
  });
});
