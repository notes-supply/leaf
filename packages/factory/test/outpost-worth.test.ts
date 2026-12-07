/**
 * An outpost's offer in the player's own numbers (`src/worth.ts`, `docs/COUNTRY.md` 10): for each of
 * its town's two things, what their yards dig of it a minute, what their tier wants a minute, that
 * their home already digs more than that where it does, and what the land holds as they would dig it:
 * the tiles by the house and what they give, the tiles left to clear and what one gives;
 * nothing-wants-it-yet where a later tier first wants it; and when a thing is first wanted where the
 * page knows nothing of the player.
 */
import { describe, expect, it } from "bun:test";

import { num } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";

const CRYSTAL = F.item("crystal");
const STONE = F.item("stone");

/** An outpost's land: the house's plot of 24 by 18 with 4 tiles each of star crystal and stone by the house, and east of it a plot with 186 more crystal and 28 more stone. */
function crystalLand(): F.Land {
  const [w, h] = [40, 18];
  const plot = Uint8Array.from({ length: w * h }, (_, i) => (i % w < 24 ? 0 : 1));
  const deposit = new Uint8Array(w * h).fill(F.NONE);
  for (const [x, y] of [
    [16, 9],
    [17, 9],
    [16, 10],
    [17, 10],
  ] as const)
    deposit[y * w + x] = CRYSTAL;
  for (let k = 0; k < 186; k++) deposit[(1 + Math.floor(k / 14)) * w + 25 + (k % 14)] = CRYSTAL;
  for (const [x, y] of [
    [19, 9],
    [20, 9],
    [19, 10],
    [20, 10],
  ] as const)
    deposit[y * w + x] = STONE;
  for (let k = 0; k < 28; k++) deposit[(15 + Math.floor(k / 14)) * w + 25 + (k % 14)] = STONE;
  const plots = [
    { id: "yard", name: "The Outpost", why: "", price: 0, ring: 0, step: 0 },
    { id: "glitter", name: "Glitter Rise", why: "", price: 1000, ring: 2, step: 5 },
  ];
  const parts = {
    w,
    h,
    deposit,
    water: new Uint8Array(w * h),
    trunk: new Uint8Array(w * h),
    plot,
    plots,
    depot: [12, 9] as const,
  };
  const text = F.landText(parts);
  const made = F.landFromRecord(text, new Bun.CryptoHasher("sha256").update(text).digest("hex"));
  if (!made) throw new Error("no land");
  return made;
}
const LAND = crystalLand();

/** Tiles of a thing on a yard's own plots, counted here. */
const owned = (y: F.Yard, n: number): number =>
  Array.from(y.land.deposit.keys()).filter((i) => y.land.deposit[i] === n && y.plots.some((p) => p === y.land.plot[i]))
    .length;

describe("an outpost's offer", () => {
  it("for a thing the home is short of, says what it digs, what the tier wants, and the land as it would be dug: the tiles by the house and what they give, the tiles to clear and what one gives", () => {
    const y = F.create({ seed: 1, tier: 7 });
    // The home holds Skyfall Edge, the guild land's crystal by the cheapest.
    const skyfall = F.plotNamed(y.land, "skyfall");
    if (skyfall === null) throw new Error("no Skyfall Edge");
    y.plots.push(skyfall);
    const [grade, rate] = [y.open.kinds[F.GATHERING] ?? 0, F.gathers(CRYSTAL, y.open.kinds[F.GATHERING] ?? 0)];
    expect([grade, rate]).toEqual([3, 0.8]);
    const dig = owned(y, CRYSTAL) * rate;
    const want = Math.round(F.wantedPerMinute(7, CRYSTAL) ?? 0);
    expect(want).toBeGreaterThan(dig);
    expect(F.outpostWords(y, LAND, ["crystal"])).toEqual([
      `Star crystal: your home digs ${num(dig)} a minute; tier 7 wants ${want}. This land: 4 tiles by the house (3.2 a minute) and 186 more to clear; a tile gives 0.8 a minute with a grade III gatherer.`,
    ]);
  });

  it("for a thing the home already digs more of than the tier wants, says so first and plainly, then what the land holds", () => {
    const y = F.create({ seed: 1, tier: 7 });
    // The yard plot's 8 stone tiles at 80 a minute each, against tier 7's 89.
    expect([owned(y, STONE), Math.round(F.wantedPerMinute(7, STONE) ?? 0)]).toEqual([8, 89]);
    expect(F.outpostWords(y, LAND, ["stone"])).toEqual([
      "Stone: your home digs 640 a minute; tier 7 wants 89. Your home already digs more stone than tier 7 wants. This land: 4 tiles by the house (320 a minute) and 28 more to clear.",
    ]);
  });

  it("for a thing nothing wants yet, says only that, and nothing of the land", () => {
    const y = F.create({ seed: 1, tier: 7 });
    expect(F.outpostWords(y, LAND, ["coal"])).toEqual(["Coal: your home digs 0; nothing wants it before tier 9."]);
  });

  it("counts every yard the player holds, and says so", () => {
    const y = F.create({ seed: 1, tier: 8 });
    F.addOutpost(y, LAND, 54_001);
    // The outpost's house plot is the player's: its 4 crystals are dug already.
    const rate = F.gathers(CRYSTAL, y.open.kinds[F.GATHERING] ?? 0);
    expect(F.worthOf(y, LAND, CRYSTAL).dig).toBeCloseTo((owned(y, CRYSTAL) + 4) * rate, 6);
    expect(F.outpostWords(y, LAND, ["crystal"])[0]).toStartWith("Star crystal: your yards dig ");
  });

  it("before tier 5, whose lengths are not pitched, says when a thing is first wanted; and where nothing of the player is known, only that", () => {
    const y = F.create({ seed: 1, tier: 4 });
    expect(F.outpostWords(y, LAND, ["crystal"])).toEqual([
      "Star crystal: your home digs 0; nothing wants it before tier 7.",
    ]);
    const grade = y.open.kinds[F.GATHERING] ?? 0;
    const rate = F.gathers(STONE, grade);
    expect(F.outpostWords(y, LAND, ["stone"])).toEqual([
      `Stone: your home digs ${owned(y, STONE) * rate} a minute; first wanted at tier 0. This land: 4 tiles by the house (${4 * rate} a minute) and 28 more to clear; a tile gives ${rate} a minute with a grade ${F.numeral(grade)} gatherer.`,
    ]);
    expect([F.firstWantedWords(F.item("coal")), F.firstWantedWords(CRYSTAL)]).toEqual([
      "Coal: first wanted at tier 9.",
      "Star crystal: first wanted at tier 7.",
    ]);
  });

  it("wants a minute what a tier's goals want, all the way down, over the tier's length as it is pitched", () => {
    const target = F.TIER_TARGETS[7];
    if (!target) throw new Error("no tier 7");
    expect(F.wantedPerMinute(4, CRYSTAL)).toBeNull();
    expect(F.wantedPerMinute(6, CRYSTAL)).toBe(0);
    expect(F.wantedPerMinute(7, CRYSTAL) ?? 0).toBeGreaterThan(0);
    expect(F.wantedPerMinute(9, F.item("coal")) ?? 0).toBeGreaterThan(F.wantedPerMinute(8, F.item("coal")) ?? 1);
  });
});
