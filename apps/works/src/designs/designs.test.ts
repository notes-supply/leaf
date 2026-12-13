/**
 * A member's designs as the page says them (`designs.ts`), against the rules themselves on a yard of
 * their building (`test/factory-yard.ts`): a design is named by what it makes and how fast, with its
 * number only where two are alike; its row is its measurement, its price and the Factories of it that
 * stand; Forget says how many stand before the rules refuse it; a design with no counts yet is being
 * measured; and a refused save's reason is kept for the session until it is put away.
 */
import { expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { keep } from "@sequoia-leaf/factory/test/designed.ts";

import { factoryYard } from "../../test/factory-yard.ts";
import {
  designName,
  designRows,
  designsLit,
  designsOf,
  keepRefused,
  putAwayRefused,
  refusedSaves,
  standsSaid,
} from "./designs.ts";

test("a design is named by what it makes and how fast, and by its number only where another is named alike", () => {
  const { y, block, gears, coils } = factoryYard();
  const named = (id: number): string => {
    const d = designsOf(y).find((o) => o.id === id);
    if (!d) throw new Error("no such design");
    return designName(d, designsOf(y));
  };
  expect([named(gears), named(coils)]).toEqual(["Gears, 30 a minute", "Coils and bulbs, 540 a minute each"]);
  // The same block saved again: two designs alike, told apart by their numbers.
  expect(keep(y, block)).toBeNull();
  const again = designsOf(y).at(-1)?.id ?? -1;
  expect([named(gears), named(again)]).toEqual([
    `Gears, 30 a minute, design ${gears}`,
    `Gears, 30 a minute, design ${again}`,
  ]);
});

test("a design's row is its measurement, its price, and how many Factories of it stand: the newest first", () => {
  const { y, gears, coils } = factoryYard();
  const rows = designRows(y);
  expect(rows.map((r) => r.id)).toEqual([coils, gears]);
  const row = rows.find((r) => r.id === gears);
  const d = designsOf(y).find((o) => o.id === gears);
  if (!row || !d) throw new Error("no gears");
  expect(row.makes.map((m) => [F.ITEM_INFO[m.item]?.name, m.a])).toEqual([["Gear", 30]]);
  expect(new Set(row.takes.map((m) => F.ITEM_INFO[m.item]?.name))).toEqual(new Set(["Brick", "Ingot"]));
  expect([row.w, row.h, row.price, row.stand]).toEqual([d.w, d.h, F.designPrice(d), 4]);
  expect(rows.find((r) => r.id === coils)?.stand).toBe(1);
});

test("Forget says how many Factories stand before the press, and the rules refuse it", () => {
  const { y, gears } = factoryYard();
  expect([standsSaid(0), standsSaid(1), standsSaid(4)]).toEqual([
    null,
    "1 Factory stands: take it up first",
    "4 Factories stand: take them up first",
  ]);
  expect(F.forgetDesign(y, gears)).not.toBeNull();
  expect(designsOf(y).some((d) => d.id === gears)).toBe(true);
});

test("designs are offered where the rules let the yard keep them and its dock has the Factory", () => {
  const { y } = factoryYard();
  expect(y.open.designs).not.toBeNull();
  // Dark: nothing unlocks the Factory in any dock yet.
  expect(designsLit(y)).toBe((y.open.kinds[F.BOX] ?? 0) > 0);
  const kinds = Uint8Array.from(y.open.kinds);
  kinds[F.BOX] = 1;
  expect(designsLit({ ...y, open: { ...y.open, kinds } })).toBe(true);
  expect(designsLit({ ...y, open: { ...y.open, kinds, designs: null } })).toBe(false);
});

test("a design with no counts yet is being measured, named by its number; a refused save's reason is kept until put away", () => {
  const { y, gears } = factoryYard();
  const like = designsOf(y).find((d) => d.id === gears);
  if (!like) throw new Error("no gears");
  y.designs.push({ ...like, id: 9, made: { ...like.made, stamp: "", ins: F.counts(), outs: F.counts() } });
  const [row] = designRows(y);
  expect([row?.id, row?.state, row?.name]).toEqual([9, "measuring", "Design 9"]);
  expect(designRows(y).find((r) => r.id === gears)?.state).toBe("ready");
  // One Leaf's measure refused: its row says why, by its number.
  y.designs.push({ ...like, id: 10, made: { ...like.made, ins: F.counts(), outs: F.counts(), why: "Gear piles up" } });
  expect(designRows(y).find((r) => r.id === 10)).toMatchObject({
    state: "refused",
    name: "Design 10",
    why: "Gear piles up",
  });

  putAwayRefused();
  keepRefused("There is nothing here to save");
  keepRefused("It never settles: no two 12 minutes of it run alike");
  expect(refusedSaves().map((r) => r.why)).toEqual([
    "It never settles: no two 12 minutes of it run alike",
    "There is nothing here to save",
  ]);
  putAwayRefused(refusedSaves()[0]?.n);
  expect(refusedSaves().map((r) => r.why)).toEqual(["There is nothing here to save"]);
  putAwayRefused();
  expect(refusedSaves()).toEqual([]);
});
