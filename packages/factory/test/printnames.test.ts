/**
 * Blueprints' names (`printname.ts`): the rules clean a name alike on Leaf and on the page, a
 * blueprint saved with none or pasted from a code is called by its place, and `namePrint` names one
 * and touches nothing else. A yard keeps names only while one has a name of its own, as version 19
 * (`BLUEPRINT_NAMES`), which a Leaf of version 18 leaves as a newer Leaf's; every other yard is kept
 * byte for byte as before. A visitor is given no name, the yard and each command alike.
 */
import { describe, expect, test } from "bun:test";

import { type Ctx, newerThan } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";
import { give, must } from "./yards.ts";

const MOST = F.PRINT_NAMES.most;
/** A family of four: four emoji, three joiners, one character. */
const FAMILY = "\u{1F468}\u{200d}\u{1F469}\u{200d}\u{1F467}\u{200d}\u{1F466}";
const SWEDEN = "\u{1F1F8}\u{1F1EA}";
const ENGLAND = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}";
const THUMB_TONED = "\u{1F44D}\u{1F3FD}";
const RAINBOW_FLAG = "\u{1F3F3}\u{fe0f}\u{200d}\u{1F308}";

/** A yard with six places for blueprints and plans of the whole yard, and a few pieces to keep. */
function yard(): F.Yard {
  const y = F.create({ seed: 4, tier: 6 });
  const [x, z] = y.land.depot;
  must(y, { do: "build", kind: "belt", x: x + 3, y: z, dir: 0 });
  must(y, { do: "build", kind: "belt", x: x + 4, y: z, dir: 0 });
  y.history = [];
  return y;
}
/** The tiles of the two belts `yard` stands. */
const belts = (y: F.Yard): number[] => {
  const [x, z] = y.land.depot;
  return F.within(y, x + 3, z, x + 4, z);
};
/** How many code points some text is. */
const codePoints = (text: string): number => text.match(/./gsu)?.length ?? 0;
const versionOf = (y: F.Yard): unknown => {
  const rec: unknown = JSON.parse(F.encode(y));
  return typeof rec === "object" && rec !== null && "v" in rec ? rec.v : null;
};
const notesOf = (did: ReturnType<typeof F.play>): unknown => ("refused" in did ? did : did.notes);

describe("a name as the rules clean it", () => {
  test("empty, or nothing but spaces, tabs and line breaks, is no name", () => {
    for (const text of ["", " ", "   ", "\t", "\n\r\n", " \t \u{a0}\u{3000} ", "\u{2800}\u{2800}", "\u{3164}"])
      expect(F.cleanName(text)).toBe("");
  });

  test("is cut to its most characters, whole", () => {
    expect(MOST).toBe(24);
    expect(F.cleanName("a".repeat(MOST))).toBe("a".repeat(MOST));
    expect(F.cleanName("a".repeat(MOST + 1))).toBe("a".repeat(MOST));
    // A space where it is cut is not kept at its end.
    expect(F.cleanName(`${"a".repeat(MOST - 1)} b`)).toBe("a".repeat(MOST - 1));
  });

  test("keeps one space for each run of them, and none at either end", () => {
    expect(F.cleanName("  Iron   line  ")).toBe("Iron line");
    expect(F.cleanName("Iron\tline\nfor\r\nthe\u{2028}still")).toBe("Iron line for the still");
    expect(F.cleanName("a\u{a0}\u{3000}\u{2003}b")).toBe("a b");
  });

  test("drops control characters, invisible ones and bidirectional overrides", () => {
    expect(F.cleanName("Ir\u0000on\u0007 \u001b[31mline\u007f\u0085")).toBe("Iron [31mline");
    expect(F.cleanName("a\u{200b}b\u{2060}c\u{feff}d\u{ad}e\u{200c}f")).toBe("abcdef");
    expect(F.cleanName("\u{202e}evil\u{202c}")).toBe("evil");
    expect(F.cleanName("\u{2066}x\u{2069}\u{200e}\u{200f}\u{61c}")).toBe("x");
    expect(F.cleanName("\ud800x\udc00")).toBe("x");
    expect(F.cleanName("\u{e000}x\u{F0000}\u{fffe}")).toBe("x");
  });

  test("keeps letters, digits, punctuation and emoji of any language", () => {
    for (const text of [
      "\u{421}\u{442}\u{430}\u{43b}\u{44c}",
      "\u{88fd}\u{9244}\u{6240}",
      "\u{645}\u{635}\u{646}\u{639}",
      "\u{394}-line #3!",
      "Sm\u{e4}ltverket",
    ])
      expect(F.cleanName(text)).toBe(text);
    for (const emoji of [FAMILY, SWEDEN, ENGLAND, THUMB_TONED, RAINBOW_FLAG, "1\u{fe0f}\u{20e3}"])
      expect([F.cleanName(emoji), F.nameLength(emoji)]).toEqual([emoji, 1]);
  });

  test("keeps a joiner only between emoji, and a tag only on the black flag", () => {
    expect(F.cleanName("a\u{200d}b")).toBe("ab");
    expect(F.cleanName("\u{200d}Iron\u{200d}")).toBe("Iron");
    expect(F.cleanName(`${FAMILY}\u{200d}`)).toBe(FAMILY);
    expect(F.cleanName("a\u{E0067}\u{E007F}")).toBe("a");
  });

  test("never cuts a family of emoji, a flag or a letter with its accents in two", () => {
    for (const whole of [FAMILY, SWEDEN, ENGLAND, THUMB_TONED, "q\u{301}\u{302}"]) {
      // Room for it: it is kept whole as the last character.
      expect(F.cleanName(`${"a".repeat(MOST - 1)}${whole}`)).toBe(`${"a".repeat(MOST - 1)}${whole}`);
      // No room: it goes whole, and nothing of it is left at the end.
      expect(F.cleanName(`${"a".repeat(MOST)}${whole}`)).toBe("a".repeat(MOST));
    }
    // A family where it is cut in the text as typed is the same.
    expect(F.cutName(`${"a".repeat(MOST - 1)}${FAMILY}${FAMILY}`)).toBe(`${"a".repeat(MOST - 1)}${FAMILY}`);
  });

  test("keeps the Hangul letters of one syllable together, composed or not, and cuts none in two", () => {
    // 가 and 각 in their letters, as text pasted before it is composed has them; an old syllable with no composed form.
    const ga = "\u{1100}\u{1161}";
    const gak = "\u{1100}\u{1161}\u{11A8}";
    const old = "\u{1100}\u{119E}";
    expect([ga, gak, old, "\u{AC00}\u{11A8}", "\u{AC00}\u{AC00}"].map(F.nameLength)).toEqual([1, 1, 1, 1, 2]);
    // 23 letters and a syllable in its letters: 24 characters, kept whole as typed, and kept composed.
    expect(F.cutName(`${"a".repeat(23)}${ga}`)).toBe(`${"a".repeat(23)}${ga}`);
    expect(F.cleanName(`${"a".repeat(23)}${ga}`)).toBe(`${"a".repeat(23)}\u{AC00}`);
    for (const whole of [gak, old]) {
      expect(F.cutName(`${"a".repeat(23)}${whole}`)).toBe(`${"a".repeat(23)}${whole}`);
      expect(F.cutName(`${"a".repeat(24)}${whole}`)).toBe("a".repeat(24));
      expect(F.cleanName(`${"a".repeat(24)}${whole}`)).toBe("a".repeat(24));
    }
    expect(F.cleanName(`${"a".repeat(23)}${old}`)).toBe(`${"a".repeat(23)}${old}`);
    // 한글, then 한 in its letters.
    expect(F.cleanName("\u{D55C}\u{AE00} \u{1112}\u{1161}\u{11AB}")).toBe("\u{D55C}\u{AE00} \u{D55C}");
  });

  test("is in composed form, with a mark kept only on something and no more than a few on one letter", () => {
    expect(F.cleanName("e\u{301}")).toBe("\u{e9}");
    expect(F.cleanName("\u{301}abc")).toBe("abc");
    expect(F.cleanName(" \u{301}x")).toBe("x");
    expect(F.cleanName(`x${"\u{301}".repeat(9)}`)).toBe(`x${"\u{301}".repeat(F.PRINT_NAMES.marks)}`);
  });

  test("is cleaned once: a clean name cleans to itself", () => {
    const texts = [
      "  Iron   line  ",
      FAMILY,
      `${"\u{1F1F8}".repeat(5)}x`,
      "a\u{200d}b\u{301}\u{302}",
      "x\u{202e} y",
      "\u{1F44D}\u{200d}\u{200d}\u{1F44D}",
    ];
    for (const text of texts) expect(F.cleanName(F.cleanName(text))).toBe(F.cleanName(text));
  });

  test("a character holds so many code points at most, however many are joined on to it", () => {
    const parts = F.PRINT_NAMES.parts;
    for (const text of [
      `${"\u{1F468}\u{200d}".repeat(1500)}x`,
      `\u{1F44D}${"\u{1F3FD}".repeat(1000)}`,
      `\u{1F3F4}${"\u{E0067}".repeat(1000)}\u{E007F}`,
    ]) {
      const name = F.cleanName(text);
      expect(codePoints(name)).toBeLessThanOrEqual(F.PRINT_NAMES.most * parts);
      for (const ch of F.characters(name)) expect(codePoints(ch)).toBeLessThanOrEqual(parts);
      // As typed, too: the field counts a character no longer than that.
      for (const ch of F.characters(text).slice(0, 10)) expect(codePoints(ch)).toBeLessThanOrEqual(parts);
    }
    // The longest emoji there is: two people kissing, with their skin tones, is one character, whole.
    const kiss = "\u{1F9D1}\u{1F3FB}\u{200d}\u{2764}\u{fe0f}\u{200d}\u{1F48B}\u{200d}\u{1F9D1}\u{1F3FC}";
    expect([F.cleanName(kiss), F.nameLength(kiss)]).toEqual([kiss, 1]);
  });

  // How long they take is a pin (`time.pins.ts`): here, what they come to.
  test("ten thousand characters clean to a name no longer than any", () => {
    const long = [
      "ab ".repeat(3334),
      `x${"\u{301}".repeat(10_000)}`,
      "\u{200d}".repeat(10_000),
      FAMILY.repeat(2000),
      "\u{202e}".repeat(10_000),
    ];
    const cleaned = long.map(F.cleanName);
    for (const name of cleaned) expect(F.nameLength(name)).toBeLessThanOrEqual(MOST);
    expect(cleaned.map((n) => n.length)).toEqual([MOST - 1, 1 + F.PRINT_NAMES.marks, 0, FAMILY.length * MOST, 0]);
  });

  test("counts characters as a player does, as typed and not cleaned", () => {
    expect([F.nameLength(""), F.nameLength("a  b"), F.nameLength(`${FAMILY}${SWEDEN}e\u{301}`)]).toEqual([0, 4, 3]);
    expect(F.cutName("a".repeat(40))).toBe("a".repeat(MOST));
  });
});

describe("what a blueprint is called", () => {
  test("by its place until it is named: the rules' word and the place's number, counted from 1", () => {
    expect([F.defaultName(0), F.defaultName(2), F.defaultName(5)]).toEqual([
      "Blueprint 1",
      "Blueprint 3",
      "Blueprint 6",
    ]);
    const y = yard();
    must(y, { do: "saveBlueprint", slot: 2, tiles: belts(y) });
    expect([F.printName(y, 2), y.blueprints[2]?.name]).toEqual(["Blueprint 3", undefined]);
  });

  test("saved with a name, it keeps the name cleaned, and its notes say it as kept", () => {
    const y = yard();
    const did = give(y, { do: "saveBlueprint", slot: 1, tiles: belts(y), name: "  Iron \u{202e}  line " });
    expect(notesOf(did)).toEqual([{ kind: "named", slot: 1, name: "Iron line" }]);
    expect(F.printName(y, 1)).toBe("Iron line");
    // Saved with none, its notes say nothing, as before.
    expect(notesOf(give(y, { do: "saveBlueprint", slot: 3, tiles: belts(y) }))).toEqual([]);
    // Named as its place is, or nothing once cleaned, it has no name of its own.
    for (const name of ["Blueprint 5", " \t "]) {
      expect(notesOf(give(y, { do: "saveBlueprint", slot: 4, tiles: belts(y), name }))).toEqual(
        name.trim() === "" ? [] : [{ kind: "named", slot: 4, name: "Blueprint 5" }],
      );
      expect(y.blueprints[4]?.name).toBeUndefined();
    }
    // Saved over, it is called what the save says: by its place, for none.
    must(y, { do: "saveBlueprint", slot: 1, tiles: belts(y) });
    expect(F.printName(y, 1)).toBe("Blueprint 2");
  });

  test("a plan of the whole yard is named as it is saved, and again, as any blueprint is", () => {
    const y = yard();
    expect(notesOf(give(y, { do: "saveYard", slot: 0, name: "All of it" }))).toEqual([
      { kind: "named", slot: 0, name: "All of it" },
    ]);
    must(y, { do: "namePrint", slot: 0, name: "Everything" });
    expect([y.blueprints[0]?.whole, F.printName(y, 0)]).toEqual([true, "Everything"]);
  });

  test("named again, only its name changes, no Coins move and Undo is as it was", () => {
    const y = yard();
    must(y, { do: "saveBlueprint", slot: 1, tiles: belts(y), name: "Iron" });
    must(y, { do: "build", kind: "belt", x: y.land.depot[0] + 6, y: y.land.depot[1], dir: 0 });
    const pieces = y.blueprints[1]?.pieces;
    const before = {
      check: F.check(y),
      history: y.history,
      till: y.till,
      bank: y.bank,
      code: F.blueprintCode(y.blueprints[1] ?? { pieces: new Uint16Array(), whole: false }),
    };
    const did = give(y, { do: "namePrint", slot: 1, name: "  Glass\n\nworks " });
    expect("refused" in did ? did : [did.coins, did.log, did.notes]).toEqual([
      [],
      [],
      [{ kind: "named", slot: 1, name: "Glass works" }],
    ]);
    expect(y.blueprints[1]?.pieces).toEqual(pieces ?? new Uint16Array());
    expect({
      check: F.check(y),
      history: y.history,
      till: y.till,
      bank: y.bank,
      code: F.blueprintCode(y.blueprints[1] ?? { pieces: new Uint16Array(), whole: false }),
    }).toEqual(before);
    // Undo still undoes what it did before the name.
    expect(y.history.length).toBeGreaterThan(0);
  });

  test("named what it is called already, it is done and nothing changes", () => {
    const y = yard();
    must(y, { do: "saveBlueprint", slot: 1, tiles: belts(y), name: "Iron" });
    const text = F.encode(y);
    expect(notesOf(give(y, { do: "namePrint", slot: 1, name: " Iron " }))).toEqual([
      { kind: "named", slot: 1, name: "Iron" },
    ]);
    expect(F.encode(y)).toBe(text);
  });

  test("named nothing, or its place's name, it is called by its place again", () => {
    const y = yard();
    must(y, { do: "saveBlueprint", slot: 1, tiles: belts(y) });
    const unnamed = F.encode(y);
    must(y, { do: "namePrint", slot: 1, name: "Iron" });
    for (const name of ["", "  ", "Blueprint 2"]) {
      must(y, { do: "namePrint", slot: 1, name });
      expect([F.printName(y, 1), F.encode(y)]).toEqual(["Blueprint 2", unnamed]);
      must(y, { do: "namePrint", slot: 1, name: "Iron" });
    }
  });

  test("naming a place with no blueprint is refused, and changes nothing", () => {
    const y = yard();
    const text = F.encode(y);
    expect(give(y, { do: "namePrint", slot: 2, name: "Iron" })).toEqual({
      refused: "no_blueprint",
      why: "There is no blueprint there",
    });
    expect(F.encode(y)).toBe(text);
    // A name that is not text, or a place there is not, is no command.
    for (const c of [
      { slot: 2, name: 5 },
      { slot: 2 },
      { slot: F.BLUEPRINTS_MOST, name: "x" },
      { slot: 2, name: null },
    ])
      expect(F.readCommand({ do: "namePrint", tick: 0, ...c })).toBeNull();
    expect(F.readCommand({ do: "saveBlueprint", tick: 0, slot: 0, tiles: [1], name: 5 })).toBeNull();
  });

  test("is named in every tier that keeps blueprints, and refused in one that keeps none", () => {
    for (let tier = 0; tier <= 9; tier++) {
      const y = F.create({ seed: tier + 1, tier });
      const [x, z] = y.land.depot;
      must(y, { do: "build", kind: "belt", x: x + 3, y: z, dir: 0 });
      const saved = give(y, { do: "saveBlueprint", slot: 0, tiles: F.within(y, x + 3, z, x + 3, z), name: "Kept" });
      const named = give(y, { do: "namePrint", slot: 0, name: "Again" });
      if (y.open.blueprints === 0) expect(["refused" in saved, "refused" in named]).toEqual([true, true]);
      else expect(F.printName(y, 0)).toBe("Again");
    }
  });

  test("pasted from a code, it is called by its place; a code is the same named or not, and reads as before", () => {
    const y = yard();
    must(y, { do: "saveBlueprint", slot: 1, tiles: belts(y), name: "Iron" });
    const named = y.blueprints[1];
    if (!named) throw new Error("not kept");
    const code = F.blueprintCode(named);
    must(y, { do: "namePrint", slot: 1, name: "" });
    expect(F.blueprintCode(y.blueprints[1] ?? named)).toBe(code);
    must(y, { do: "pasteBlueprint", slot: 4, code: code ?? "" });
    expect([F.printName(y, 4), y.blueprints[4]?.name]).toEqual(["Blueprint 5", undefined]);
    // A code made by main before names were kept (two belts and a splitter): it pastes, called by its place.
    must(y, { do: "pasteBlueprint", slot: 5, code: "wb1.kaelAAwAAAAAAAEAAAUCAAA" });
    expect([F.printName(y, 5), y.blueprints[5] && F.blueprintCode(y.blueprints[5])]).toEqual([
      "Blueprint 6",
      "wb1.kaelAAwAAAAAAAEAAAUCAAA",
    ]);
  });
});

describe("a yard keeping names", () => {
  test("is kept as version 19 only while a blueprint has a name of its own; else byte for byte as before", () => {
    const y = yard();
    must(y, { do: "saveBlueprint", slot: 2, tiles: belts(y) });
    y.history = [];
    const before = F.encode(y);
    expect(versionOf(y)).not.toBe(F.BLUEPRINT_NAMES);
    must(y, { do: "namePrint", slot: 2, name: "Iron" });
    const text = F.encode(y);
    expect(JSON.parse(text)).toMatchObject({ v: F.BLUEPRINT_NAMES, names: [null, null, "Iron"] });
    const back = F.decode(text, y.land);
    expect(back && [F.printName(back, 2), F.check(back), F.encode(back)]).toEqual(["Iron", F.check(y), text]);
    must(y, { do: "namePrint", slot: 2, name: "" });
    y.history = [];
    expect(F.encode(y)).toBe(before);
    // Thrown away with its name, the yard is as before too.
    must(y, { do: "namePrint", slot: 2, name: "Iron" });
    must(y, { do: "deleteBlueprint", slot: 2 });
    must(y, { do: "saveBlueprint", slot: 2, tiles: belts(y) });
    y.history = [];
    expect(F.encode(y)).toBe(before);
  });

  test("reads each name back cleaned, on a blueprint that is there, and lets the rest go", () => {
    const y = yard();
    must(y, { do: "saveBlueprint", slot: 0, tiles: belts(y) });
    must(y, { do: "saveBlueprint", slot: 1, tiles: belts(y) });
    must(y, { do: "namePrint", slot: 0, name: "Iron" });
    const rec: unknown = JSON.parse(F.encode(y));
    if (typeof rec !== "object" || rec === null) throw new Error("not a record");
    const text = JSON.stringify({
      ...rec,
      names: [
        "  dirty \u{202e} name\u0000 ",
        "Blueprint 2",
        "no blueprint",
        5,
        ...Array.from({ length: 50 }, () => "x"),
      ],
    });
    const back = F.decode(text, y.land);
    expect(back?.blueprints.map((b) => b?.name ?? null)).toEqual([
      "dirty name",
      ...Array.from({ length: F.BLUEPRINTS_MOST - 1 }, () => null),
    ]);
    // A list that is not one is no names, and the yard reads all the same.
    expect(F.decode(JSON.stringify({ ...rec, names: "Iron" }), y.land)?.blueprints[0]?.name).toBeUndefined();
  });

  test("with its board set back and a sorter sending everything but its thing, keeps all three", () => {
    const y = yard();
    must(y, { do: "boardBack", back: 1 });
    const [x, z] = y.land.depot;
    must(y, { do: "build", kind: "sorter", x: x + 6, y: z + 4, dir: 0 });
    must(y, { do: "sortBut", x: x + 6, y: z + 4, but: true });
    expect(versionOf(y)).toBe(F.SORT_BUT);
    must(y, { do: "saveBlueprint", slot: 3, tiles: F.within(y, x + 6, z + 4, x + 6, z + 4), name: "Sorter" });
    const text = F.encode(y);
    expect(JSON.parse(text)).toMatchObject({ v: F.BLUEPRINT_NAMES, boardBack: 1 });
    const back = F.decode(text, y.land);
    const i = F.at(y, x + 6, z + 4);
    expect(back && [back.boardBack, F.sortsAllBut(back, i), F.printName(back, 3), F.check(back)]).toEqual([
      1,
      true,
      "Sorter",
      F.check(y),
    ]);
    // Its name gone, it is version 18 again, for the sorter.
    must(y, { do: "namePrint", slot: 3, name: "" });
    expect(versionOf(y)).toBe(F.SORT_BUT);
  });

  test("a Leaf of version 18 leaves it as a newer Leaf's, never reading it with its names let go", () => {
    const y = yard();
    must(y, { do: "saveBlueprint", slot: 0, tiles: belts(y), name: "Iron" });
    const text = F.encode(y);
    // What that Leaf reads as its own (`READS` there): every version up to 18, and 19 is none of them.
    const readsAt18 = new Set([18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6]);
    expect(readsAt18.has(JSON.parse(text).v)).toBe(false);
    // Its `keptLater` asks `newerThan(text, 18)` first: so it leaves the yard as it is, unwritten.
    expect(newerThan(text, F.SORT_BUT)).toBe(true);
    expect(newerThan(text, F.BLUEPRINT_NAMES)).toBe(false);
    expect(F.keptLater(text, y.land)).toBe(false);
    expect(F.keptLater(JSON.stringify({ ...JSON.parse(text), v: F.JOINED_MACHINES + 1 }), y.land)).toBe(true);
    expect(F.decode(JSON.stringify({ ...JSON.parse(text), v: F.JOINED_MACHINES + 1 }), y.land)).toBeNull();
  });
});

const ctx = (now: number): Ctx => ({
  now,
  player: { id: "p", guest: false },
  seed: 9,
  room: 0,
  awards: [],
  postcards: {},
});

describe("the page's copy and Leaf's", () => {
  test("keep the same name and the same check after a name, the page's as it is done to its copy", () => {
    const leaf = yard();
    must(leaf, { do: "saveBlueprint", slot: 1, tiles: belts(leaf) });
    const page = F.decode(F.encode(leaf), leaf.land);
    if (!page) throw new Error("no copy");
    // The page does its own act to its copy; Leaf reads what the page wrote off the wire.
    const act: F.Act = { do: "namePrint", slot: 1, name: " Iron\u{200b}  \u{202e}line " };
    const mine = F.play(page, { ...act, tick: page.tick });
    const theirs = F.play(
      leaf,
      F.readCommand(JSON.parse(JSON.stringify(F.writeCommand({ ...act, tick: leaf.tick })))) ?? {
        do: "collect",
        tick: 0,
      },
    );
    expect(notesOf(mine)).toEqual(notesOf(theirs));
    expect([F.printName(page, 1), F.check(page)]).toEqual([F.printName(leaf, 1), F.check(leaf)]);
  });

  test("the copy takes the name Leaf's notes say it keeps", () => {
    const y = yard();
    must(y, { do: "saveBlueprint", slot: 1, tiles: belts(y), name: "Mine" });
    const notes = F.readNotes(JSON.parse(JSON.stringify([{ kind: "named", slot: 1, name: "Leaf's" }])));
    expect(notes).toEqual([{ kind: "named", slot: 1, name: "Leaf's" }]);
    for (const n of notes ?? []) F.heardName(y, n);
    expect(F.printName(y, 1)).toBe("Leaf's");
    // Of a place with nothing kept, or of no name, nothing.
    F.heardName(y, { kind: "named", slot: 3, name: "x" });
    expect(y.blueprints[3]).toBeNull();
    expect(F.readNotes([{ kind: "named", slot: F.BLUEPRINTS_MOST, name: "x" }])).toBeNull();
    expect(F.readNotes([{ kind: "named", slot: 1, name: 5 }])).toBeNull();
  });

  test("the check leaves a name out: a visitor's copy calls each blueprint by its place", () => {
    const y = yard();
    must(y, { do: "saveBlueprint", slot: 1, tiles: belts(y) });
    const check = F.check(y);
    must(y, { do: "namePrint", slot: 1, name: "Iron" });
    expect(F.check(y)).toBe(check);
  });
});

/** A command as the page writes it, on a yard whose place 0 keeps the belts and place 1 something too. */
type Step = (code: string, y: F.Yard) => Record<string, unknown>;
/** What the page may do to place 1 (and once to place 0), each by a name. */
const STEPS: Record<string, Step> = {
  "rename 1 Alpha": () => ({ do: "namePrint", slot: 1, name: "Alpha" }),
  "rename 1 Beta": () => ({ do: "namePrint", slot: 1, name: "  Beta  " }),
  "save 1": (_code, y) => ({ do: "saveBlueprint", slot: 1, tiles: belts(y) }),
  "save 1 Gamma": (_code, y) => ({ do: "saveBlueprint", slot: 1, tiles: belts(y), name: "Gamma" }),
  "paste 1": (code) => ({ do: "pasteBlueprint", slot: 1, code }),
  "delete 1": () => ({ do: "deleteBlueprint", slot: 1 }),
  "rename 0 Delta": () => ({ do: "namePrint", slot: 0, name: "Delta" }),
};

/** Each way to cut `n` commands, in order, into batches Leaf answers one after another: the sizes of each. */
function cuts(n: number): number[][] {
  if (n === 0) return [[]];
  const out: number[][] = [];
  for (let first = 1; first <= n; first++) for (const rest of cuts(n - first)) out.push([first, ...rest]);
  return out;
}

/** The yard the runs start from, kept as text: the belts kept in place 0, and in place 1 as "Kept"; and the code of place 0's. */
const started: { text: string; code: string }[] = [];
function startText(): { text: string; code: string } {
  const [made] = started;
  if (made) return made;
  const y = yard();
  must(y, { do: "saveBlueprint", slot: 0, tiles: belts(y) });
  must(y, { do: "saveBlueprint", slot: 1, tiles: belts(y), name: "Kept" });
  const kept = {
    text: F.encode(y),
    code: F.blueprintCode(y.blueprints[0] ?? { pieces: new Uint16Array(), whole: false }) ?? "",
  };
  started.push(kept);
  return kept;
}

/** The names of a yard's places. */
const namesOf = (y: F.Yard): (string | null)[] => y.blueprints.map((b, slot) => (b ? F.printName(y, slot) : null));

/**
 * The page does each step to its copy at once, and Leaf the same off the wire; then Leaf's answers
 * come back in batches cut as `cut` says, the commands not answered yet waiting. The page's copy is
 * given each name wrong where it named a place last, as if it had cleaned a name its own way: Leaf's
 * answers must put each right. Gives the copy's names and Leaf's.
 */
function played(steps: readonly string[], cut: readonly number[]): [(string | null)[], (string | null)[]] {
  const [leaf, page] = [F.decode(startText().text, F.LAND), F.decode(startText().text, F.LAND)];
  if (!leaf || !page) throw new Error("no copy");
  const { code } = startText();
  const sent: { command: F.Wired; answer: { notes: readonly F.News[] } | { refused: string } }[] = [];
  for (const name of steps) {
    const step = STEPS[name];
    const command = step ? { ...step(code, page), tick: page.tick } : {};
    const read = F.readCommand(command);
    if (!read || "refused" in F.play(page, read)) continue;
    const wire = F.writeCommand(read);
    const done = F.play(leaf, F.readCommand(JSON.parse(JSON.stringify(wire))) ?? read);
    sent.push({ command: wire, answer: "refused" in done ? { refused: done.refused } : { notes: done.notes } });
  }
  // Where the page named a place last, its copy has the name some other way than Leaf.
  for (const [k, { command }] of sent.entries()) {
    const slot = F.placeChanged(command);
    const last = !sent.slice(k + 1).some((s) => F.placeChanged(s.command) === slot);
    const print = page.blueprints[slot];
    if (last && print && typeof command.name === "string" && command.name.trim() !== "")
      page.blueprints[slot] = { ...print, name: "Not Leaf's" };
  }
  let at = 0;
  for (const size of cut) {
    F.hearNames(
      page,
      sent.slice(at, at + size),
      sent.slice(at + size).map((s) => s.command),
    );
    at += size;
  }
  return [namesOf(page), namesOf(leaf)];
}

describe("the names the page's copy hears from Leaf", () => {
  test("a rename answered after its place was kept over again names nothing there, however Leaf's answers are cut", () => {
    // Renamed, then kept over with no name before the rename's answer came: the place is called by its place.
    for (const cut of cuts(2)) {
      const [page, leaf] = played(["rename 1 Alpha", "save 1"], cut);
      expect([page, leaf[1]]).toEqual([leaf, "Blueprint 2"]);
    }
    // Heard as if nothing came after it, the rename would name the blueprint that took its place.
    const y = yard();
    must(y, { do: "saveBlueprint", slot: 1, tiles: belts(y) });
    const rename = {
      command: { do: "namePrint", slot: 1, name: "Alpha" },
      answer: { notes: [{ kind: "named" as const, slot: 1, name: "Alpha" }] },
    };
    F.hearNames(y, [rename], [{ do: "saveBlueprint", slot: 1 }]);
    expect(F.printName(y, 1)).toBe("Blueprint 2");
    F.hearNames(y, [rename], []);
    expect(F.printName(y, 1)).toBe("Alpha");
  });

  test("a rename then a paste, a rename then a throw away, and two renames end as Leaf keeps them", () => {
    for (const steps of [
      ["rename 1 Alpha", "paste 1"],
      ["rename 1 Alpha", "delete 1"],
      ["rename 1 Alpha", "rename 1 Beta"],
      ["rename 1 Alpha", "save 1 Gamma"],
      ["save 1", "rename 1 Alpha"],
      ["rename 1 Alpha", "rename 0 Delta", "save 1"],
    ])
      for (const cut of cuts(steps.length)) {
        const [page, leaf] = played(steps, cut);
        expect(page).toEqual(leaf);
      }
  });

  test("every run of up to three of them, its answers cut every way, leaves each place called what Leaf last kept", () => {
    const names = Object.keys(STEPS);
    const runs: string[][] = [[]];
    for (let n = 0; n < 3; n++)
      for (const run of runs.filter((r) => r.length === n)) for (const name of names) runs.push([...run, name]);
    let tried = 0;
    for (const run of runs)
      for (const cut of cuts(run.length)) {
        const [page, leaf] = played(run, cut);
        expect({ run, cut, page }).toEqual({ run, cut, page: leaf });
        tried++;
      }
    expect(tried).toBeGreaterThan(1000);
  }, 60_000);

  test("an answer Leaf refused names nothing: the page takes Leaf's yard for it instead", () => {
    const y = yard();
    must(y, { do: "saveBlueprint", slot: 1, tiles: belts(y), name: "Mine" });
    F.hearNames(y, [{ command: { do: "namePrint", slot: 1, name: "Other" }, answer: { refused: "no_blueprint" } }], []);
    expect(F.printName(y, 1)).toBe("Mine");
    expect([
      F.placeChanged({ do: "placeBlueprint", slot: 1 }),
      F.placeChanged({ do: "build" }),
      F.placeChanged({ do: "deleteBlueprint", slot: 4 }),
    ]).toEqual([-1, -1, 4]);
  });
});

describe("what a visitor is given", () => {
  test("the yard with every blueprint called by its place, kept as a yard with no names is", () => {
    const y = yard();
    must(y, { do: "saveBlueprint", slot: 1, tiles: belts(y), name: "Secret plans" });
    y.at = 1_800_000_000_000;
    const owner = F.FACTORY.view(y, ctx(y.at));
    const visitor = F.FACTORY.visit?.(y, ctx(y.at));
    expect(owner.yard).toContain("Secret plans");
    expect(JSON.stringify(visitor)).not.toContain("Secret");
    const seen = visitor ? F.decode(visitor.yard, y.land) : null;
    expect(seen && [F.printName(seen, 1), F.check(seen)]).toEqual(["Blueprint 2", F.check(y)]);
    expect(JSON.parse(visitor?.yard ?? "{}").v).not.toBe(F.BLUEPRINT_NAMES);
  });

  test("each command as it is told, with no name; a copy doing them has Leaf's check, and no names", () => {
    const y = yard();
    const copy = F.decode(F.FACTORY.visit?.(y, ctx(0))?.yard ?? "", y.land);
    if (!copy) throw new Error("no copy");
    const commands = [
      { do: "saveBlueprint", slot: 1, tiles: belts(y), name: "Secret" },
      { do: "saveYard", slot: 2, name: "Secret too" },
      { do: "namePrint", slot: 1, name: "Still secret" },
      { do: "namePrint", slot: 2, name: "" },
      // Renamed, then kept over, pasted over and thrown away: the same commands the page hears names for.
      { do: "namePrint", slot: 2, name: "Secret again" },
      { do: "saveBlueprint", slot: 2, tiles: belts(y) },
      { do: "saveYard", slot: 3, name: "Secret three" },
      { do: "namePrint", slot: 3, name: "Secret four" },
      { do: "deleteBlueprint", slot: 3 },
    ];
    for (const raw of commands) {
      const c = F.FACTORY.command({ tick: y.tick, id: `c-${y.rev}`, ...raw });
      if (!c) throw new Error("does not read");
      expect("refused" in F.play(y, c)).toBe(false);
      const told = JSON.parse(JSON.stringify(F.FACTORY.echo?.(y, c)));
      expect(JSON.stringify(told)).not.toContain("ecret");
      expect(told.id).toBe(c.id);
      const heard = F.readCommand(told);
      if (!heard) throw new Error("the echo does not read");
      expect("refused" in F.play(copy, heard)).toBe(false);
      expect(F.check(copy)).toBe(F.check(y));
    }
    expect([F.printName(y, 1), F.printName(copy, 1), F.printName(copy, 2)]).toEqual([
      "Still secret",
      "Blueprint 2",
      "Blueprint 3",
    ]);
  });
});
