/**
 * A fixed piece (`KindDef.fixed`: the depot, an outpost's house) is set down with its yard and kept by
 * none: no command that names a piece changes one, for the reader would stand it again as it was and
 * the page and Leaf would disagree. Each command that names a piece, against the depot and against an
 * outpost's house, is refused with the words a player reads, and the state is kept and read back as
 * itself; a plan of an outpost's whole yard put back leaves its house as it stood; and Undo has
 * nothing of them to undo.
 */
import { describe, expect, it } from "bun:test";

import * as F from "../src/index.ts";
import { give, must } from "./yards.ts";

const SITE = 53_001;

/** An outpost's land: one plot of 48 by 36, the house's place in the middle, nothing in the ground. */
function bare(): F.Land {
  const [w, h] = [48, 36];
  const blank = (): Uint8Array => new Uint8Array(w * h);
  const plots = [{ id: "yard", name: "The Yard", why: "", price: 0, ring: 0, step: 0 }];
  const parts = { w, h, deposit: blank().fill(F.NONE), water: blank(), trunk: blank(), plot: blank(), plots };
  const text = F.landText({ ...parts, depot: [24, 18] });
  const made = F.landFromRecord(text, new Bun.CryptoHasher("sha256").update(text).digest("hex"));
  if (!made) throw new Error("no land");
  return made;
}
const LAND = bare();
const LANDS: F.Lands = new Map([[LAND.id ?? "", LAND]]);

/** A player past tier 8 with Coins to spare and an outpost, its house standing. */
function player(): F.Yard {
  const y = F.create({ seed: 3, tier: 8 });
  y.till = 1e12;
  F.addOutpost(y, LAND, SITE);
  return y;
}

/** Each fixed piece: where it stands, the site its commands name (none for the home's depot), and its name. */
const FIXED_PIECES = [
  { name: "the outpost's house", x: 24, y: 18, site: { site: SITE } },
  { name: "the depot", x: -1, y: -1, site: {} },
] as const;

/** Every command that names a piece, aimed at the fixed piece on `tile` (`x`, `z`), with the words it is refused with. */
function commands(x: number, z: number, tile: number): readonly (readonly [Record<string, unknown>, string])[] {
  return [
    [{ do: "turn", dir: 1, x, y: z }, "That cannot be turned"],
    [{ do: "remove", x, y: z }, "cannot be removed"],
    [{ do: "move", tiles: [tile], turns: 0, x: x + 5, y: z }, "There is nothing here to move"],
    [{ do: "copy", tiles: [tile], turns: 0, x: x + 5, y: z }, "There is nothing here to copy"],
    [{ do: "clear", tiles: [tile] }, "There is nothing here to remove"],
    [{ do: "upgrade", tiles: [tile], price: 0 }, "Nothing here can be raised"],
    [{ do: "paint", tint: 2, x, y: z }, "Nothing to paint here"],
    [{ do: "recipe", item: "plank", x, y: z }, "That cannot make it"],
    [{ do: "tipOut", item: "plank", x, y: z }, "There is nothing to tip out"],
    [{ do: "crate", open: false, x, y: z }, "There is no crate there"],
    [{ do: "way", way: 1, open: false, x, y: z }, "There is no splitter there"],
    [{ do: "first", way: 1, x, y: z }, "There is no splitter there"],
    [{ do: "wayIn", way: 1, on: false, x, y: z }, "There is no splitter there"],
    [{ do: "mouth", dir: 1, open: false, x, y: z }, "There is no tunnel there"],
    [{ do: "build", kind: "belt", dir: 0, x, y: z }, "stands here"],
    [layThrough(x, z), ""],
    [{ do: "saveBlueprint", slot: 2, tiles: [tile] }, "There is nothing here to save"],
  ];
}

/** A line of belt laid through a tile, from two tiles before it to two after, as the page sends it. */
const layThrough = (x: number, z: number): Record<string, unknown> =>
  F.writeAct({
    do: "lay",
    legs: [-2, -1, 0, 1, 2].map((dx) => ({ tunnel: false as const, x: x + dx, y: z, dir: 0 as const, grade: 1 })),
  });

describe("a fixed piece", () => {
  for (const piece of FIXED_PIECES)
    it(`(${piece.name}) is changed by no command that names a piece: each refused, the state read back as itself, nothing to undo`, () => {
      const probe = player();
      const [x, z] = piece.x < 0 ? probe.land.depot : [piece.x, piece.y];
      const on = F.yardAt(probe, "site" in piece.site ? piece.site.site : null) ?? probe;
      for (const [command, words] of commands(x, z, F.at(on, x, z))) {
        const y = player();
        const before = F.encode(y);
        const did = give(y, { ...command, ...piece.site, tick: y.tick });
        expect([command.do, "refused" in did && did.why.includes(words)]).toEqual([command.do, true]);
        expect([command.do, F.encode(y)]).toEqual([command.do, before]);
        const back = F.decode(F.encode(y), LANDS);
        expect([command.do, back && F.check(back)]).toEqual([command.do, F.check(y)]);
        expect(y.history).toEqual([]);
      }
    });

  it("(an outpost's house) stands as it stood when a plan of the outpost's whole yard is put back there", () => {
    const y = player();
    // A player past tier 8 knows the plan of the whole yard already.
    expect(y.open.done[F.goal("wholeyard")]).toBe(1);
    const o = F.yardAt(y, SITE);
    if (!o) throw new Error("no outpost");
    must(y, { do: "build", kind: "crate", x: 30, y: 18, dir: 0, site: SITE });
    must(y, { do: "saveYard", slot: 0, site: SITE });
    must(y, { do: "remove", x: 30, y: 18, site: SITE });
    const house = F.at(o, 24, 18);
    const was = [o.kind[house], o.dir[house]];
    must(y, { do: "placeBlueprint", slot: 0, turns: 1, x: 0, y: 0, site: SITE });
    expect([o.kind[house], o.dir[house], o.kind[F.at(o, 30, 18)]]).toEqual([...was, F.kind("crate")]);
    const back = F.decode(F.encode(y), LANDS);
    expect(back && F.check(back)).toBe(F.check(y));
  });
});
