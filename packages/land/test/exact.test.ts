/**
 * The same land on every machine (`docs/COUNTRY.md`, section 5): Leaf runs on Bun (JavaScriptCore),
 * pages on V8, SpiderMonkey and JavaScriptCore. Sums, products, quotients, square roots, rounding,
 * `Math.imul` and whole-number operations give the same answer everywhere; `Math.sin`, `cos`, `tan`,
 * `atan2`, `hypot`, `pow`, `exp`, `log` and their kin (and `**`, which is `pow`) do not, their last
 * digit differing between engines. Nothing that decides the land, the layout or what a character may
 * walk across uses them: this test reads those modules' code, their comments and strings left out.
 * Copied from Outworks' `tools/exact.test.ts` at `eff89a0`, where it held the region's files named
 * in `HELD` and others of Outworks' own; here it holds every file of this package's source but those
 * in `FREE`, and Leaf's hashes and noise, which the land is made of (`ALSO`). Outworks' `way.ts` is
 * not copied (`walk.ts` says why).
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(import.meta.dir, "..", "src");

/** The files Outworks held, each of them here still (a file split keeps its name for its first part). */
const HELD = [
  "noise.ts",
  "relief.ts",
  "waters.ts",
  "rivers.ts",
  "drawing.ts",
  "clearance.ts",
  "lines.ts",
  "fields.ts",
  "cover.ts",
  "land.ts",
  "country.ts",
  "deposits.ts",
  "laying.ts",
  "plan.ts",
  "towns.ts",
  "roads.ts",
  "crossings.ts",
  "findway.ts",
  "dry.ts",
  "cells.ts",
  "lanes.ts",
  "homes.ts",
  "homecut.ts",
  "parcels.ts",
  "wide.ts",
  "town.ts",
  "solid.ts",
  "walk.ts",
  "game.ts",
  // What the content compiled for the land: `compile.ts` there.
  "starter.ts",
];

/**
 * The files that decide nothing of the land, the layout or walking, and are not read: a vehicle's
 * pace tolerance, its heading and its stand's reach (`vehicles.ts`), and the way home by road
 * (`byroad.ts`), both of which Outworks did not hold either.
 */
const FREE = new Set(["vehicles.ts", "byroad.ts"]);

/** Files of other packages the land is made of, from this package's source. */
const ALSO = ["../../core/src/plane.ts"];

/** Every file of the source this test reads. */
const READ = [...readdirSync(SRC).filter((name) => name.endsWith(".ts") && !FREE.has(name)), ...ALSO];

/** What no held module may use. */
const FORBIDDEN =
  /\bMath\.(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|asinh|acosh|atanh|hypot|pow|exp|expm1|log|log1p|log2|log10|cbrt)\b|\*\*/g;

/** A module's code with its comments, strings and regular expressions left out, line by line. */
function codeOf(text: string): string[] {
  const stripped = text
    .replaceAll(/\/\*[\s\S]*?\*\//g, (c) => c.replaceAll(/[^\n]/g, " "))
    .replaceAll(/\/\/[^\n]*/g, "")
    .replaceAll(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, (c) => c.replaceAll(/[^\n]/g, " "));
  return stripped.split("\n");
}

describe("the same land on every machine", () => {
  test("every file Outworks held is read", () => {
    expect(HELD.filter((name) => !READ.includes(name))).toEqual([]);
  });

  test("nothing that decides the land, the layout or walking uses maths whose last digit differs between engines", () => {
    const found: string[] = [];
    for (const path of READ) {
      const lines = codeOf(readFileSync(join(SRC, path), "utf8"));
      lines.forEach((line, i) => {
        for (const m of line.matchAll(FORBIDDEN)) found.push(`${path}:${i + 1}: ${m[0]}`);
      });
    }
    expect(found).toEqual([]);
  });

  test("the reading finds what is used in code, and nothing in a comment or a string", () => {
    const code = [
      "// Math.sin in a comment",
      "/** a ** b */",
      "const a = 'Math.hypot';",
      "const b = Math.cos(x) + y ** 2;",
    ].join("\n");
    const found = codeOf(code).flatMap((line, i) => [...line.matchAll(FORBIDDEN)].map((m) => `${i + 1} ${m[0]}`));
    expect(found).toEqual(["4 Math.cos", "4 **"]);
  });
});
