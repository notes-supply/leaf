/**
 * An outpost's offer in the player's own numbers (`src/worth.ts`, `docs/COUNTRY.md` 10): for each of
 * its town's two things, what their yards dig of it a minute, what their tier wants a minute, and what
 * the land would add by the house and on every plot; nothing-wants-it-yet where a later tier first
 * wants it; and when a thing is first wanted where the page knows nothing of the player.
 */
import { describe, expect, it } from "bun:test";

import * as F from "../src/index.ts";

const CRYSTAL = F.item("crystal");

/** An outpost's land: the house's plot of 24 by 18 with 4 tiles of star crystal by the house, and east of it a plot with 186 more. */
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
  it("says what this player's home digs, what their tier wants and what the land would add, a minute each; and that nothing wants coal before tier 9", () => {
    const y = F.create({ seed: 1, tier: 7 });
    // The home holds Skyfall Edge, the guild land's crystal by the cheapest.
    const skyfall = F.plotNamed(y.land, "skyfall");
    if (skyfall === null) throw new Error("no Skyfall Edge");
    y.plots.push(skyfall);
    const rate = F.gathers(CRYSTAL, y.open.kinds[F.GATHERING] ?? 0);
    const [dig, house, all] = [owned(y, CRYSTAL) * rate, 4 * rate, 190 * rate].map((v) => Math.round(v));
    if (dig === undefined) throw new Error("no number");
    const want = Math.round(F.wantedPerMinute(7, CRYSTAL) ?? 0);
    expect(want).toBeGreaterThan(dig);
    expect(F.outpostWords(y, LAND, ["crystal", "coal"])).toEqual([
      `Star crystal: your home digs ${dig} a minute; tier 7 wants ${want}. This land: ${house} by the house, up to ${all} more.`,
      "Coal: your home digs 0; nothing wants it before tier 9.",
    ]);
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
    expect(F.outpostWords(y, LAND, ["stone"])[0]).toMatch(
      /^Stone: your home digs \d+ a minute; first wanted at tier 0\. This land: 0 by the house, up to 0 more\.$/,
    );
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
