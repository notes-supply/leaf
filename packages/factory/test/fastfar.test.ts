/**
 * A tunnel's far mouth fed from a side takes turns with its own tunnel. Faster than a tile a tick, it
 * passes its belt's full rate whenever its ways in together bring that much: a side line that is not
 * full gets all it brings, up to its turn's share, and the tunnel fills every place the side does not
 * take, as at grade 5. Each layout is built in code: the tunnel's line full from a crate, each side line
 * from a crate fed no faster than a set rate, every crate handing a thing of its own, counted at the
 * depot.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

const PLANK = F.item("plank");
const SIDES = { L: F.item("gravel"), R: F.item("stone") } as const;
/** Where the tunnel's line runs, south from its crate to the depot. */
const X = 20;
const DEPOT = 27;

type Side = "L" | "R";
/** What feeds a side line into the far mouth: five belts, one belt, or a joiner then four belts. */
type Feeder = "belt" | "belt1" | "joiner";
interface Layout {
  readonly g: number;
  readonly tail: number;
  readonly span: number;
  readonly sides: readonly Side[];
  readonly feeder?: Feeder;
  /** Things a minute each side line brings at most; omitted: a full line. */
  readonly rate?: number;
}

/**
 * A tunnel under `span` tiles running south, its far mouth fed from the west (L) and the east (R), out
 * along a belt to the depot whose last five tiles are of the tail's grade. Says what the tunnel's line
 * and each side line passed a minute, once 400 ticks have filled the lines, over 1,200 more.
 */
function run(l: Layout): { tunnel: number; sides: number[] } {
  const y = F.create({ land: bareLand(60, 40, [], [X, DEPOT]), tier: 9, seed: 1 });
  y.open = { ...y.open, crate: 100_000 };
  const put = (kind: string, x: number, z: number, dir: number, grade = l.g): void =>
    must(y, { do: "build", kind, x, y: z, dir, grade });
  put("crate", X, 2, 1);
  for (let z = 3; z <= 7; z++) put("belt", X, z, 1);
  must(y, { do: "stand", pieces: [{ kind: "tunnel", x: X, y: 8, dir: 1, span: l.span, grade: l.g }] });
  const far = 8 + l.span + 1;
  for (let z = far + 1; z <= DEPOT - 2; z++) put("belt", X, z, 1, z > DEPOT - 7 ? l.tail : l.g);
  const crates: [number, F.Item][] = [[F.holderOf(y, F.at(y, X, 2)), PLANK]];
  for (const s of l.sides) {
    // `k` tiles from the far mouth toward the side's crate.
    const x = (k: number): number => (s === "L" ? X - k : X + k);
    const dir = s === "L" ? 0 : 2;
    const feeder = l.feeder ?? "belt";
    const crateAt = feeder === "belt1" ? 2 : 6;
    for (let k = 1; k < crateAt; k++) put(k === 1 && feeder === "joiner" ? "joiner" : "belt", x(k), far, dir);
    put("crate", x(crateAt), far, dir);
    crates.push([F.holderOf(y, F.at(y, x(crateAt), far)), SIDES[s]]);
  }
  const owed = crates.map(() => 0);
  const step = (ticks: number): void => {
    for (let t = 0; t < ticks; t++) {
      crates.forEach(([r, n], k) => {
        if (k === 0 || l.rate === undefined) {
          while ((y.holders.count[r] ?? 0) < 40) F.put(y.holders, r, n);
          return;
        }
        // No faster than `rate` on average, a few at most waiting in the crate.
        owed[k] = Math.min((owed[k] ?? 0) + l.rate / F.MINUTE, 4);
        while ((owed[k] ?? 0) >= 1 && (y.holders.count[r] ?? 0) < 4) {
          F.put(y.holders, r, n);
          owed[k] = (owed[k] ?? 0) - 1;
        }
      });
      F.step(y);
    }
  };
  const items = crates.map(([, n]) => n);
  step(400);
  const before = items.map((n) => y.depot[n] ?? 0);
  step(1200);
  const got = items.map((n, k) => Math.round((((y.depot[n] ?? 0) - (before[k] ?? 0)) * F.MINUTE) / 1200));
  return { tunnel: got[0] ?? 0, sides: got.slice(1) };
}

const name = (l: Layout): string =>
  `g${l.g} tail g${l.tail} span ${l.span} ${l.sides.join("+")} ${l.feeder ?? "belt"} ${l.rate ?? "full"}`;

/** What turns give: each side all it brings up to an even share of the line's rate, the tunnel the rest. */
function turns(l: Layout): string {
  const all = F.carried(Math.min(l.g, l.tail));
  const side = Math.min(l.rate ?? all, all / (l.sides.length + 1));
  return `${all - side * l.sides.length} + ${l.sides.map(() => side).join(" + ")}`;
}

/** A count within 2 a minute of what it should be, as that. */
const near = (got: number, want: number): number => (Math.abs(got - want) <= 2 ? want : got);

/** Each layout's counts against what turns give, for one `toEqual` that names every layout that differs. */
function holds(layouts: readonly Layout[]): void {
  expect(
    layouts.map((l) => {
      const { tunnel, sides } = run(l);
      const want = turns(l).split(" + ").map(Number);
      return `${name(l)}: ${[tunnel, ...sides].map((c, k) => near(c, want[k] ?? 0)).join(" + ")}`;
    }),
  ).toEqual(layouts.map((l) => `${name(l)}: ${turns(l)}`));
}

describe("a tunnel's far mouth fed from a side passes its belt's full rate", () => {
  for (const g of [6, 7, 8, 9])
    test(`grade ${g}: a side line of a third of the belt gets all it brings, the tunnel the rest, under one to three tiles, from either side`, () => {
      const third = F.carried(g) / 3;
      const layouts: Layout[] = [];
      for (const span of [1, 2, 3])
        for (const s of ["L", "R"] as const) layouts.push({ g, tail: g, span, sides: [s], rate: third });
      holds(layouts);
    }, 60_000);

  test("grades 8 and 9: a side line of 200 a minute gets all it brings, the tunnel the rest", () => {
    const layouts: Layout[] = [];
    for (const g of [8, 9]) for (const span of [1, 3]) layouts.push({ g, tail: g, span, sides: ["L"], rate: 200 });
    holds(layouts);
  }, 60_000);

  test("side lines from a belt of one tile and a joiner, from both sides, with a tail of the same grade and one slower", () => {
    const layouts: Layout[] = [];
    for (const g of [6, 8, 9])
      for (const feeder of ["belt1", "joiner"] as const)
        for (const sides of [["L"], ["R", "L"]] as const)
          for (const tail of [g, g - 1]) layouts.push({ g, tail, span: 2, sides, feeder, rate: F.carried(g) / 3 });
    holds(layouts);
  }, 120_000);

  test("both lines full: turns, an even share each, as at grade 5", () => {
    const layouts: Layout[] = [];
    for (const g of [6, 7, 8, 9]) for (const span of [1, 3]) layouts.push({ g, tail: g, span, sides: ["L"] });
    holds(layouts);
  }, 60_000);
});
