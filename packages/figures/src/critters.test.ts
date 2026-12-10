import { expect, test } from "bun:test";

import { SPECIES } from "@sequoia-leaf/critters/species.ts";
import { INK } from "@sequoia-leaf/kit/palette.ts";

import { CRITTER_PICTURES, critterArt, MOONLIT_PAL } from "./critters.ts";
import { FIGURE_PAL } from "./pal.ts";

const FORMS = SPECIES.flatMap((s) => s.forms.map((_, i) => `${s.id} ${i + 1}`));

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

test("critters.txt names the forms of the game's species and nothing else", () => {
  expect([...CRITTER_PICTURES.keys()].toSorted()).toEqual(FORMS.toSorted());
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

test("moonlight changes every colour but ink, and keeps apart the colours a picture sets side by side", () => {
  expect(MOONLIT_PAL["k"]).toBe(INK);
  const same = Object.keys(FIGURE_PAL).filter((l) => l !== "k" && MOONLIT_PAL[l] === FIGURE_PAL[l]);
  expect(same).toEqual([]);
  const merged = FORMS.flatMap((name) => {
    const letters = [...new Set((CRITTER_PICTURES.get(name) ?? []).join("").replaceAll(".", ""))];
    const lit = new Set(letters.map((l) => MOONLIT_PAL[l]));
    return lit.size === letters.length ? [] : [name];
  });
  expect(merged).toEqual([]);
});
