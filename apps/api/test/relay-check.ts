/**
 * What laying a yard again round what it built changed for it, for the proof over staged yards (`relay-proof.ts`) and
 * the dry run over a database (`relay-dry-run.ts`): the gate the sweep holds itself to (`gateOf`, `src/world/relay-gate.ts`),
 * and `output`, the machines and depot apart after ten minutes, numbers the lead weighs.
 */
import * as F from "@sequoia-leaf/factory";
import { sameLine } from "@sequoia-leaf/factory/review/placed.ts";

import {
  copyOf,
  depotGain,
  type Gate,
  gateOf,
  type Gates,
  lookOf,
  SWEEP_LOOK,
  tenMinutesOf,
} from "../src/world/relay-gate.ts";

// The shape of its land and what a player can do with it (12-12, the lead), each must be 0, as the gate counts it.
export const SHAPES: readonly [string, string][] = [
  ["owned tiles", "yards with fewer real owned tiles"],
  ["buildable", "yards with fewer owned tiles to build on"],
  ["owned pieces", "yards with owned land in more pieces"],
  ["plot pieces", "yards with a plot in more than one piece"],
  ["lane", "yards with a lane to the depot's door before and none after"],
  ["offer ground", "yards with a plot for sale not beside its dry land"],
  ["ids", "yards with a plot id kept apart twice"],
  ["off land", "yards with a piece off its own land"],
  ["wet", "yards with a thing or a redwood in water"],
  ["reach tiles", "yards reaching fewer tiles to build on"],
  ["reach worked", "yards with fewer workable tiles of a thing"],
  ["reach water", "yards drawing from less water"],
  ["reach plots", "yards reaching fewer of the plots they own"],
  ["offer worked", "yards with a plot for sale holding a thing that cannot be worked once bought"],
  ["moat", "yards with over 8 tiles on no plot between the land and the plots round it"],
  ["pockets", "yards with dry ground on no plot closed in by their plots"],
];

export { NEAR, WATER_SIDE } from "../src/world/relay-gate.ts";

export interface Relay extends Gate {
  readonly output: { readonly machines: number; readonly depot: boolean };
  /** The look of the plots it could buy (`lookOf`): aimed at, counted, never held for. */
  readonly look: ReturnType<typeof lookOf>;
}

/** The look's bounds, by name, as the proof and the dry run count them: never "must be 0" (12-12, the lead). */
export const LOOKS: readonly [string, string][] = [
  ["thin", "plots for sale with a part under 3 wide"],
  ["band", "plots for sale that are bands"],
  ["tail", "plots for sale with a tail"],
  ["front", "plots for sale meeting the land along under 4 tiles"],
  ["straight", "plots for sale with an outer edge straight over 12 tiles"],
];

/** Look counts over yards: plots failing each bound and the most any is past it, and yards with any fault. */
export function lookTally(looks: readonly ReturnType<typeof lookOf>[]): string[] {
  const out: string[] = [];
  for (const [name, said] of LOOKS) {
    const n = looks.reduce((a, l) => a + (l.fails.get(name) ?? 0), 0);
    const worst = Math.max(0, ...looks.map((l) => l.worst.get(name) ?? 0));
    out.push(`${said}: ${n}${n > 0 ? `, the most ${Math.round(worst * 100)}% past the bound` : ""}`);
  }
  out.push(`yards laid with any look fault: ${looks.filter((l) => l.fails.size > 0).length} of ${looks.length}`);
  out.push(
    `yards with a look count over ${Math.round(SWEEP_LOOK * 100)}% past its bound (the sweep holds them): ${looks.filter((l) => [...l.worst.values()].some((v) => v > SWEEP_LOOK)).length}`,
  );
  out.push(`yards laid with a plot for sale a ribbon: ${looks.filter((l) => l.ribbons > 0).length} (must be 0)`);
  return out;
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
export function relayOf(before: F.Yard, after: F.Yard, gates: Gates = {}): Relay {
  const gate = gateOf(before, after, gates);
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
    look: lookOf(after),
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
