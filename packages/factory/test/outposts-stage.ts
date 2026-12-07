/**
 * A yard for trying outposts on the country's preview (`apps/api/test/stage-works.ts`, the stage
 * `{ yard: "outposts" }`): tier 7 by the rules, tier 6's commission done, so that the first outpost
 * may be taken; Coins for two outposts, a few carts and the cheapest plot of an outpost's; a home that
 * digs little star crystal (Skyfall Edge, the guild land's cheapest crystal, 4 tiles, bought with the
 * plots that join it to the yard, as a home of tier 7 holds its first ring and some of its second); and the goods for
 * one outpost clearing in open crates, handing onto a belt that ends one tile short of where a loading
 * dock goes, once an outpost is held.
 *
 * Made as the other staged yards are (`yards.ts`): its plots cleared and bought (`bought`) and its pieces built by the
 * commands a player gives; its Coins from things reaching the depot through the rules' own function
 * for that (`deliver`); its crates filled through the rules' own function a belt hands a thing in by
 * (`put`), as `flatOut` keeps a crate full.
 *
 * The goods are those an outpost's cheapest plot asks for in eight of ten towns' lands (lanterns with
 * pipes, or with oil: 1,690 things the median, 2,300 at the most of nine in ten).
 */
import * as F from "../src/index.ts";
import { near } from "./near.ts";
import { bought, must } from "./yards.ts";

/** Coins it keeps for outposts and carts: two outposts (50,000 and 150,000), four more carts, and an outpost's cheapest plot (90,000 at the most of nine in ten). */
export const STAGED_COINS = 300_000;
/** The goods in its crates, by name: each crate holds a tier 7 crate's most (1,024). */
export const STAGED_GOODS: readonly (readonly [F.ItemName, number])[] = [
  ["lantern", 1000],
  ["pipe", 1500],
  ["oil", 1800],
];
/** Where its belt runs, from the depot's middle: east along this row, from `from` to `to`; the loading dock's tile is one east of `to`. */
export const STAGED_BELT = { row: 4, from: -7, to: 2 } as const;

/** The thing that pays the depot most on arrival at the yard's tier that nothing in hand or on the board wants. */
function payer(y: F.Yard): number {
  const wanted = (n: number): boolean =>
    (y.hand !== -1 && (F.GOALS[y.hand]?.want[n] ?? 0) > 0) || y.board.some((o) => (o.want[n] ?? 0) > 0);
  return F.ALL_ITEMS.filter((n) => !wanted(n)).reduce(
    (best, n) => (F.arrivalOf(n, y.open.tier) > F.arrivalOf(best, y.open.tier) ? n : best),
    F.item("plank"),
  );
}

/** Delivers to the depot what pays it `coins` more than it has. */
function earn(y: F.Yard, coins: number): void {
  const n = payer(y);
  const short = coins * F.MILLI - y.till;
  if (short > 0) F.deliver(y, n, Math.ceil(short / F.arrivalOf(n, y.open.tier)));
}

/** The guild plots from the yard plot to `to`, each touching the one before: the fewest, by the land's `touch`, by id. */
function chainTo(land: F.Land, to: string): string[] {
  const start = F.plotNamed(land, F.YARD_PLOT);
  const end = F.plotNamed(land, to);
  if (start === null || end === null) return [];
  const before = new Map<number, number>([[start, -1]]);
  const next: number[] = [start];
  const at = (n: number): readonly number[] => land.touch[n] ?? [];
  for (let k = 0; k < next.length && !before.has(end); k++) {
    const p = next[k] ?? start;
    for (const q of at(p)) {
      if (before.has(q)) continue;
      before.set(q, p);
      next.push(q);
    }
  }
  const chain: string[] = [];
  for (let p: number = end; p !== start && p !== -1; p = before.get(p) ?? -1) chain.unshift(land.plots[p]?.id ?? "");
  return chain;
}

/** The yard for trying outposts (see the head of this file). */
export function outpostsYard(seed = 20_261_207): F.Yard {
  const y = F.create({ seed, tier: 7 });
  // A little star crystal of its own, and the plots between (paid from the purse, as the tests' commands are).
  for (const id of chainTo(y.land, "skyfall")) bought(y, id);
  // The belt east along its row, and a crate over each of its first tiles, open, handing south onto it.
  const { row, from, to } = STAGED_BELT;
  for (let dx = from; dx <= to; dx++) must(y, { do: "build", kind: "belt", ...near(dx, row), dir: 0 });
  const goods = STAGED_GOODS.flatMap(([name, count]) =>
    Array.from({ length: Math.ceil(count / y.open.crate) }, (_, k) => ({
      n: F.item(name),
      count: Math.min(y.open.crate, count - k * y.open.crate),
    })),
  );
  goods.forEach(({ n, count }, k) => {
    must(y, { do: "build", kind: "crate", ...near(from + k, row - 1), dir: 1 });
    const r = F.holderOf(y, F.at(y, near(from + k, row - 1).x, near(from + k, row - 1).y));
    for (let c = 0; c < count; c++) F.put(y.holders, r, n);
  });
  // Its Coins last: each command that costs Coins first pays what is in the till into the purse.
  earn(y, STAGED_COINS);
  y.seen = F.here(y);
  return y;
}
