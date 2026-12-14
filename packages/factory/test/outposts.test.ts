/**
 * A player's state of several yards (`src/outposts.ts`): a home and outposts
 * ticked together equal each ticked alone where nothing is shared, and differ exactly where something
 * is; kept, read back and equal; a command to each, and Undo in each.
 */
import { describe, expect, it } from "bun:test";

import { CASE_LAND } from "../review/cases.ts";
import { ENTRY_FLAGS } from "../src/history.ts";
import * as F from "../src/index.ts";
import { namesOnto } from "../src/printname.ts";
import { delivering, give, must } from "./yards.ts";

/** An hour of ticks. */
const HOUR = 36_000;

/**
 * A land for an outpost, as a record: one plot of 48 by 36 tiles, the depot's place in the middle (an
 * outpost has none: power reaches out from its place, as from a depot's), resin to the west, ore to the
 * north-east and a stream to the east, all within that reach.
 */
function outpostLand(stream: number): F.Land {
  const [w, h] = [48, 36];
  const n = w * h;
  const deposit = new Uint8Array(n).fill(F.NONE);
  const water = new Uint8Array(n);
  for (let y = 16; y < 21; y++) for (let x = 18; x < 20; x++) deposit[y * w + x] = F.item("resin");
  for (let y = 12; y < 14; y++) for (let x = 26; x < 28; x++) deposit[y * w + x] = F.item("ore");
  for (let y = 0; y < h; y++) water[y * w + stream] = 1;
  const plots = [{ id: "yard", name: "The Yard", why: "", price: 0, ring: 0, step: 0 }];
  const text = F.landText({
    w,
    h,
    deposit,
    water,
    trunk: new Uint8Array(n),
    plot: new Uint8Array(n),
    plots,
    depot: [24, 18],
  });
  const land = F.landFromRecord(text, new Bun.CryptoHasher("sha256").update(text).digest("hex"));
  if (!land) throw new Error("the outpost's land does not read back");
  return land;
}
const LANDS = [outpostLand(28), outpostLand(29)];
const lands = (): F.Lands => new Map(LANDS.map((l) => [l.id ?? "", l]));
const [ONE, TWO] = [91_001, 91_002];

/** What the player's state is made of: which outposts, and whether the oil press is known. */
interface Made {
  readonly one?: boolean;
  readonly two?: boolean;
  readonly oil?: boolean;
}

/**
 * A player: the delivering yard (tier 4, lines into its depot) as the home, and the outposts asked for,
 * each built by commands that name its site: in the first, resin gathered into a mill and on into a
 * crate, by a waterwheel's power (the mill makes lamp oil only once the oil press is known); in the
 * second, ore gathered into a crate. Without `oil`, the home has never known the oil press.
 */
function player({ one = false, two = false, oil = true }: Made): F.Yard {
  const y = delivering(1);
  if (!oil) {
    y.done = y.done.filter((g) => F.GOALS[g]?.id !== "oilpress");
    F.reopen(y);
  }
  if (one) {
    F.addOutpost(y, LANDS[0] ?? F.LAND, ONE);
    for (const c of [
      { do: "build", kind: "wheel", x: 27, y: 18, dir: 0 },
      { do: "build", kind: "gatherer", x: 19, y: 18, dir: 0 },
      { do: "build", kind: "mill", x: 20, y: 18, dir: 0 },
      { do: "build", kind: "crate", x: 21, y: 18, dir: 0 },
    ])
      must(y, { ...c, site: ONE });
  }
  if (two) {
    F.addOutpost(y, LANDS[1] ?? F.LAND, TWO);
    for (const c of [
      { do: "build", kind: "wheel", x: 28, y: 13, dir: 0 },
      { do: "build", kind: "gatherer", x: 26, y: 12, dir: 0 },
      { do: "build", kind: "crate", x: 27, y: 12, dir: 0 },
    ])
      must(y, { ...c, site: TWO });
  }
  return y;
}

/** Runs a state on, every yard of it, tick by tick. */
const run = (y: F.Yard, ticks: number): F.Yard => {
  for (let k = 0; k < ticks; k++) F.step(y);
  return y;
};

type Rec = Record<string, unknown>;
const record = (y: F.Yard): Rec => JSON.parse(F.encode(y));
/** A yard's place as kept: the home's from its record, an outpost's its own record among the home's. */
const homePlace = (y: F.Yard): Rec => {
  const { cells, plots, charge } = record(y);
  return { cells, plots, charge };
};
const outpostPlace = (y: F.Yard, site: number): Rec | undefined => {
  const outposts = record(y)["outposts"];
  return Array.isArray(outposts) ? outposts.find((o: Rec) => o["site"] === site) : undefined;
};
/** A tile of the home's yard plot with nothing on it or under it, where a belt may stand. */
function freeAtHome(y: F.Yard): { readonly x: number; readonly y: number } {
  const plot = F.plotNamed(y.land, "yard");
  const t = y.kind.findIndex(
    (k, i) => k === F.NONE && y.land.plot[i] === plot && y.land.deposit[i] === F.NONE && y.land.water[i] === 0,
  );
  return { x: t % y.land.w, y: Math.floor(t / y.land.w) };
}

/** How many of a thing the crate on a tile of an outpost holds. */
const inCrate = (y: F.Yard, site: number, x: number, z: number, thing: Parameters<typeof F.item>[0]): number => {
  const o = F.yardAt(y, site);
  if (!o) throw new Error(`no outpost ${site}`);
  return F.held(o.holders, F.holderOf(o, F.at(o, x, z)), F.item(thing));
};

describe("a state of several yards", () => {
  it("ticked an hour, each yard is as it is ticked alone where nothing is shared, and differs where the research it shares does", () => {
    const both = run(player({ one: true, two: true }), HOUR);
    const alone = {
      home: run(player({}), HOUR),
      one: run(player({ one: true }), HOUR),
      two: run(player({ two: true }), HOUR),
    };
    expect(homePlace(both)).toEqual(homePlace(alone.home));
    expect(outpostPlace(both, ONE)).toEqual(outpostPlace(alone.one, ONE));
    expect(outpostPlace(both, TWO)).toEqual(outpostPlace(alone.two, TWO));
    // The ore came in, and the oil was made, for an hour.
    expect([inCrate(both, TWO, 27, 12, "ore") > 0, inCrate(both, ONE, 21, 18, "oil") > 0]).toEqual([true, true]);

    // A player who has never known the oil press: the outpost's mill makes no oil, and nothing else of theirs differs.
    const none = run(player({ one: true, two: true, oil: false }), HOUR);
    expect(inCrate(none, ONE, 21, 18, "oil")).toBe(0);
    expect(outpostPlace(none, ONE)).not.toEqual(outpostPlace(both, ONE));
    expect(outpostPlace(none, TWO)).toEqual(outpostPlace(both, TWO));
  });

  it("is kept as one text and read back as itself, on the lands it names", () => {
    const y = run(player({ one: true, two: true }), 600);
    const text = F.encode(y);
    expect(JSON.parse(text)["v"]).toBe(F.OUTPOSTS);
    expect(F.landsNamed(text)).toEqual(LANDS.map((l) => l.id ?? ""));
    const back = F.decode(text, lands());
    if (!back) throw new Error("the state does not read back");
    expect([F.encode(back), F.check(back)]).toEqual([text, F.check(y)]);
    expect(back.outposts.map((o) => [o.site, o.land.id, o.home === back])).toEqual([
      [ONE, LANDS[0]?.id, true],
      [TWO, LANDS[1]?.id, true],
    ]);
    // Run on, the state and the one read back stay one.
    expect(F.check(run(back, 600))).toBe(F.check(run(y, 600)));
    // An outpost's land not given: the state does not read; one with no outpost is kept as before.
    expect(F.decode(text, new Map([[LANDS[0]?.id ?? "", LANDS[0] ?? F.LAND]]))).toBeNull();
    expect(JSON.parse(F.encode(player({})))["v"]).not.toBe(F.OUTPOSTS);
  });

  it("takes a command in each yard by its site, and refuses one for a site the player has not", () => {
    const y = player({ one: true, two: true });
    const [one, two] = [F.yardAt(y, ONE), F.yardAt(y, TWO)];
    if (!one || !two) throw new Error("no outposts");
    const home = freeAtHome(y);
    const before = y.till;
    must(y, { do: "build", kind: "belt", x: 22, y: 18, dir: 0, site: ONE });
    must(y, { do: "build", kind: "belt", x: 28, y: 12, dir: 0, site: TWO });
    must(y, { do: "build", kind: "belt", ...home, dir: 0 });
    expect([one.kind[F.at(one, 22, 18)], two.kind[F.at(two, 28, 12)], y.kind[F.at(y, home.x, home.y)]]).toEqual([
      F.BELT,
      F.BELT,
      F.BELT,
    ]);
    // Each yard's own tile alone: the other outpost's same tile is as it was. The Coins were the player's.
    expect([one.kind[F.at(one, 28, 12)], two.kind[F.at(two, 22, 18)]]).toEqual([F.NONE, F.NONE]);
    expect(y.till).toBeLessThanOrEqual(before);
    const did = give(y, { do: "build", kind: "belt", x: 22, y: 19, dir: 0, site: 1 });
    expect("refused" in did && did.why).toBe("There is no such yard");
    // The wire says the site, the echo too.
    const c = F.readCommand({ do: "build", kind: "belt", x: 1, y: 1, dir: 0, tick: 0, site: ONE });
    expect(c?.site).toBe(ONE);
    expect(F.FACTORY.echo?.(y, c ?? { do: "collect", tick: 0 })).toMatchObject({ site: ONE });
  });

  it("undoes and redoes each command in its own yard, even after a reload at another site", () => {
    const y = player({ one: true, two: true });
    const [one, two] = [F.yardAt(y, ONE), F.yardAt(y, TWO)];
    if (!one || !two) throw new Error("no outposts");
    const home = freeAtHome(y);
    const [tile, there] = [F.at(one, 22, 20), F.at(y, home.x, home.y)];
    must(y, { do: "build", kind: "belt", x: 22, y: 20, dir: 0, site: ONE, id: "u-1" });
    must(y, { do: "build", kind: "belt", ...home, dir: 0, id: "u-2" });
    must(y, { do: "build", kind: "belt", x: 22, y: 20, dir: 0, site: TWO, id: "u-3" });
    expect(y.history.slice(-3).map((e) => [e.id, e.site])).toEqual([
      ["u-1", ONE],
      ["u-2", null],
      ["u-3", TWO],
    ]);
    // Kept and read back, the entries keep their yards.
    expect(
      F.decode(F.encode(y), lands())
        ?.history.slice(-3)
        .map((e) => e.site),
    ).toEqual([ONE, null, TWO]);
    const stand = (): (number | undefined)[] => [one.kind[tile], y.kind[there], two.kind[tile]];
    must(y, { do: "undo", entry: "u-3", id: "r-3" });
    expect(stand()).toEqual([F.BELT, F.BELT, F.NONE]);
    must(y, { do: "undo", entry: "u-2", id: "r-2" });
    expect(stand()).toEqual([F.BELT, F.NONE, F.NONE]);
    must(y, { do: "undo", entry: "u-1", id: "r-1" });
    expect(stand()).toEqual([F.NONE, F.NONE, F.NONE]);
    const saved = F.decode(F.encode(y), lands());
    if (!saved) throw new Error("could not read back the outposts");
    for (const id of ["r-1", "r-2", "r-3"]) {
      must(y, { do: "redo", entry: id, site: TWO, id: `again-${id}` });
      must(saved, { do: "redo", entry: id, id: `again-${id}` });
      expect(F.check(saved)).toBe(F.check(y));
    }
    expect(stand()).toEqual([F.BELT, F.BELT, F.BELT]);
    expect(saved.history.slice(-3).map((e) => e.site)).toEqual([ONE, null, TWO]);
  });

  it("keeps a plan of an outpost's whole yard as that outpost's, and puts it back there and nowhere else", () => {
    const y = player({ one: true, two: true });
    const whole = F.goalNamed("wholeyard");
    if (whole === null) throw new Error("no plan of the whole yard");
    y.done.push(whole);
    F.reopen(y);
    const one = F.yardAt(y, ONE);
    if (!one) throw new Error("no outpost");
    must(y, { do: "saveYard", slot: 0, site: ONE });
    expect(y.blueprints[0]).toMatchObject({ whole: true, site: ONE });
    expect(F.decode(F.encode(y), lands())?.blueprints[0]).toEqual(y.blueprints[0]);
    // What the player stood there: everything but the outpost's house.
    const built = (): number[] =>
      Array.from(one.kind.keys()).filter((i) => ![F.NONE, F.HOUSE].includes(one.kind[i] ?? F.NONE));
    const standing = (): number => built().length;
    const was = standing();
    must(y, { do: "clear", tiles: built(), site: ONE });
    expect(standing()).toBe(0);
    const back = { do: "placeBlueprint", slot: 0, turns: 0, x: 0, y: 0 };
    for (const elsewhere of [{}, { site: TWO }]) {
      const did = give(y, { ...back, ...elsewhere });
      expect("refused" in did && did.why).toBe("That plan is of another of your yards");
    }
    must(y, { ...back, site: ONE });
    expect(standing()).toBe(was);
  });
});

describe("what an outpost shares, and what is its own (review of E1a)", () => {
  it("begins research in every yard: a Study in an outpost drops what it had begun for the research before", () => {
    const y = F.create({ seed: 1, tier: 5 });
    const o = F.addOutpost(y, LANDS[0] ?? F.LAND, ONE);
    must(y, { do: "build", kind: "study", x: 22, y: 22, dir: 0, site: ONE });
    const [first, next] = F.ALL_GOALS.filter((g) => !F.isNode(g) && F.studyRefusal(y, g) === null);
    if (first === undefined || next === undefined) throw new Error("no research to study");
    for (const g of [first, next]) must(y, { do: "study", research: F.GOALS[g]?.id ?? "" });
    const r = F.holderOf(o, F.at(o, 22, 22));
    o.holders.making[r] = F.item("timber");
    o.holders.work[r] = 7;
    o.holders.idle[r] = 1;
    // The research first in the line taken out at home: the next begins, for every Study of the player's.
    must(y, { do: "unstudy", research: F.GOALS[first]?.id ?? "" });
    expect([o.holders.making[r], o.holders.work[r], o.holders.idle[r]]).toEqual([F.NONE, 0, 0]);
  });

  it("leaves for a newer Leaf a save whose only unknown is in an outpost's Undo entries", () => {
    const y = player({ one: true });
    y.history = [];
    must(y, { do: "remove", x: 21, y: 18, site: ONE, id: "r-1" });
    const kept = record(y);
    const [entry] = Array.isArray(kept["history"]) ? kept["history"] : [];
    const [, site, text] = /^(\d+):(.*)$/.exec(String(entry)) ?? [];
    const bytes = F.fromBase64(text ?? "");
    if (site !== String(ONE) || !bytes) throw new Error("no outpost entry");
    expect(F.decode(F.encode(y), lands())?.history.length).toBe(1);
    // A flag no reader here knows, on the entry's flags (after its id's length and its three bytes).
    const unknown = [1, 2, 4, 8, 16, 32, 64, 128].find((bit) => (ENTRY_FLAGS & bit) === 0) ?? 128;
    const later = Uint8Array.from(bytes);
    later[4] = (later[4] ?? 0) | unknown;
    const save = JSON.stringify({ ...kept, history: [`${site}:${F.toBase64(later)}`] });
    expect([F.keptLater(save, y.land), F.decode(save, lands())]).toEqual([true, null]);
  });

  it("keeps a plan of an outpost's whole yard that outpost's when it is named, renamed, or named from Leaf's notes", () => {
    const y = player({ one: true });
    const whole = F.goalNamed("wholeyard");
    if (whole === null) throw new Error("no plan of the whole yard");
    y.done.push(whole);
    F.reopen(y);
    must(y, { do: "saveYard", slot: 0, site: ONE });
    must(y, { do: "namePrint", slot: 0, name: "The mill row" });
    expect(y.blueprints[0]).toMatchObject({ whole: true, site: ONE, name: "The mill row" });
    must(y, { do: "namePrint", slot: 0, name: "" });
    expect(y.blueprints[0]?.site).toBe(ONE);
    namesOnto(y, ["From the notes"]);
    expect(y.blueprints[0]).toMatchObject({ site: ONE, name: "From the notes" });
    const did = give(y, { do: "placeBlueprint", slot: 0, turns: 0, x: 0, y: 0 });
    expect("refused" in did && did.why).toBe("That plan is of another of your yards");
  });

  it("is kept at version 21 while it keeps a plan of an outpost's whole yard, after its last outpost is given up", () => {
    const y = player({ one: true });
    const whole = F.goalNamed("wholeyard");
    if (whole === null) throw new Error("no plan of the whole yard");
    y.done.push(whole);
    F.reopen(y);
    must(y, { do: "saveYard", slot: 0, site: ONE });
    const one = F.yardAt(y, ONE);
    if (!one) throw new Error("no outpost");
    must(y, {
      do: "clear",
      tiles: Array.from(one.kind.keys()).filter((i) => ![F.NONE, F.HOUSE].includes(one.kind[i] ?? F.NONE)),
      site: ONE,
    });
    expect(F.giveUpOutpost(y, ONE)).toBeNull();
    // A reader of version 20 drops a plan's site, and the plan could then be put down at home.
    expect(record(y)["v"]).toBe(F.OUTPOSTS);
    expect(F.decode(F.encode(y), y.land)?.blueprints[0]?.site).toBe(ONE);
  });

  it("moves its home by the rule a home without outposts moves by, its outposts and their plans coming across untouched", () => {
    const y = player({ one: true });
    const whole = F.goalNamed("wholeyard");
    if (whole === null) throw new Error("no plan of the whole yard");
    y.done.push(whole);
    F.reopen(y);
    must(y, { do: "saveYard", slot: 1, site: ONE });
    const placed = F.placeOn(y, CASE_LAND.land);
    if ("refused" in placed) throw new Error(placed.refused);
    const moved = placed.yard;
    expect([moved.land.id, moved.outposts.map((o) => [o.site, o.land.id])]).toEqual([
      CASE_LAND.land.id,
      y.outposts.map((o) => [o.site, o.land.id]),
    ]);
    expect(outpostPlace(moved, ONE)).toEqual(outpostPlace(y, ONE));
    expect(moved.blueprints[1]).toEqual(y.blueprints[1]);
  });
});

describe("taking an outpost", () => {
  it("is allowed once its tier's commission is done, costs its price, rising, and stands its house", () => {
    // The first with tier 4's commission.
    const tier4 = F.create({ seed: 3, tier: 4 });
    expect(F.takeOutpost(tier4, LANDS[0] ?? F.LAND, ONE, 1e9, F.OUTPOST_FIRST)).toEqual({
      ok: false,
      code: "not_yet",
      why: "Finish the tier 4 commission to take your first outpost",
    });
    const y = F.create({ seed: 3, tier: 5 });
    expect(F.takeOutpost(y, LANDS[0] ?? F.LAND, ONE, F.OUTPOST_FIRST - 1, F.OUTPOST_FIRST)).toEqual({
      ok: false,
      code: "not_enough_coins",
      why: "Not enough Coins: 1 short",
    });
    const took = F.takeOutpost(y, LANDS[0] ?? F.LAND, ONE, F.OUTPOST_FIRST, F.OUTPOST_FIRST);
    if (!took.ok) throw new Error(took.why);
    expect(took.coins.map((c) => [c.amount, c.reason])).toEqual([[-F.OUTPOST_FIRST, "An outpost for the Works"]]);
    const [x, z] = took.outpost.land.depot;
    expect(took.outpost.kind[z * took.outpost.land.w + x]).toBe(F.HOUSE);
    // Taken once: the same site again is refused; a second waits for tier 5's commission.
    expect(F.takeOutpost(y, LANDS[0] ?? F.LAND, ONE, 1e9, F.OUTPOST_FIRST)).toMatchObject({
      ok: false,
      why: "You have that outpost already",
    });
    expect(F.outpostRefusal(y, 1e9)?.why).toBe("Finish the tier 5 commission to take your next outpost");
    const later = F.create({ seed: 3, tier: 6 });
    expect(F.outpostPrice(1)).toBe(50_000);
    expect(F.outpostRefusal(later, F.outpostPrice(0) - 1)).toEqual({
      code: "not_enough_coins",
      why: "Not enough Coins: 1 short",
    });
    // A shortfall as every price is written: whole Coins, thousands set apart.
    expect(F.outpostRefusal(later, 0)?.why).toBe("Not enough Coins: 15,000 short");
  });

  it("opens another gate after each of commissions 4, 5 and 6, then takes Coins alone", () => {
    for (const tier of [4, 5, 6, 7]) {
      const y = F.create({ seed: 3, tier });
      for (let n = 0; n < 4; n++) {
        const take = F.takeOutpost(y, LANDS[0] ?? F.LAND, ONE + n, 1e9, F.outpostPrice(n));
        if (tier <= Math.min(4 + n, 6)) {
          expect(take).toMatchObject({ ok: false, code: "not_yet" });
          break;
        }
        expect(take.ok).toBe(true);
      }
    }
  });

  it("charges half again after the third, rounding each price in Coins and stopping the rise at the tenth", () => {
    expect(Array.from({ length: 11 }, (_, n) => F.outpostPrice(n))).toEqual([
      15_000, 50_000, 150_000, 225_000, 337_500, 506_250, 759_375, 1_139_063, 1_708_595, 2_562_893, 2_562_893,
    ]);
  });

  it("keeps taking outposts for Coins and reads back the farthest pair of yards, with the last outpost working", () => {
    const y = F.create({ seed: 3, tier: 9 });
    const land = LANDS[0] ?? F.LAND;
    // 91 outposts and home give more than 4,096 pairs. No list of roads may disappear on reload.
    const sites: (number | null)[] = [null];
    for (let n = 0; n < 91; n++) {
      const price = F.outpostPrice(n);
      const site = ONE + n;
      if (n === 3) expect(F.outpostRefusal(y, price - 1)?.code).toBe("not_enough_coins");
      const took = F.takeOutpost(y, land, site, price, price);
      if (!took.ok) throw Error(took.why);
      expect(took.coins.map((c) => c.amount)).toEqual([-price]);
      sites.push(site);
    }
    const between = sites.flatMap((a, i) => sites.slice(i + 1).map((b) => ({ a, b, length: 123 })));
    y.towns = { ...y.towns, between };
    const site = ONE + 90;
    must(y, { do: "build", kind: "gatherer", x: 26, y: 12, dir: 0, site });
    must(y, { do: "build", kind: "crate", x: 27, y: 12, dir: 0, site });
    const back = F.decode(F.encode(y, { towns: true }), lands());
    if (!back) throw Error("The estate did not read back");
    expect(back.outposts.map((o) => o.site)).toEqual(sites.slice(1));
    expect(F.wayBetween(back, site - 1, site)).toBe(123);
    expect(F.outpostRefusal(back, 2_562_893)).toBeNull();
    run(back, 60);
    expect(inCrate(back, site, 27, 12, "ore")).toBeGreaterThan(0);
  });

  it("is refused at a price other than the one it costs now, in the rules' words, nothing paid or taken", () => {
    const y = F.create({ seed: 3, tier: 7 });
    const till = y.till;
    // A price shown before the last outpost was taken, or by another tab: the rules say what it is now.
    expect(F.takeOutpost(y, LANDS[0] ?? F.LAND, ONE, 1e9, 50_000)).toEqual({
      ok: false,
      code: "price_moved",
      why: "The price is now 15,000 Coins",
    });
    expect([y.outposts.length, y.till]).toEqual([0, till]);
    expect(F.outpostRefusal(y, 1e9, F.OUTPOST_FIRST)).toBeNull();
    expect(F.outpostRefusal(y, 1e9, F.OUTPOST_FIRST + 1)?.code).toBe("price_moved");
  });

  it("may be given up while nothing but its house stands on it, for no Coins back", () => {
    const y = F.create({ seed: 3, tier: 7 });
    const took = F.takeOutpost(y, LANDS[0] ?? F.LAND, ONE, F.OUTPOST_FIRST, F.OUTPOST_FIRST);
    if (!took.ok) throw new Error(took.why);
    must(y, { do: "build", kind: "belt", x: 20, y: 18, dir: 0, site: ONE });
    expect(F.giveUpOutpost(y, ONE)).toBe("Take up everything on the outpost first");
    must(y, { do: "remove", x: 20, y: 18, site: ONE });
    const till = y.till;
    expect(F.giveUpOutpost(y, ONE)).toBeNull();
    expect([y.outposts.length, y.till, F.giveUpOutpost(y, ONE)]).toEqual([0, till, "You have no outpost there"]);
  });
});
