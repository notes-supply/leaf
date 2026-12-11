/**
 * What laying a yard again round what it built (`relaid`, `world/land.ts`) changed for it, in numbers only: the proof
 * over staged yards (`relay-proof.ts`) and the dry run over a database (`relay-dry-run.ts`) both say these. The gate
 * (12-10, the owner: "keep players progress as much as possible, but breaking map changes may be required"):
 *
 * 1. Progress is never lost, exactly (`lost`, each must be empty): goals, commissions, projects and research done and
 *    the ones under way (`done`, `hand`, `queue`, `line`, `got`, `board`); Works Coins, but for what each piece given
 *    back was worth (`till`); everything held, the depot's and what pieces hold together (`items`); the plans
 *    (`blueprints`); every kind of piece, standing or given back (`pieces`); the owned land (`land`), never smaller;
 *    and what it holds of each thing in the ground, stream, ford and standing redwood (`resources`), never less.
 * 2. The layout is kept wherever the land allows: `returned` is how many pieces were given back (0: the whole layout
 *    kept), and `output` the machines and depot apart after ten minutes, numbers the lead weighs.
 *
 * Also, for the lead: `room` (free owned tiles within `NEAR` of what it built), `goal` (Coins to reach the ground things
 * the goal in hand is made from) and `cheapest` (the cheapest plot for sale now), before and after.
 */
import { DEPOSITS, groundIn, straightSide } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";
import { fromBase64 } from "@sequoia-leaf/factory/bytes.ts";
import { type KeptPiece, unpackCells } from "@sequoia-leaf/factory/cells.ts";
import { sameLine } from "@sequoia-leaf/factory/review/placed.ts";

/** Tiles round what a yard built that count as room to grow next to it. */
export const NEAR = 6;
/** Ten minutes of play. */
const TEN_MINUTES = 10 * 60 * 1000;

export interface Relay {
  /** What of the yard's progress differs, by name: must be none. */
  readonly lost: readonly string[];
  /** Why, for each line that failed or got worse, in counts and kinds only: no player, no place. */
  readonly explain: readonly string[];
  readonly returned: number;
  readonly output: { readonly machines: number; readonly depot: boolean };
  readonly owned: readonly [number, number];
  readonly room: readonly [number, number];
  readonly goal: readonly [number, number];
  readonly cheapest: readonly [number, number];
  /** The water carried on (laid where it was not): its longest straight shore, how many pools, and the largest's tiles. */
  readonly water: { readonly side: number; readonly pools: number; readonly largest: number };
  /** What the owned land that rises was worth (each plot's `worth`, else its price), before and after. */
  readonly worth: readonly [number, number];
  /** The longest straight side of the land it owns, before and after. */
  readonly outline: readonly [number, number];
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

/** Whether tile `i` lies on a plot the yard owns. */
function ownedTile(y: F.Yard, i: number): boolean {
  const p = y.land.plots[y.land.plot[i] ?? F.NONE];
  return p !== undefined && y.plots.includes(p.plot);
}

/** The longest straight shore a re-laid yard's carried water may have (12-11, the lead). */
export const WATER_SIDE = 8;

/** The pools of a mask (tiles joined across or down), by their tiles. */
function poolsOf(mask: Uint8Array, w: number, h: number): number[] {
  const seen = new Uint8Array(mask.length);
  const out: number[] = [];
  const beside = (i: number): number[] => {
    const [x, z] = [i % w, Math.floor(i / w)];
    return [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, z > 0 ? i - w : -1, z < h - 1 ? i + w : -1];
  };
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== 1 || seen[i] === 1) continue;
    seen[i] = 1;
    const todo = [i];
    for (let k = 0; k < todo.length; k++)
      for (const j of beside(todo[k] ?? 0))
        if (j >= 0 && mask[j] === 1 && seen[j] === 0) {
          seen[j] = 1;
          todo.push(j);
        }
    out.push(todo.length);
  }
  return out;
}

/** The water a re-laid yard carried on: on its own plots and those it could buy next, but for water kept where something stands on or beside it. */
function carriedOf(before: F.Yard, after: F.Yard): Uint8Array {
  const { w, h } = after.land;
  const [ox, oz] = [after.land.origin[0] - before.land.origin[0], after.land.origin[1] - before.land.origin[1]];
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (after.land.water[i] !== 1) continue;
    const id = after.land.plots[after.land.plot[i] ?? F.NONE]?.id ?? "";
    if (!(id === F.YARD_PLOT || id.startsWith("r-") || id.startsWith("n-"))) continue;
    const [x, z] = [(i % w) - ox, Math.floor(i / w) - oz];
    // Kept where it lay: water something stands on or beside (a waterwheel draws from it).
    const at = (a: number, b: number): boolean =>
      a >= 0 && b >= 0 && a < before.land.w && b < before.land.h && before.kind[b * before.land.w + a] !== F.NONE;
    const drawn = at(x, z) || at(x + 1, z) || at(x - 1, z) || at(x, z + 1) || at(x, z - 1);
    const was =
      x >= 0 && z >= 0 && x < before.land.w && z < before.land.h && before.land.water[z * before.land.w + x] === 1;
    if (!(was && drawn)) out[i] = 1;
  }
  return out;
}

/** What the land a yard owns that rises is worth: each plot's `worth` where it keeps one, else its base price. */
const worthOf = (y: F.Yard): number =>
  y.land.plots.reduce((n, p) => n + (F.rises(p) && y.plots.includes(p.plot) ? (p.worth ?? p.price) : 0), 0);

/** The longest straight side of the land a yard owns. */
const outlineOf = (y: F.Yard): number =>
  straightSide(
    Uint8Array.from(y.land.plot, (_p, i) => (ownedTile(y, i) ? 1 : 0)),
    y.land.w,
    y.land.h,
  );

/** Free owned tiles within `NEAR` of anything built. */
function roomOf(y: F.Yard): number {
  const { w, h } = y.land;
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    if (!ownedTile(y, i) || y.kind[i] !== F.NONE || y.land.water[i] === 1 || (y.land.tree[i] ?? -1) >= 0) continue;
    const [x, z] = [i % w, Math.floor(i / w)];
    let near = false;
    for (let dz = -NEAR; dz <= NEAR && !near; dz++)
      for (let dx = -NEAR; dx <= NEAR; dx++) {
        const [a, b] = [x + dx, z + dz];
        if (a >= 0 && b >= 0 && a < w && b < h && y.kind[b * w + a] !== F.NONE) {
          near = true;
          break;
        }
      }
    if (near) n++;
  }
  return n;
}

/** Coins to reach each thing that lies in the ground, now: 0 on its own land, else the cheapest plot for sale holding it. */
function reachOf(y: F.Yard): Map<number, number> {
  const out = new Map<number, number>();
  const sale = new Set(y.land.plots.filter((p) => F.plotState(y, p.plot).state === "for sale").map((p) => p.plot));
  for (let i = 0; i < y.land.plot.length; i++) {
    const d = y.land.deposit[i] ?? F.NONE;
    if (d === F.NONE) continue;
    const p = y.land.plot[i] ?? F.NONE;
    const cost = ownedTile(y, i) ? 0 : F.isPlot(p) && sale.has(p) ? F.plotPrice(y, p) : Infinity;
    out.set(d, Math.min(out.get(d) ?? Infinity, cost));
  }
  return out;
}

const GROUND = new Set<number>(DEPOSITS.map(F.item));

/** Coins to reach every ground thing the goal in hand is made from: Infinity where one is out of reach; 0 for no goal. */
function goalCost(y: F.Yard): number {
  const g = y.hand === -1 ? undefined : F.GOALS[y.hand];
  if (g === undefined) return 0;
  const reach = reachOf(y);
  let cost = 0;
  g.want.forEach((n, good) => {
    if (n <= 0 || !F.isItem(good)) return;
    for (const thing of groundIn(good)) if (GROUND.has(thing)) cost += reach.get(thing) ?? Infinity;
  });
  return cost;
}

/** The cheapest plot for sale now, or -1. */
function cheapestOf(y: F.Yard): number {
  const sale = y.land.plots.filter((p) => F.plotState(y, p.plot).state === "for sale");
  return sale.length === 0 ? -1 : Math.min(...sale.map((p) => F.plotPrice(y, p.plot)));
}

const owned = (y: F.Yard): number => y.plots.reduce((n, p) => n + (y.land.plots[p]?.tiles ?? 0), 0);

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

/** A yard's kept pieces (each once: a tunnel's far mouth comes with it), and its record. */
function keptOf(y: F.Yard): { readonly rec: Record<string, unknown>; readonly pieces: readonly KeptPiece[] } {
  const raw: unknown = JSON.parse(F.encode(y));
  const rec: Record<string, unknown> = typeof raw === "object" && raw !== null ? { ...raw } : {};
  const bytes = typeof rec.cells === "string" ? fromBase64(rec.cells) : null;
  const cells = bytes === null ? [] : unpackCells(bytes, y.land.w * y.land.h);
  const pieces = (Array.isArray(cells) ? cells : []).filter((o) => !(F.SPANS[o.kind] === 1 && (o.span ?? 0) < 0));
  return { rec, pieces };
}

/** Counts by key, from pairs. */
function tallyOf(pairs: Iterable<readonly [number, number]>): Map<number, number> {
  const out = new Map<number, number>();
  for (const [k, n] of pairs) if (n !== 0) out.set(k, (out.get(k) ?? 0) + n);
  return out;
}
const sameTally = (a: Map<number, number>, b: Map<number, number>): boolean =>
  a.size === b.size && [...a].every(([k, n]) => b.get(k) === n);
/** Whether `b` holds at least as much of each as `a`. */
const atLeast = (a: Map<number, number>, b: Map<number, number>): boolean =>
  [...a].every(([k, n]) => (b.get(k) ?? 0) >= n);

/** Everything held: the depot's and what each piece holds (on it, in its output, and in its store). */
function itemsOf(y: F.Yard, pieces: readonly KeptPiece[]): Map<number, number> {
  const pairs: (readonly [number, number])[] = Array.from(y.depot, (n, k) => [k, n] as const);
  for (const o of pieces) {
    for (const thing of [o.item, o.out, o.also, o.more])
      if (thing !== undefined && F.isItem(thing)) pairs.push([thing, 1]);
    for (const [thing, n] of o.held ?? []) pairs.push([thing, n]);
  }
  return tallyOf(pairs);
}

/** What the yard's owned land holds: each thing in the ground (by its number), and stream (-1), ford (-2) and standing redwoods (-3). */
function resourcesOf(y: F.Yard): Map<number, number> {
  const pairs: (readonly [number, number])[] = [];
  for (let i = 0; i < y.land.plot.length; i++) {
    if (!ownedTile(y, i)) continue;
    const d = y.land.deposit[i] ?? F.NONE;
    if (d !== F.NONE) pairs.push([d, 1]);
    if (y.land.water[i] === 1) pairs.push([-1, 1]);
    if (y.land.water[i] === 1 && y.land.ford[i] === 1) pairs.push([-2, 1]);
  }
  y.land.trees.forEach((tiles, t) => {
    if (y.felled[t] !== 1 && ownedTile(y, tiles[0] ?? -1)) pairs.push([-3, 1]);
  });
  return tallyOf(pairs);
}

/** Where a kept piece stands from its land's origin, and its kind: what it is, wherever its land puts it. */
const whereOf = (y: F.Yard, o: KeptPiece): string =>
  `${o.kind} ${(o.tile % y.land.w) - y.land.origin[0]},${Math.floor(o.tile / y.land.w) - y.land.origin[1]}`;

/** Every piece a yard has of each kind: standing, to hand, and paid back as given back (`given`). */
const kinds = (standing: readonly KeptPiece[], spare: Uint8Array, given: readonly KeptPiece[]): Map<number, number> =>
  tallyOf([
    ...standing.map((o) => [o.kind, 1] as const),
    ...Array.from(spare, (n, k) => [k, n] as const),
    ...given.filter((o) => o.free !== true).map((o) => [o.kind, 1] as const),
  ]);

/** A yard's plans, slot by slot, each as it reads from the land's origin (a plan of the whole yard is of the land's tiles). */
function plansOf(y: F.Yard): readonly (readonly { readonly kind: number; readonly line: string }[] | null)[] {
  return y.blueprints.map((b) => {
    if (b === null || b === undefined) return null;
    const mine = b.whole && b.site === undefined;
    return F.piecesOf(b.pieces).map((p) => ({
      kind: p.kind,
      line: JSON.stringify({ ...p, x: mine ? p.x - y.land.origin[0] : p.x, y: mine ? p.y - y.land.origin[1] : p.y }),
    }));
  });
}

/** Kinds by name with counts, as a phrase: "3 belt, 1 drill". */
const kindsSaid = (of: Iterable<number>): string => {
  const t = tallyOf([...of].map((k) => [k, 1] as const));
  return [...t].map(([k, n]) => `${n} ${F.KINDS[k] ?? "piece"}`).join(", ") || "none";
};
const resourceSaid = (k: number): string =>
  k === -1 ? "stream" : k === -2 ? "ford" : k === -3 ? "standing redwood" : (F.ITEMS[k] ?? "thing");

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

/** What makes the price of the cheapest plot for sale now: its base, ring, size, and the rise the yard's land gives it. */
function termsOf(y: F.Yard): string {
  const sale = y.land.plots.filter((p) => F.plotState(y, p.plot).state === "for sale");
  const cheapest = sale.toSorted((a, b) => F.plotPrice(y, a.plot) - F.plotPrice(y, b.plot))[0];
  if (cheapest === undefined) return "none for sale";
  const rising = F.risingOwned(y);
  return `${F.plotPrice(y, cheapest.plot)} Coins: base ${cheapest.price}, ring ${cheapest.ring}, ${cheapest.tiles} tiles, rising land owned ${rising.toFixed(2)} guild plots, rises ${F.rises(cheapest) ? "yes" : "no"}`;
}

/** The kind of piece a placed check's line is of. */
const kindOf = (line: string): number => {
  const json = line.slice(line.indexOf(" ") + 1);
  const v: unknown = JSON.parse(json);
  return typeof v === "object" && v !== null && typeof Reflect.get(v, "kind") === "number"
    ? Number(Reflect.get(v, "kind"))
    : -1;
};

/** What laying `before` again as `after` changed (see the head of this file). */
export function relayOf(before: F.Yard, after: F.Yard): Relay {
  const [kb, ka] = [keptOf(before), keptOf(after)];
  const stands = new Set(ka.pieces.map((o) => whereOf(after, o)));
  const back = kb.pieces.filter((o) => !stands.has(whereOf(before, o)));
  // Each piece given back was worth to its player what taking it up gives back (`worthAt`), in thousandths of a Coin.
  const worth = back.reduce((a, o) => a + F.worthAt(before, o.tile) * F.MILLI, 0);
  const lost: string[] = [];
  const explain: string[] = [];
  for (const field of ["done", "hand", "queue", "line", "got", "board", "launches"])
    if (JSON.stringify(kb.rec[field]) !== JSON.stringify(ka.rec[field])) lost.push(field);
  // Plans, each from the land's origin.
  const [pb, pa] = [plansOf(before), plansOf(after)];
  const plansLost = pb.flatMap((plan, k) => {
    const now = pa[k];
    if (plan === null) return [];
    if (now === null || now === undefined)
      return [
        `plan ${k + 1}: ${plan.length} pieces (${kindsSaid(plan.map((p) => p.kind))}) did not carry: it does not read on the new land`,
      ];
    const same =
      JSON.stringify(plan.map((p) => p.line).toSorted()) === JSON.stringify(now.map((p) => p.line).toSorted());
    return same
      ? []
      : [`plan ${k + 1}: ${plan.length} pieces before, ${now.length} after (${kindsSaid(plan.map((p) => p.kind))})`];
  });
  if (plansLost.length > 0) {
    lost.push("blueprints");
    explain.push(
      `blueprints: ${pb.filter((p) => p !== null).length} before, ${pa.filter((p) => p !== null).length} after`,
      ...plansLost,
    );
  }
  if (after.till !== before.till + worth) {
    lost.push("till");
    explain.push(`Coins: ${before.till} before, ${after.till} after, ${worth} given back for pieces (thousandths)`);
  }
  const [ib, ia] = [itemsOf(before, kb.pieces), itemsOf(after, ka.pieces)];
  if (!sameTally(ib, ia)) {
    lost.push("items");
    const depotWas = tallyOf(Array.from(before.depot, (n, k) => [k, n] as const));
    const depotNow = tallyOf(Array.from(after.depot, (n, k) => [k, n] as const));
    for (const k of new Set([...ib.keys(), ...ia.keys()]))
      if ((ib.get(k) ?? 0) !== (ia.get(k) ?? 0))
        explain.push(
          `items: ${F.ITEMS[k] ?? "thing"}, ${ib.get(k) ?? 0} before (${depotWas.get(k) ?? 0} in the depot, the rest on pieces), ${ia.get(k) ?? 0} after (${depotNow.get(k) ?? 0} in the depot)${before.clearing === null ? "" : `; a clearing under way, ${after.clearing === null ? "not carried" : "carried"}`}`,
        );
  }
  if (!sameTally(kinds(kb.pieces, before.spare, []), kinds(ka.pieces, after.spare, back))) lost.push("pieces");
  if (owned(after) < owned(before)) lost.push("land");
  const [rb, ra] = [resourcesOf(before), resourcesOf(after)];
  if (!atLeast(rb, ra)) {
    lost.push("resources");
    for (const [k, n] of rb)
      if ((ra.get(k) ?? 0) < n)
        explain.push(`resources: ${resourceSaid(k)}, ${n} tiles before, ${ra.get(k) ?? 0} after`);
  }
  if (back.length > 0) {
    const why = new Map<string, number>();
    const [dx, dy] = [after.land.origin[0] - before.land.origin[0], after.land.origin[1] - before.land.origin[1]];
    for (const o of back) {
      const p = F.piecesAt(before, [o.tile])[0];
      const said =
        p === undefined ? "not read" : (F.refusals(after, [{ ...p, x: p.x + dx, y: p.y + dy }])[0] ?? "stands");
      const key = `${F.KINDS[o.kind] ?? "piece"}: ${said}`;
      why.set(key, (why.get(key) ?? 0) + 1);
    }
    explain.push(`given back: ${[...why].map(([k, n]) => `${n} ${k}`).join("; ")}`);
  }
  const [a, b] = [tenMinutesOf(copyOf(before)), tenMinutesOf(copyOf(after))];
  const [la, lb] = [new Set(pieceLines(a)), new Set(pieceLines(b))];
  const differ = [...la].filter((l) => !lb.has(l));
  const machines = Math.ceil(apart(pieceLines(a), pieceLines(b)) / 2);
  // What reached the depot in the ten minutes, from where each started.
  const reached = depotGain(before, a) !== depotGain(after, b);
  if (machines > 0 || reached) {
    explain.push(
      `output: machines apart ${kindsSaid(differ.map(kindOf))}; depot sold ${a.sold} before, ${b.sold} after; smog at the start ${smogOf(before)} before, ${smogOf(after)} after, after ten minutes ${smogOf(a)} and ${smogOf(b)}; power made ${a.supply} and ${b.supply}, asked ${a.demand} and ${b.demand}; giving power at the end ${giversOf(a)}, and ${giversOf(b)}; redwoods standing on owned plots ${redwoodsOf(before)} and ${redwoodsOf(after)}, smog those plots clear a count ${clearsOf(before)} and ${clearsOf(after)}; away ${before.seen.tick} and ${after.seen.tick}`,
    );
  }
  const cheapest: readonly [number, number] = [cheapestOf(before), cheapestOf(after)];
  // The land it could buy next, never dearer (12-10, the lead): and never gone.
  if (cheapest[0] >= 0 && (cheapest[1] < 0 || cheapest[1] > cheapest[0])) lost.push("price");
  if (cheapest[0] >= 0 && (cheapest[1] < 0 || cheapest[1] > cheapest[0]))
    explain.push(
      `prices: ${before.plots.length} plots owned before, ${after.plots.length} after; before ${termsOf(before)}; after ${termsOf(after)}`,
    );
  const room: readonly [number, number] = [roomOf(before), roomOf(after)];
  // Room to grow next to what it built, never less (12-10, the lead).
  if (room[1] < room[0]) lost.push("room");
  if (room[1] < room[0]) explain.push(`room next to what it built: ${room[0]} tiles before, ${room[1]} after`);
  const carried = carriedOf(before, after);
  const pools = poolsOf(carried, after.land.w, after.land.h);
  const water = {
    side: straightSide(carried, after.land.w, after.land.h),
    pools: pools.length,
    largest: Math.max(0, ...pools),
  };
  // Carried water natural: no canal, comb, T or box (12-11, the lead).
  if (water.side > WATER_SIDE) {
    lost.push("water shape");
    explain.push(`water carried on: longest straight shore ${water.side} in ${water.pools} pools`);
  }
  const landWorth: readonly [number, number] = [worthOf(before), worthOf(after)];
  // What its land was worth, never less nor more (12-11, the lead): the rise is to count it.
  if (landWorth[1] !== landWorth[0]) {
    lost.push("worth");
    explain.push(`worth of owned land that rises: ${landWorth[0]} Coins before, ${landWorth[1]} after`);
  }
  return {
    lost,
    explain,
    water,
    worth: landWorth,
    outline: [outlineOf(before), outlineOf(after)],
    returned: back.length,
    output: { machines, depot: reached },
    owned: [owned(before), owned(after)],
    room,
    goal: [goalCost(before), goalCost(after)],
    cheapest,
  };
}

/** Numbers sorted, as a line: least, the middle, most. */
export function spread(ns: readonly number[]): string {
  if (ns.length === 0) return "none";
  const s = ns.toSorted((x, z) => x - z);
  return `least ${s[0] ?? 0}, middle ${s[Math.floor(s.length / 2)] ?? 0}, most ${s.at(-1) ?? 0} (of ${s.length})`;
}
