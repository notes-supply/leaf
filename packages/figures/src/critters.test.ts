import { expect, test } from "bun:test";

import { SPECIES } from "@sequoia-leaf/critters/species.ts";
import { INK } from "@sequoia-leaf/kit/palette.ts";

import { CRITTER_PICTURES, critterArt, MOONLIT_PAL, moonlitArt } from "./critters.ts";
import { FIGURE_PAL } from "./pal.ts";

const FORMS = SPECIES.flatMap((s) => s.forms.map((_, i) => `${s.id} ${i + 1}`));
/** The column a picture's leftmost pixel is in. */
const left = (rows: readonly string[]): number => Math.min(...rows.map((r) => r.search(/[^.]/)).filter((x) => x >= 0));
/** How light a colour is, 0 to 255. */
function light(colour: string | undefined): number {
  const n = Number.parseInt((colour ?? "#000000").slice(1), 16);
  return 0.3 * ((n >> 16) & 255) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255);
}

test("every form of every species has a picture no larger than a figure's, each row as wide as the rest", () => {
  const wrong = SPECIES.flatMap((s) =>
    s.forms.flatMap((_, i) => {
      const { rows } = critterArt(s.id, i + 1);
      const widths = new Set(rows.map((r) => r.length));
      const fits = rows.length > 0 && rows.length <= 26 && widths.size === 1 && (rows[0]?.length ?? 0) <= 24;
      return fits ? [] : [`${s.id} ${i + 1}`];
    }),
  );
  expect(wrong).toEqual([]);
});

test("critters.txt names the forms of the game's species, their other pictures, and nothing else, and every form casts", () => {
  const named = [...CRITTER_PICTURES.keys()];
  expect(named.filter((name) => !FORMS.includes(name.replace(/ (cast|alt)$/, "")))).toEqual([]);
  expect(FORMS.filter((form) => !named.includes(form) || !named.includes(`${form} cast`))).toEqual([]);
});

test("a form's other pictures stand on its feet: nothing is added to their left", () => {
  const moved = [...CRITTER_PICTURES.keys()].filter((name) => {
    const stood = CRITTER_PICTURES.get(name.replace(/ (cast|alt)$/, "")) ?? [];
    const other = CRITTER_PICTURES.get(name) ?? [];
    return left(other) < left(stood);
  });
  expect(moved).toEqual([]);
});

test("every critter is drawn in the town's colours", () => {
  const strays = FORMS.flatMap((name) => {
    const letters = new Set((CRITTER_PICTURES.get(name) ?? []).join("").replaceAll(".", ""));
    const unknown = [...letters].filter((l) => !(l in FIGURE_PAL));
    return unknown.length > 0 ? [`${name} ${unknown.join("")}`] : [];
  });
  expect(strays).toEqual([]);
});

test("no two forms are the same picture, so a critter that grows is seen to", () => {
  const pictures = FORMS.map((name) => (CRITTER_PICTURES.get(name) ?? []).join("\n"));
  expect(new Set(pictures).size).toBe(FORMS.length);
});

test("moonlight changes every colour but ink, keeps apart the colours a picture sets side by side, and is brighter", () => {
  expect(MOONLIT_PAL["k"]).toBe(INK);
  const same = Object.keys(FIGURE_PAL).filter((l) => l !== "k" && MOONLIT_PAL[l] === FIGURE_PAL[l]);
  expect(same).toEqual([]);
  const wrong = FORMS.flatMap((name) => {
    const letters = [...new Set((CRITTER_PICTURES.get(name) ?? []).join("").replaceAll(/[.k]/g, ""))];
    const merged = new Set(letters.map((l) => MOONLIT_PAL[l])).size !== letters.length;
    const duller = letters.some((l) => light(MOONLIT_PAL[l]) < light(FIGURE_PAL[l]) - 24);
    return merged || duller ? [`${name}${merged ? " merged" : ""}${duller ? " duller" : ""}`] : [];
  });
  expect(wrong).toEqual([]);
});

test("by moonlight a picture's top edge is lit and its eyes shine, and nothing else of it moves", () => {
  const { rows } = critterArt("tump", 1);
  const lit = moonlitArt(critterArt("tump", 1)).rows;
  expect(lit.map((r) => r.replaceAll(/[^.]/g, "#"))).toEqual(rows.map((r) => r.replaceAll(/[^.]/g, "#")));
  rows.forEach((row, y) => {
    row.split("").forEach((letter, x) => {
      const above = rows[y - 1]?.[x] ?? ".";
      const want = letter === "." ? "." : letter === "k" ? "*" : above === "." ? "^" : letter;
      expect([x, y, lit[y]?.[x]]).toEqual([x, y, want]);
    });
  });
  expect([MOONLIT_PAL["^"], MOONLIT_PAL["*"]].every((c) => typeof c === "string")).toBe(true);
});
