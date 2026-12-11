/**
 * What laying a yard again round what it built changed for it, for the proof over staged yards (`relay-proof.ts`) and
 * the dry run over a database (`relay-dry-run.ts`): the gate the sweep holds itself to (`gateOf`, `src/world/relay-gate.ts`),
 * and `output`, the machines and depot apart after ten minutes, numbers the lead weighs.
 */
import * as F from "@sequoia-leaf/factory";
import { sameLine } from "@sequoia-leaf/factory/review/placed.ts";

import { type Gate, gateOf } from "../src/world/relay-gate.ts";

export { NEAR, WATER_SIDE } from "../src/world/relay-gate.ts";

/** Ten minutes of play. */
const TEN_MINUTES = 10 * 60 * 1000;

export interface Relay extends Gate {
  readonly output: { readonly machines: number; readonly depot: boolean };
}

type Ctx = Parameters<typeof F.FACTORY.advance>[1];
const ctxAt = (now: number): Ctx => ({
  now,
  player: { id: "00000000-0000-4000-8000-0000000e7ac7", guest: false },
  seed: 1,
  room: 1e12,
  awards: [],
  postcards: {},
});

/** A yard run on from its last tick to now, then ten minutes more, as Leaf runs one. */
function tenMinutesOf(y: F.Yard): F.Yard {
  const woke = F.FACTORY.advance(y, ctxAt(y.at));
  return F.FACTORY.advance(woke, ctxAt(woke.at + TEN_MINUTES));
}

/** A yard's pieces from its origin, as the placed check lists them: each a line of where it stands and what it holds. */
function pieceLines(y: F.Yard): readonly string[] {
  const l = sameLine("", y, [], { ran: 0, coins: [] }).pieces;
  return Array.isArray(l) ? l.map(String) : [];
}

/** How many of each list are not in the other. */
function apart(a: readonly string[], b: readonly string[]): number {
  const [p, q] = [new Set(a), new Set(b)];
  return [...p].filter((x) => !q.has(x)).length + [...q].filter((x) => !p.has(x)).length;
}

/** A copy of a yard, read back from its text on its own land. */
function copyOf(y: F.Yard): F.Yard {
  const z = F.decode(F.encode(y), new Map(y.land.id === undefined ? [] : [[y.land.id, y.land]]));
  if (z === null) throw new Error("A yard does not read back.");
  return z;
}

/** What reached the depot between `from` and `to` (the same yard run on): sold, paid, till and each thing's tally. */
const depotGain = (from: F.Yard, to: F.Yard): string =>
  JSON.stringify([
    to.sold - from.sold,
    to.paid - from.paid,
    to.till - from.till,
    Array.from(to.depot, (n, k) => n - (from.depot[k] ?? 0)),
  ]);

/** Kinds by name with counts, as a phrase: "3 belt, 1 drill". */
const kindsSaid = (of: Iterable<number>): string => {
  const t = new Map<number, number>();
  for (const k of of) t.set(k, (t.get(k) ?? 0) + 1);
  return [...t].map(([k, n]) => `${n} ${F.KINDS[k] ?? "piece"}`).join(", ") || "none";
};

/** The smog on a yard's plots, all told, and its power made and asked for. */
const smogOf = (y: F.Yard): number => Array.from(y.smog.level).reduce((a, n) => a + n, 0);

/** What gives a yard power as it stands, by kind: how many give it now. */
const giversOf = (y: F.Yard): string =>
  F.powerSummary(y)
    .gives.filter((g) => g.giving > 0)
    .map((g) => `${g.giving} ${F.KINDS[g.kind] ?? "piece"}`)
    .join(", ") || "none";
/** Redwoods standing on the plots a yard owns, and the smog those plots clear at a count (their ground and redwoods). */
const redwoodsOf = (y: F.Yard): number => y.plots.reduce((n, p) => n + F.standingOn(y, p), 0);
const clearsOf = (y: F.Yard): number => y.plots.reduce((n, p) => n + F.clearsAt(y, p, F.standingOn(y, p)), 0);

/** The kind of piece a placed check's line is of. */
const kindOf = (line: string): number => {
  const json = line.slice(line.indexOf(" ") + 1);
  const v: unknown = JSON.parse(json);
  return typeof v === "object" && v !== null && typeof Reflect.get(v, "kind") === "number"
    ? Number(Reflect.get(v, "kind"))
    : -1;
};

/** What laying `before` again as `after` changed: the gate, and what it made after ten minutes. */
export function relayOf(before: F.Yard, after: F.Yard): Relay {
  const gate = gateOf(before, after);
  const [a, b] = [tenMinutesOf(copyOf(before)), tenMinutesOf(copyOf(after))];
  const [la, lb] = [new Set(pieceLines(a)), new Set(pieceLines(b))];
  const differ = [...la].filter((l) => !lb.has(l));
  const machines = Math.ceil(apart(pieceLines(a), pieceLines(b)) / 2);
  // What reached the depot in the ten minutes, from where each started.
  const reached = depotGain(before, a) !== depotGain(after, b);
  const said = `output: machines apart ${kindsSaid(differ.map(kindOf))}; depot sold ${a.sold} before, ${b.sold} after; smog at the start ${smogOf(before)} before, ${smogOf(after)} after, after ten minutes ${smogOf(a)} and ${smogOf(b)}; power made ${a.supply} and ${b.supply}, asked ${a.demand} and ${b.demand}; giving power at the end ${giversOf(a)}, and ${giversOf(b)}; redwoods standing on owned plots ${redwoodsOf(before)} and ${redwoodsOf(after)}, smog those plots clear a count ${clearsOf(before)} and ${clearsOf(after)}; away ${before.seen.tick} and ${after.seen.tick}`;
  return {
    ...gate,
    explain: [...gate.explain, ...(machines > 0 || reached ? [said] : [])],
    output: { machines, depot: reached },
  };
}

/**
 * Each plot `before` could buy now, by name, as `after` has it: how many there were, gone (not on its land or not for
 * sale there), and dearer or cheaper by a Coin or more (`plotPrice`).
 */
export function forSale(
  before: F.Yard,
  after: F.Yard,
): { readonly plots: number; readonly gone: number; readonly dearer: number; readonly cheaper: number } {
  const out = { plots: 0, gone: 0, dearer: 0, cheaper: 0 };
  for (const p of before.land.plots) {
    if (F.plotState(before, p.plot).state !== "for sale") continue;
    out.plots++;
    const q = after.land.plots.find((o) => o.name === p.name);
    if (q === undefined || F.plotState(after, q.plot).state !== "for sale") out.gone++;
    else if (F.plotPrice(after, q.plot) > F.plotPrice(before, p.plot)) out.dearer++;
    else if (F.plotPrice(after, q.plot) < F.plotPrice(before, p.plot)) out.cheaper++;
  }
  return out;
}

/** Numbers sorted, as a line: least, the middle, most. */
export function spread(ns: readonly number[]): string {
  if (ns.length === 0) return "none";
  const s = ns.toSorted((x, z) => x - z);
  return `least ${s[0] ?? 0}, middle ${s[Math.floor(s.length / 2)] ?? 0}, most ${s.at(-1) ?? 0} (of ${s.length})`;
}
