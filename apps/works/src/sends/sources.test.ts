import { expect, test } from "bun:test";

import { addOutpost, at, create, item } from "@sequoia-leaf/factory";
import { LAND, player, SITE } from "@sequoia-leaf/factory/test/routed.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";

import { S } from "../state.ts";
import { sourcesFor } from "./sources.ts";

test("a dock facing the Unpacker names the exact sender until the route moves", () => {
  const { y, ends } = player();
  S.world = y;
  const x = ends.drop % y.land.w,
    z = Math.floor(ends.drop / y.land.w);
  must(y, { do: "remove", x: x + 1, y: z });
  must(y, { do: "build", kind: "unpacker", x: x + 1, y: z, dir: 0 });
  must(y, { do: "build", kind: "cartdock", x, y: z - 1, dir: 2 });
  const read = () => sourcesFor(y, y, at(y, x + 1, z));
  const route = y.routes[0]?.id;
  expect(read()).toMatchObject([{ dock: { route, tile: ends.drop }, from: { site: SITE, tile: ends.load } }]);
  must(y, { do: "changeDock", route, tx: x, ty: z - 1, swap: null });
  expect(read()).toMatchObject([{ dock: { route: null, tile: ends.drop }, from: null }]);
});

function yard() {
  const home = create({ seed: 3, tier: 9 });
  S.world = home;
  const y = addOutpost(home, LAND, SITE);
  const read = (x = 12, z = 10) => sourcesFor(home, y, at(y, x, z));
  return { home, y, read };
}

test("a turned belt, a closed branch and a neighbouring line do not supply this Unpacker", () => {
  const { home, y, read } = yard();
  for (const [x, kind] of [
    [9, "cartdock"],
    [10, "splitter"],
    [11, "belt"],
    [12, "unpacker"],
  ])
    must(home, { do: "build", site: SITE, kind, x, y: 10, dir: 0 });
  must(home, { do: "build", site: SITE, kind: "cartdock", x: 10, y: 11, dir: 2 });
  expect(read()).toMatchObject([{ dock: { tile: at(y, 9, 10) } }]);
  must(home, { do: "way", site: SITE, x: 10, y: 10, way: 0, open: false });
  expect(read()).toEqual([]);
  must(home, { do: "way", site: SITE, x: 10, y: 10, way: 0, open: true });
  must(home, { do: "turn", site: SITE, x: 11, y: 10, dir: 1 });
  expect(read()).toEqual([]);
});

test("a tunnel bypasses the crossing and a closed crate breaks the supply", () => {
  const { home, y, read } = yard();
  must(home, { do: "build", site: SITE, kind: "cartdock", x: 6, y: 10, dir: 0 });
  must(home, { do: "stand", site: SITE, pieces: [{ kind: "tunnel", x: 7, y: 10, dir: 0, span: 2, grade: 1 }] });
  must(home, { do: "build", site: SITE, kind: "cartdock", x: 8, y: 9, dir: 1 });
  must(home, { do: "build", site: SITE, kind: "belt", x: 8, y: 10, dir: 1 });
  must(home, { do: "build", site: SITE, kind: "crate", x: 11, y: 10, dir: 0 });
  must(home, { do: "build", site: SITE, kind: "unpacker", x: 12, y: 10, dir: 0 });
  expect(read()).toMatchObject([{ dock: { tile: at(y, 6, 10) } }]);
  must(home, { do: "crate", site: SITE, x: 11, y: 10, open: false });
  expect(read()).toEqual([]);
});

test("only a branch that can carry loads reaches the Unpacker", () => {
  const { home, y, read } = yard();
  must(home, { do: "build", site: SITE, kind: "cartdock", x: 11, y: 12, dir: 0 });
  must(home, { do: "build", site: SITE, kind: "sorter", x: 12, y: 12, dir: 0 });
  must(home, { do: "build", site: SITE, kind: "unpacker", x: 12, y: 10, dir: 0 });
  must(home, { do: "sort", site: SITE, x: 12, y: 12, item: "ore" });
  expect(read()).toEqual([]);
  must(home, { do: "sort", site: SITE, x: 12, y: 12, item: "ore30" });
  expect(read()).toMatchObject([{ dock: { tile: at(y, 11, 12) } }]);
});

test("an Arm can pick up from a passing belt but a filter for loose goods stops loads", () => {
  const { home, y, read } = yard();
  must(home, { do: "build", site: SITE, kind: "cartdock", x: 8, y: 9, dir: 1 });
  must(home, { do: "build", site: SITE, kind: "belt", x: 8, y: 10, dir: 1 });
  must(home, { do: "build", site: SITE, kind: "leapfrog", x: 9, y: 10, dir: 0, reach: 2 });
  must(home, { do: "build", site: SITE, kind: "unpacker", x: 12, y: 10, dir: 0 });
  expect(read()).toMatchObject([{ dock: { tile: at(y, 8, 9) } }]);
  must(home, { do: "hop", site: SITE, x: 9, y: 10, item: "stone" });
  expect(read()).toEqual([]);
});

test("a gatherer on a local seam supplies its own load", () => {
  const home = create({ seed: 3, tier: 5 });
  S.world = home;
  const rich = new Uint8Array(LAND.deposit.length);
  rich[18 * LAND.w + 19] = 20;
  const y = addOutpost(home, { ...LAND, rich }, SITE);
  must(home, { do: "build", site: SITE, kind: "gatherer", x: 19, y: 18, dir: 0 });
  must(home, { do: "build", site: SITE, kind: "unpacker", x: 20, y: 18, dir: 0 });
  expect(sourcesFor(home, y, at(y, 20, 18))).toEqual([{ gatherer: at(y, 19, 18), load: item("resin20") }]);
});
