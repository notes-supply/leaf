/**
 * Blueprint codes (`code.ts`): a kept blueprint as text a player copies and pastes elsewhere, the same
 * text for the same blueprint, and the command that keeps a pasted one in a place (`pasteBlueprint`).
 * The rules read the code, here as on Leaf: it is a blueprint only if Save could have kept it, and it
 * is held to the place's limits as Save is, but not to what the yard has unlocked: that is placing's
 * to refuse. The lengths of real blueprints' codes are printed.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { benchBlock, designYard, gearMill, keep, put as build } from "./designed.ts";
import { bareLand } from "./land.ts";
import { freshPrints, give, must, staged } from "./yards.ts";

const NOT = { refused: "cannot_paste_blueprint", why: "That is not a blueprint code" };

/** A yard on a bare land of 48 by 30 at a tier, every goal below it done. */
const bare = (tier: number, seed = 1): F.Yard => F.create({ land: bareLand(48, 30, [], [44, 4]), tier, seed });

/** Builds a piece through a command off the wire, as a player does. */
const put = (y: F.Yard, kind: string, x: number, z: number, dir = 0, more: Record<string, unknown> = {}): void =>
  must(y, { do: "build", kind, x, y: z, dir, ...more });

/** A yard at tier 5 with a little of everything a blueprint keeps, kept in place 0. */
function kept(): F.Yard {
  const y = bare(5);
  put(y, "belt", 2, 2, 0, { grade: 3 });
  put(y, "splitter", 3, 2, 0, { grade: 2 });
  must(y, { do: "way", way: 1, open: false, x: 3, y: 2 });
  must(y, { do: "first", way: 2, x: 3, y: 2 });
  put(y, "sorter", 4, 2, 0, { right: true });
  must(y, { do: "sort", item: "plank", x: 4, y: 2 });
  must(y, { do: "build", kind: "tunnel", x: 5, y: 2, dir: 0 });
  put(y, "crate", 2, 4);
  must(y, { do: "crate", open: false, x: 2, y: 4 });
  put(y, "bench", 3, 4, 1);
  must(y, { do: "recipe", item: "tool", x: 3, y: 4 });
  must(y, { do: "paint", tint: 4, x: 2, y: 2 });
  must(y, { do: "saveBlueprint", slot: 0, tiles: F.within(y, 2, 2, 10, 4) });
  return y;
}

/** The code `F.blueprintCode` gives for a place's blueprint; it throws if there is none. */
function codeIn(y: F.Yard, slot: number): string {
  const print = y.blueprints[slot];
  const code = print ? F.blueprintCode(print) : null;
  if (code === null) throw new Error(`no code for place ${slot}`);
  return code;
}

/** A code for a blueprint's bytes written by hand, packed as a kept yard packs them, with their check. */
const handCode = (bytes: readonly number[]): string => F.packedCode(Uint8Array.from(bytes));

const packed = (...bytes: number[]) => F.toBase64(Uint8Array.from(bytes));
const floorCode = (text: string) => "wb3." + F.packedCode(new TextEncoder().encode(text)).slice(F.CODE_PREFIX.length);

const paste = (y: F.Yard, slot: number, code: string): ReturnType<typeof F.play> =>
  give(y, { do: "pasteBlueprint", slot, code });
/** A code off the wire, in a command to keep it in place 0. */
const read = (code: unknown): F.Command | null => F.readCommand({ tick: 0, do: "pasteBlueprint", slot: 0, code });
/** The pieces on the area `kept` keeps a blueprint of. */
const keptArea = (y: F.Yard): F.Piece[] => F.piecesAt(y, F.within(y, 2, 2, 10, 4));

/** A yard on a bare land of 56 by 40 with every goal done, the plan room and the plan archive among them. */
function big(): F.Yard {
  const y = F.create({ land: bareLand(56, 40, [], [52, 4]), tier: 6, seed: 1 });
  y.open = F.openOf([...F.ALL_GOALS]);
  return y;
}
/** How long a command is on the wire, with a tick and the longest id. */
const command = (c: Record<string, unknown>): number => JSON.stringify({ ...c, tick: 1e12, id: "x".repeat(40) }).length;

describe("a blueprint's code", () => {
  test("is the same each time for the same blueprint, and pasted in another yard keeps that blueprint", () => {
    const a = kept();
    const code = codeIn(a, 0);
    expect(code.startsWith(F.CODE_PREFIX)).toBe(true);
    expect(codeIn(a, 0)).toBe(code);
    // Saved again from the same pieces, it is the same code.
    must(a, { do: "saveBlueprint", slot: 1, tiles: F.within(a, 2, 2, 10, 4) });
    expect(codeIn(a, 1)).toBe(code);
    const b = bare(5, 2);
    must(b, { do: "pasteBlueprint", slot: 3, code });
    expect(b.blueprints[3]).toEqual(a.blueprints[0] ?? null);
    expect(codeIn(b, 3)).toBe(code);
    // Set down, it stands as the pieces it was kept from, everything they were set to with them.
    must(b, { do: "placeBlueprint", slot: 3, turns: 0, x: 2, y: 2 });
    expect(keptArea(b)).toEqual(keptArea(a));
  });

  test("keeps a Modular Machine's floor when pasted into another yard", () => {
    const a = designYard();
    const { tile, floor } = gearMill(a);
    build(floor, "splitter", 2, 3, 0);
    expect(F.setSharesAt(floor, 2, 3, F.packShares([2, 1, 0], true))).toBeNull();
    F.setClocks(a, [tile], { n: 2, d: 3 });
    F.setClocks(floor, [F.at(floor, 9, 7)], { n: 1, d: 2 });
    must(a, { do: "saveFactory", site: floor.site, name: "Gears", price: 0, version: 0, update: [] });
    expect(keep(a, benchBlock(a))).toBeNull();
    put(a, "box", 32, 15, 0, { design: 1 });
    must(a, { do: "saveBlueprint", slot: 0, tiles: [F.at(a, 37, 15), tile, F.at(a, 32, 15)] });
    const code = codeIn(a, 0);
    const b = designYard();
    must(b, { do: "pasteBlueprint", slot: 1, code });
    expect(b.blueprints[1]).toEqual(a.blueprints[0] ?? null);
    expect(codeIn(b, 1)).toBe(code);
    expect(F.decode(F.encode(b), b.land)?.blueprints[1]).toEqual(a.blueprints[0] ?? null);
  });

  test("placing a pasted floor checks both unlocks and the full price, and brings no goods", () => {
    const a = designYard();
    const { tile, floor } = gearMill(a);
    build(floor, "crate", 2, 3, 0);
    F.put(floor.holders, F.holderOf(floor, F.at(floor, 2, 3)), F.item("ore"));
    must(a, { do: "saveBlueprint", slot: 0, tiles: [tile] });
    const b = designYard();
    must(b, { do: "pasteBlueprint", slot: 0, code: codeIn(a, 0) });
    const price = F.priceOf(b, F.piecesAt(a, [tile]), true);
    const place = { do: "placeBlueprint", slot: 0, turns: 2, x: 32, y: 12, tick: b.tick } as const;
    const before = F.encode(b);
    for (const kind of [F.FACTORY1, F.BENCH]) {
      const open = b.open;
      const kinds = Uint8Array.from(open.kinds);
      kinds[kind] = 0;
      b.open = { ...open, kinds };
      expect(F.play(b, { ...place, price })).toHaveProperty("refused");
      b.open = open;
    }
    expect(F.play(b, place)).toHaveProperty("refused");
    expect(F.play(b, { ...place, price: price - 1 })).toHaveProperty("refused");
    expect(F.play(b, { ...place, price }, price - 1)).toHaveProperty("refused");
    expect(F.encode(b)).toBe(before);
    const did = F.play(b, { ...place, price }, price);
    expect("coins" in did && did.coins?.at(-1)?.amount).toBe(-price);
    const copy = F.roomAtTile(b, F.at(b, 32, 12))?.floor;
    if (!copy) throw new Error("Missing floor");
    expect(copy.kind).toEqual(floor.kind);
    expect(F.held(copy.holders, F.holderOf(copy, F.at(copy, 2, 3)), F.item("ore"))).toBe(0);
  });

  test("the largest floor fits in one paste, and a selection too large to share gets no code", () => {
    const y = designYard();
    const size = F.FACTORY_SIZES[2];
    const tiles = [];
    for (const x of [38, 32]) {
      build(y, size.kind, x, 15, 0);
      const tile = F.at(y, x, 15);
      const floor = F.roomAtTile(y, tile)?.floor;
      if (!floor) throw new Error("Missing floor");
      for (let z = 1; z <= size.h; z++) {
        for (let i = 1; i <= size.w; i++) build(floor, "belt", i, z, 0, 3);
        F.paint(floor, F.at(floor, 1, z), 1);
      }
      tiles.push(tile);
      must(y, { do: "saveBlueprint", slot: tiles.length - 1, tiles });
    }
    const code = codeIn(y, 0);
    const request = { do: "pasteBlueprint", slot: 2, code };
    console.log(`Full ${size.w} by ${size.h} floor: ${code.length} characters, ${command(request)} with command`);
    expect(code.length).toBeLessThanOrEqual(F.CODE_MOST);
    expect(command(request)).toBeLessThan(15_500);
    must(y, request);
    expect(y.blueprints[2]).toEqual(y.blueprints[0] ?? null);
    expect(y.blueprints[1]?.interiors).toHaveLength(2);
    expect(y.blueprints[1] && F.blueprintCode(y.blueprints[1])).toBeNull();
  });

  test("a shared factory floor keeps the machine and drops only its retired setting", () => {
    const floor = { index: 0, walls: true, plan: 0, version: 0, pieces: packed(F.WORKSHOP, 1, 1, 64, 140) };
    const plan = { print: packed(F.FACTORY1, 0, 0, 0), interiors: [floor] };
    const code = floorCode(JSON.stringify(plan));
    expect(F.codePieces(code)?.[0]?.interior?.pieces).toEqual([{ kind: F.WORKSHOP, x: 1, y: 1, dir: 0, span: 0 }]);
    expect(F.codePrint(floorCode(JSON.stringify({ ...plan, extra: true })))).toBeNull();
    expect(F.codePrint(handCode([F.WORKSHOP, 0, 0, 64, 147]))).toBeNull();
  });

  test("a damaged or malformed floor never replaces a blueprint, even with a matching check", () => {
    const y = kept();
    const before = y.blueprints[0];
    const belt = [F.BELT, 1, 1, 0];
    const floor = { index: 0, walls: true, plan: 0, version: 0, pieces: packed(...belt) };
    const plan = { print: packed(F.FACTORY1, 0, 0, 0), interiors: [floor] };
    const changeFloor = (change: Record<string, unknown>) =>
      floorCode(JSON.stringify({ ...plan, interiors: [{ ...floor, ...change }] }));
    const code = floorCode(JSON.stringify(plan));
    expect(F.codePieces(code)?.[0]?.interior?.pieces).toHaveLength(1);
    for (const bad of [
      code.slice(0, -1),
      code + "A",
      "wb4." + code.slice(4),
      floorCode("{"),
      floorCode(JSON.stringify({ ...plan, print: packed(F.BELT, 0, 0, 0) })),
      floorCode(JSON.stringify({ ...plan, interiors: [floor, floor] })),
      changeFloor({ index: 1 }),
      changeFloor({ plan: 1 }),
      changeFloor({ goods: [1] }),
      changeFloor({ pieces: packed(F.BELT, 1) }),
      changeFloor({ pieces: packed(F.FACTORY1, 1, 1, 0) }),
      changeFloor({ pieces: packed(F.BOX, 2, 2, 0) }),
      changeFloor({ pieces: packed(...belt, ...belt) }),
      changeFloor({ pieces: packed(F.BELT, 1, 1, 4, 2) }),
      changeFloor({ pieces: packed(F.TUNNEL, 17, 1, 4, 1) }),
    ]) {
      expect(F.codePrint(bad)).toBeNull();
      expect(paste(y, 0, bad)).toEqual(NOT);
    }
    expect(F.codePrint(code + "x".repeat(F.CODE_MOST))).toBeNull();
    expect(y.blueprints[0]).toBe(before ?? null);
  });

  test("is pasted with spaces and line breaks around it or in it", () => {
    const code = codeIn(kept(), 0);
    const b = bare(5, 2);
    must(b, { do: "pasteBlueprint", slot: 0, code: `  ${code.slice(0, 9)}\n${code.slice(9)}\n` });
    expect(codeIn(b, 0)).toBe(code);
  });

  test("cut short by any number of characters, or with one changed, is not a code: not even of fewer pieces", () => {
    const code = codeIn(kept(), 0);
    const b = bare(5, 2);
    for (let cut = 1; cut < code.length - F.CODE_PREFIX.length; cut++)
      expect([cut, paste(b, 0, code.slice(0, -cut))]).toEqual([cut, NOT]);
    const at = F.CODE_PREFIX.length + 10;
    const other = code[at] === "A" ? "B" : "A";
    expect(paste(b, 0, `${code.slice(0, at)}${other}${code.slice(at + 1)}`)).toEqual(NOT);
    expect(b.blueprints[0]).toBeNull();
  });

  test("says how many bytes of pieces follow it, so no code cut short is ever the code of fewer pieces", () => {
    const code = codeIn(kept(), 0);
    const bytes = Buffer.from(code.slice(F.CODE_PREFIX.length), "base64");
    expect(((bytes[3] ?? 0) << 8) + (bytes[4] ?? 0)).toBe(bytes.length - 5);
    // The same pieces, said to be one byte more than follow, with their own check: not a code.
    const longer = Uint8Array.from(bytes);
    longer[4] = (bytes[4] ?? 0) + 1;
    expect(paste(bare(5, 2), 0, F.CODE_PREFIX + Buffer.from(longer).toString("base64").replace(/=+$/, ""))).toEqual(
      NOT,
    );
  });

  test("is none for a plan of the whole yard, which goes back where it was taken", () => {
    const y = kept();
    y.open = F.openOf([...F.ALL_GOALS]);
    must(y, { do: "saveYard", slot: 2 });
    const print = y.blueprints[2];
    expect(print?.whole).toBe(true);
    expect(print && F.blueprintCode(print)).toBeNull();
  });

  test("pasted, replaces what the place kept; a broken code is refused with one sentence and keeps nothing", () => {
    const a = kept();
    const code = codeIn(a, 0);
    const b = bare(5, 2);
    put(b, "mill", 6, 6);
    must(b, { do: "saveBlueprint", slot: 1, tiles: F.within(b, 6, 6, 6, 6) });
    const before = b.blueprints[1];
    for (const broken of [
      "",
      "hello",
      F.CODE_PREFIX,
      `${F.CODE_PREFIX}!!!!`,
      `wb2${code.slice(3)}`,
      code.slice(0, -3),
      `${code}A`,
      `${code}==`,
      code.toUpperCase(),
    ])
      expect(paste(b, 1, broken)).toEqual(NOT);
    expect(b.blueprints[1]).toBe(before ?? null);
    must(b, { do: "pasteBlueprint", slot: 1, code });
    expect(b.blueprints[1]).toEqual(a.blueprints[0] ?? null);
  });

  test("is a blueprint only as Save keeps one: every part of every piece, from the corner of its box, one piece a tile", () => {
    const b = bare(5, 2);
    const kinds = F.kind;
    const belt = kinds("belt");
    // A belt at the corner, going right: a code of its own, as Save would keep it.
    expect(paste(b, 0, handCode([belt, 0, 0, 0]))).not.toHaveProperty("refused");
    for (const bytes of [
      // Of no kind, or the depot.
      [200, 0, 0, 0],
      [kinds("depot"), 0, 0, 0],
      // Not from the corner of its box.
      [belt, 1, 0, 0],
      [belt, 0, 2, 0],
      // Two on one tile; a tunnel coming up on another piece.
      [belt, 0, 0, 0, belt, 0, 0, 1],
      [kinds("tunnel"), 0, 0, 4, 1, belt, 2, 0, 0],
      // A span on a belt; a tunnel with none, or further than any tunnel goes.
      [belt, 0, 0, 4, 2],
      [kinds("tunnel"), 0, 0, 0],
      [kinds("tunnel"), 0, 0, 4, F.SPAN_MOST + 1],
      // Colour on a mill, or past the colours.
      [kinds("mill"), 0, 0, 8, 1],
      [belt, 0, 0, 8, F.TINTS + 1],
      // A grade on a pylon, above the top, or a grade 1 said.
      [kinds("pylon"), 0, 0, 128, 2],
      [belt, 0, 0, 128, F.TOP + 1],
      [belt, 0, 0, 128, 1],
      // Ways on a belt; a splitter putting first a way it has shut; a sorter's left said.
      [belt, 0, 0, 16, 1],
      [kinds("splitter"), 0, 0, 16, F.packWays(2, 2, 0)],
      [kinds("sorter"), 0, 0, 16, F.packWays(0, 2, 0)],
      // A recipe on a belt, or one its machine does not make; a belt shut as a crate is.
      [belt, 0, 0, 64, F.item("plank")],
      [kinds("bench"), 0, 0, 64, F.item("plank")],
      [belt, 0, 0, 32],
      // Bytes left over.
      [belt, 0, 0, 0, belt],
    ])
      expect([bytes, paste(b, 0, handCode(bytes))]).toEqual([bytes, NOT]);
  });

  test("pasted, is held to the place's limits as Save is: how many pieces, how big, which places there are", () => {
    const wide = bare(5);
    for (let x = 1; x <= 20; x++) put(wide, "belt", x, 2);
    must(wide, { do: "saveBlueprint", slot: 0, tiles: F.within(wide, 1, 2, 20, 2) });
    expect(F.codePieces(codeIn(wide, 0))?.length).toBe(20);
    const many = bare(5);
    for (let z = 2; z < 22; z++) for (let x = 1; x < 11; x++) put(many, "belt", x, z);
    must(many, { do: "saveBlueprint", slot: 0, tiles: F.within(many, 1, 2, 10, 21) });
    // A yard of tier 3 keeps one blueprint of up to 150 pieces.
    const small = bare(3, 2);
    expect(small.open.blueprints).toBe(1);
    expect(paste(small, 0, codeIn(many, 0))).toEqual({
      refused: "cannot_paste_blueprint",
      why: "A blueprint holds at most 150 pieces. This is 200",
    });
    expect(paste(small, 1, codeIn(wide, 0))).toEqual({
      refused: "cannot_paste_blueprint",
      why: "There is no such blueprint",
    });
    // Wider than Save keeps: a belt at each end of 33 tiles.
    const belt = F.kind("belt");
    expect(paste(small, 0, handCode([belt, 0, 0, 0, belt, F.BLUEPRINT.w, 0, 0]))).toEqual({
      refused: "cannot_paste_blueprint",
      why: `A blueprint is at most ${F.BLUEPRINT.w} tiles by ${F.BLUEPRINT.h}. This is ${F.BLUEPRINT.w + 1} by 1`,
    });
    expect(F.codeRefusal(small.open, codeIn(many, 0))).toBe("A blueprint holds at most 150 pieces. This is 200");
    expect(F.codeRefusal(small.open, "hello")).toBe("That is not a blueprint code");
    expect(F.codeRefusal(small.open, codeIn(wide, 0))).toBeNull();
    // A yard with no blueprints yet has no place to keep one.
    expect(paste(bare(2), 0, codeIn(wide, 0))).toEqual({
      refused: F.LOCKED,
      why: expect.stringContaining("Planks for a drawing board"),
    });
  });

  test("pasted, keeps pieces the yard has not unlocked; placing it is refused, naming what is locked", () => {
    const a = bare(5);
    put(a, "belt", 2, 2);
    put(a, "sorter", 3, 2);
    must(a, { do: "saveBlueprint", slot: 0, tiles: F.within(a, 2, 2, 3, 2) });
    const b = bare(3, 2);
    expect(F.locked(b.open, { build: F.SORTER })).toContain("Sorter");
    must(b, { do: "pasteBlueprint", slot: 0, code: codeIn(a, 0) });
    expect(give(b, { do: "placeBlueprint", slot: 0, turns: 0, x: 2, y: 2 })).toEqual({
      refused: "cannot_place_blueprint",
      why: expect.stringContaining("Sorter"),
    });
  });

  test("the plan room's box is 40 tiles by 30, 1,200 pieces: kept, pasted, and its longest code and its tiles each fit one command", () => {
    // Before the shelves, 32 by 24; with them, 40 by 25; with the plan room too, 40 by 30.
    expect([F.create({ seed: 1, tier: 4 }).open.box, F.create({ seed: 1, tier: 5 }).open.box, big().open.box]).toEqual([
      { w: 32, h: 24 },
      { w: 40, h: 25 },
      { w: 40, h: 30 },
    ]);
    const y = big();
    for (let z = 1; z <= 30; z++) for (let x = 1; x <= 40; x++) put(y, "belt", x, z, 0, { grade: 3 });
    for (let z = 1; z <= 30; z++) must(y, { do: "paint", tint: 1 + (z % 6), x: 1, y: z });
    const tiles = F.within(y, 1, 1, 40, 30);
    must(y, { do: "saveBlueprint", slot: 5, tiles });
    const code = codeIn(y, 5);
    expect([F.piecesOf(y.blueprints[5]?.pieces ?? new Uint16Array()).length, code.length <= F.CODE_MOST]).toEqual([
      1200,
      true,
    ]);
    must(big(), { do: "pasteBlueprint", slot: 5, code });
    // One tile wider is refused.
    put(y, "belt", 41, 1, 0, { grade: 3 });
    expect(give(y, { do: "saveBlueprint", slot: 4, tiles: F.within(y, 1, 1, 41, 1) })).toMatchObject({
      why: "A blueprint is at most 40 tiles by 30. This is 41 by 1",
    });
    // The longest code there can be, and every tile of the largest box on the guild's land, each in
    // a command under what the page sends alone in one request (15,500 characters, of the 16 KiB Leaf reads).
    const corner = F.LAND.w * F.LAND.h - 40 * 30;
    expect(command({ do: "pasteBlueprint", slot: 5, code: "x".repeat(F.CODE_MOST) })).toBeLessThan(15_500);
    expect(
      command({ do: "saveBlueprint", slot: 5, tiles: Array.from({ length: 1200 }, (_, k) => corner + k) }),
    ).toBeLessThan(15_500);
  });

  test("the shelves' box is 40 tiles by 25, so all 1,000 of their pieces fit, and their line says so", () => {
    const y = F.create({ land: bareLand(56, 40, [], [52, 4]), tier: 5, seed: 1 });
    expect([y.open.blueprints, y.open.pieces, y.open.box]).toEqual([4, 1000, { w: 40, h: 25 }]);
    for (let z = 1; z <= 25; z++) for (let x = 1; x <= 40; x++) put(y, "belt", x, z);
    must(y, { do: "saveBlueprint", slot: 3, tiles: F.within(y, 1, 1, 40, 25) });
    expect(F.piecesOf(y.blueprints[3]?.pieces ?? new Uint16Array()).length).toBe(1000);
    put(y, "belt", 1, 26);
    expect(give(y, { do: "saveBlueprint", slot: 2, tiles: F.within(y, 1, 1, 1, 26) })).toMatchObject({
      why: "A blueprint is at most 40 tiles by 25. This is 1 by 26",
    });
    const line = F.unlockedBy(F.goal("shelves"), F.LAND).find((u) => u.is === "blueprints");
    expect(line?.says).toBe("Keep 4 blueprints of up to 1,000 pieces each, in a box of up to 40 tiles by 25.");
  });

  test("blueprint capacity rises from 12 to 16 to 24 and the next slot stays locked", () => {
    const archive = F.goal("planarchive");
    const lumps = F.goal("moonlumps");
    const without = F.create({ land: bareLand(56, 40, [], [52, 4]), tier: 8, seed: 1 });
    without.open = F.openOf(F.ALL_GOALS.filter((g) => g !== archive && g !== lumps));
    expect([without.open.blueprints, without.open.pieces, without.open.box]).toEqual([12, 1200, { w: 40, h: 30 }]);
    put(without, "belt", 1, 1);
    expect(give(without, { do: "saveBlueprint", slot: 12, tiles: F.within(without, 1, 1, 1, 1) })).toEqual({
      refused: "cannot_save_blueprint",
      why: "There is no such blueprint",
    });
    const archived = F.create({ land: bareLand(56, 40, [], [52, 4]), tier: 8, seed: 1 });
    archived.open = F.openOf(F.ALL_GOALS.filter((g) => g !== lumps));
    expect(archived.open.blueprints).toBe(16);
    const y = big();
    expect([y.open.blueprints, y.open.pieces, y.open.box]).toEqual([24, 1200, { w: 40, h: 30 }]);
    put(y, "belt", 1, 1);
    for (let slot = 0; slot < 24; slot++) must(y, { do: "saveBlueprint", slot, tiles: F.within(y, 1, 1, 1, 1) });
    expect(F.readCommand({ tick: 0, do: "saveBlueprint", slot: 24, tiles: [0] })).toBeNull();
    const line = F.unlockedBy(archive, F.LAND).find((u) => u.is === "blueprints");
    expect(line?.says).toBe("Keep 16 blueprints of up to 1,200 pieces each, in a box of up to 40 tiles by 30.");
    expect(F.unlockedBy(lumps, F.LAND).find((u) => u.is === "blueprints")?.says).toBe(
      "Keep 24 blueprints of up to 1,200 pieces each, in a box of up to 40 tiles by 30.",
    );
  });

  test("a yard is kept as the same text whether its blueprints' kept text is made again or reused: saved, edited, renamed, cleared, pasted", () => {
    const y = big();
    for (let z = 1; z <= 30; z++)
      for (let x = 1; x <= 40; x++) put(y, "belt", x, z, (x + z) % 4, { grade: 1 + (x % 3) });
    for (let z = 1; z <= 30; z += 4) must(y, { do: "paint", tint: 1 + (z % 6), x: 1, y: z });
    for (let slot = 0; slot < 11; slot++)
      must(y, { do: "saveBlueprint", slot, tiles: F.within(y, 1, 1, 40 - slot * 3, 30 - slot * 2) });
    must(y, { do: "saveYard", slot: 11 });
    const same = (): void => expect(F.encode(y)).toBe(F.encode(freshPrints(y)));
    F.encode(y);
    same();
    must(y, { do: "saveBlueprint", slot: 3, tiles: F.within(y, 5, 5, 9, 9) });
    same();
    must(y, { do: "namePrint", slot: 2, name: "Glass line" });
    same();
    must(y, { do: "deleteBlueprint", slot: 5 });
    same();
    must(y, { do: "pasteBlueprint", slot: 5, code: codeIn(y, 0) });
    same();
  });

  test("off the wire, is text no longer than the longest code there can be", () => {
    expect(read("anything")).toMatchObject({ do: "pasteBlueprint", slot: 0, code: "anything" });
    expect(read("x".repeat(F.CODE_MOST))).not.toBeNull();
    expect(read("x".repeat(F.CODE_MOST + 1))).toBeNull();
    expect(read(12)).toBeNull();
    // Kept on the page's copy, as Leaf reads it: a code longer than that, spaces and all, is no code.
    expect(F.codePieces(`${" ".repeat(F.CODE_MOST)}${F.CODE_PREFIX}AAAA`)).toBeNull();
    expect(F.readCommand({ tick: 0, do: "pasteBlueprint", slot: F.BLUEPRINTS_MOST, code: "x" })).toBeNull();
  });

  test("of real blueprints, small and largest: their lengths, printed", () => {
    const y = staged("large");
    // The busiest box a blueprint may be in the staged yard (most pieces), a small one, and the
    // largest blueprint there can be: every tile of the box a graded, painted belt.
    let most = { tiles: [] as number[], x: 0, z: 0 };
    for (let z = 0; z + F.BLUEPRINT.h <= y.land.h; z += 4)
      for (let x = 0; x + F.BLUEPRINT.w <= y.land.w; x += 4) {
        const tiles = F.within(y, x, z, x + F.BLUEPRINT.w - 1, z + F.BLUEPRINT.h - 1);
        if (tiles.length > most.tiles.length) most = { tiles, x, z };
      }
    y.open = F.openOf([...F.ALL_GOALS]);
    must(y, { do: "saveBlueprint", slot: 0, tiles: most.tiles });
    const full = bare(5);
    full.open = F.openOf([...F.ALL_GOALS]);
    for (let z = 1; z <= F.BLUEPRINT.h; z++)
      for (let x = 1; x <= F.BLUEPRINT.w; x++) put(full, "belt", x, z, 0, { grade: 3 });
    for (let z = 1; z <= F.BLUEPRINT.h; z++) must(full, { do: "paint", tint: 1 + (z % 6), x: 1, y: z });
    must(full, { do: "saveBlueprint", slot: 0, tiles: F.within(full, 1, 1, F.BLUEPRINT.w, F.BLUEPRINT.h) });
    const small = kept();
    const lengths = {
      small: [F.piecesOf(small.blueprints[0]?.pieces ?? new Uint16Array()).length, codeIn(small, 0).length],
      busiest: [F.piecesOf(y.blueprints[0]?.pieces ?? new Uint16Array()).length, codeIn(y, 0).length],
      full: [F.piecesOf(full.blueprints[0]?.pieces ?? new Uint16Array()).length, codeIn(full, 0).length],
    };
    console.log(`Blueprint codes, [pieces, characters]: ${JSON.stringify(lengths)}`);
    // Each reads back as the pieces it was written from.
    for (const from of [small, y, full])
      expect(F.codePieces(codeIn(from, 0))).toEqual(F.piecesOf(from.blueprints[0]?.pieces ?? new Uint16Array()));
    expect(lengths.full[0]).toBe(F.BLUEPRINT.w * F.BLUEPRINT.h);
    expect(lengths.full[1]).toBeLessThanOrEqual(F.CODE_MOST);
    for (const [, chars] of Object.values(lengths)) expect(chars).toBeLessThanOrEqual(F.CODE_MOST);
  });
});
