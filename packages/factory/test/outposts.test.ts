/**
 * A player's state of several yards (`src/outposts.ts`, `docs/COUNTRY.md` 10): a home and outposts
 * ticked together equal each ticked alone where nothing is shared, and differ exactly where something
 * is; kept, read back and equal; a command to each, and Undo in each.
 */
import { describe, expect, it } from "bun:test";

import * as F from "../src/index.ts";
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
  const { cells, smog, plots, charge } = record(y);
  return { cells, smog, plots, charge };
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

  it("undoes, newest first, each command in the yard it was done in", () => {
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
    must(y, { do: "undo", entry: "u-3" });
    expect(stand()).toEqual([F.BELT, F.BELT, F.NONE]);
    must(y, { do: "undo", entry: "u-2" });
    expect(stand()).toEqual([F.BELT, F.NONE, F.NONE]);
    must(y, { do: "undo", entry: "u-1" });
    expect(stand()).toEqual([F.NONE, F.NONE, F.NONE]);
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
    const standing = (): number => one.kind.filter((k) => k !== F.NONE).length;
    const was = standing();
    must(y, { do: "clear", tiles: Array.from(one.kind.keys()).filter((i) => one.kind[i] !== F.NONE), site: ONE });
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
