/**
 * A yard's place as kept, and read back: what stands on it (`cells`), the plots it owns, the redwoods
 * it felled and its clearing, on the land it names (`codec.ts` keeps the rest, the
 * player's). A home's place is kept in the yard's own record; each outpost's in a record of its own,
 * by its site, among the home's (`outposts`, version 21: `OUTPOSTS` in `codec.ts`), and put back on
 * its own land, every piece built again through the rules as a home's are, before the player's
 * history is read (`docs/COUNTRY.md` 10).
 */
import { boxPrice } from "./boxes.ts";
import { isDir, plotClearing, setDown } from "./build.ts";
import { fromBase64, toBase64 } from "./bytes.ts";
import { keptOnto, type KeptPiece, packCellSteps, unpackCells } from "./cells.ts";
import { clearingState, clearRefusal, isStart } from "./clearing.ts";
import { restoreJoined } from "./joined.ts";
import { type Steps } from "./steps.ts";
import { JOINABLE } from "./tables.ts";
export { keepsQueue } from "./clearing.ts";
import { chargeOf, keptCharge } from "./clocks.ts";
import { FACTORY_TILES, SHELL_PRICE } from "./content/machines.ts";
import { deckAt } from "./content/projects.ts";
import { tally, untally } from "./counted.ts";
import { deckLand } from "./deck.ts";
import { floorArea, makeFactory } from "./floors.ts";
import {
  isLandId,
  type KeptLand,
  keptLandOf,
  keptOn,
  type Lands,
  piecesOn,
  tileFromCorner,
  tileOn,
} from "./keptland.ts";
import { type Land, plotName, plotNamed } from "./land.ts";
import { keptNames, knownHere, regraded } from "./named.ts";
import { emptyPlace, emptyYard } from "./newyard.ts";
import { outpostOf, standHouse } from "./outposts.ts";
import { hasProjectKey } from "./projects.ts";
import { retiredItem } from "./retired.ts";
import {
  ALL_ITEMS,
  BOX,
  type Goal,
  highest,
  HOLDS,
  isFactory,
  isItem,
  isKind,
  MILLI,
  NONE,
  type Plot,
  price,
  REGRADED,
  SPANS,
} from "./tables.ts";
import { counts, earn, reserve, type Yard } from "./yard.ts";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, most: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : null;

/** The highest site number an outpost is kept under. */
const SITE_MOST = 0xffffffff;

/**
 * The plot being cleared, its name, what it asks for and what it has been given, and whether the queue
 * began it; the plots cleared, by name; how many clearings were begun; and the plots lined up to clear and
 * those the queue handed over unbought, by name (`clearing.ts`): nothing for a yard that has begun none.
 */
export function keptClearing(y: Yard): {
  clearing?: {
    plot: string;
    start: string;
    want: Record<string, number>;
    filled: Record<string, number>;
    queued?: true;
  };
  cleared?: string[];
  begun?: number;
  clearQueue?: string[];
  queueCleared?: string[];
} {
  const c = y.clearing;
  const named = (plots: readonly Plot[]): string[] => plots.map((p) => plotName(y.land, p));
  return {
    ...(c
      ? {
          clearing: {
            plot: plotName(y.land, c.plot),
            start: c.start,
            want: tally(c.want),
            filled: tally(c.filled),
            ...(c.queued ? { queued: true as const } : {}),
          },
        }
      : {}),
    ...(y.cleared.length > 0 ? { cleared: named(y.cleared) } : {}),
    ...(y.begun > 0 ? { begun: y.begun } : {}),
    ...(y.clearQueue.length > 0 ? { clearQueue: named(y.clearQueue) } : {}),
    ...(y.queueCleared.length > 0 ? { queueCleared: named(y.queueCleared) } : {}),
  };
}

/** The first tile of each redwood the yard has felled, in the land's order. */
export const felledTiles = (y: Yard): number[] =>
  y.land.trees.flatMap((tiles, t) => (y.felled[t] === 1 && tiles[0] !== undefined ? [tiles[0]] : []));

/** What a kept piece was paid for at the grade it was kept at, in thousandths of a Coin, at today's prices: one to hand was paid nothing; a box, its design's pieces. */
const paidFor = (y: Yard, o: KeptPiece): number =>
  o.free === true || !isKind(o.kind)
    ? 0
    : (o.kind === BOX ? boxPrice(y, o.design) : price(o.kind, Math.max(1, o.grade ?? 1), o.span ?? 0)) * MILLI;

/**
 * Stands each kept piece again through the rules, as play would build it, and gives it the parts it
 * was kept with: everything but the far mouths of tunnels, which come with their near mouths. A
 * splitter, joiner or sorter kept with no grade by a version that gave them none (`ungraded`) stands
 * at the highest grade the yard may build of its kind. One that cannot stand at the grade it was kept
 * at stands at the highest the yard may build, if it can there. Gives back what is owed for the rest,
 * in thousandths of a Coin: the difference for each piece stood at a lower grade, and for each that
 * could not stand at all, today's price at the grade it was kept at (but for one of the pieces to
 * hand, which goes back to hand).
 */
export function* stand(
  y: Yard,
  pieces: readonly KeptPiece[],
  studied: Goal | undefined,
  ungraded: boolean,
  preTransport: boolean,
): Steps<number> {
  const kept: KeptPiece[] = [];
  const far: KeptPiece[] = [];
  let owed = 0;
  const tiles = y.land.w * y.land.h;
  let n = 0;
  for (const o of pieces) {
    if (++n % 512 === 0) yield;
    const i = whole(o.tile, tiles - 1);
    // The far end of a piece that runs under tiles (a tunnel's far mouth) stands with its way in.
    if (i !== null && isFarMouth(o)) far.push(o);
    else {
      const stood = i === null ? null : standOne(y, i, o, ungraded, preTransport);
      if (i === null || stood === null) owed += paidFor(y, o);
      else {
        kept.push(o);
        owed += stood;
      }
    }
  }
  for (const o of far) {
    const i = whole(o.tile, tiles - 1);
    if (i !== null && standsWithItsWayIn(y, i, o)) kept.push(o);
  }
  yield;
  for (const o of kept) {
    keptOnto(y, o.tile, o, studied);
    if (++n % 512 === 0) yield;
  }
  if (kept.some((o) => o.ways && JOINABLE[o.kind]))
    restoreJoined(
      y,
      kept.map((o) => o.tile),
    );
  return owed;
}

/** Whether a kept piece is the far mouth of a piece that runs under tiles, of a real kind and way. */
const isFarMouth = (o: KeptPiece): boolean =>
  isKind(o.kind) && isDir(o.dir) && SPANS[o.kind] === 1 && (o.span ?? 0) < 0;

/** Whether a far mouth kept on tile `i` stood there with its way in: of its kind, span and way. */
const standsWithItsWayIn = (y: Yard, i: number, o: KeptPiece): boolean =>
  y.kind[i] === o.kind && (y.span[i] ?? 0) < 0 && y.span[i] === o.span && y.dir[i] === o.dir;

/**
 * Stands one kept piece on its tile `i` (not a tunnel's far mouth), at the grade it was kept at or
 * else the highest the yard may build: what is owed for it then (the difference for a lower grade, in
 * thousandths of a Coin), or null for one that cannot stand at all.
 */
function standOne(y: Yard, i: number, o: KeptPiece, ungraded: boolean, preTransport: boolean): number | null {
  const { kind: k, dir: d } = o;
  if (y.kind[i] !== NONE || !isKind(k) || !isDir(d)) return null;
  const span = o.span ?? 0;
  const x = i % y.land.w;
  const z = (i - x) / y.land.w;
  const kept = regraded(k, o.grade, ungraded, preTransport, REGRADED, () => highest(y.open, k));
  const parts = (grade: number) =>
    SPANS[k] === 1
      ? { span, grade }
      : k === BOX && o.design !== undefined
        ? { grade, design: o.design, kept: true }
        : isFactory(k)
          ? { grade, kept: true }
          : { grade };
  // Only a piece kept as one the yard had to hand takes the place of one: the rest were paid for.
  const spare = y.spare[k] ?? 0;
  if (o.free !== true) y.spare[k] = 0;
  // setDown checks the rules before it changes the yard. Only a refusal needs a second try.
  // Leave lines uncoloured until keptOnto restores each piece's own tint.
  let grade = kept;
  let did = setDown(y, k, x, z, d, Infinity, parts(grade));
  if (!did.ok) {
    const top = Math.max(1, highest(y.open, k));
    if (top < kept) {
      grade = top;
      did = setDown(y, k, x, z, d, Infinity, parts(grade));
    }
  }
  if (o.free !== true) y.spare[k] = spare;
  if (!did.ok) return null;
  // Stood lower than it was kept at: the difference, as today's prices have it.
  return grade < kept && o.free !== true ? (price(k, kept, span) - price(k, grade, span)) * MILLI : 0;
}

/** Puts back what a yard did to its land, once its plots are back: the redwoods it felled and its clearing. A yard's smog, kept until 2026-12-12, is let go. */
export function landOnto(y: Yard, raw: Rec, on: KeptLand): void {
  felledOnto(y, raw.felled, on);
  clearedOnto(y, raw.cleared);
  y.begun = whole(raw.begun, 1e9) ?? 0;
  y.clearing = isRec(raw.clearing) ? clearingOf(y, raw.clearing) : null;
  y.clearQueue = plotsOnto(y, raw.clearQueue, (p) => clearingState(y, p) === "to clear");
  y.queueCleared = plotsOnto(y, raw.queueCleared, (p) => y.cleared.includes(p) && !y.plots.includes(p));
}

/** Plots kept by name, each the land has and `still` holds for, once, no more than the land has; anything else kept is let go. */
function plotsOnto(y: Yard, kept: unknown, still: (p: Plot) => boolean): Plot[] {
  const plots: Plot[] = [];
  for (const name of Array.isArray(kept) ? kept.slice(0, y.land.plots.length) : []) {
    const p = plotNamed(y.land, name);
    if (p !== null && still(p) && !plots.includes(p)) plots.push(p);
  }
  return plots;
}

/** Puts back the plots cleared, each the land has with a clearing, once; anything else kept is let go. */
function clearedOnto(y: Yard, cleared: unknown): void {
  for (const name of Array.isArray(cleared) ? cleared.slice(0, y.land.plots.length) : []) {
    const p = plotNamed(y.land, name);
    if (p !== null && plotClearing(y.land, p) && !y.cleared.includes(p)) y.cleared.push(p);
  }
}

/**
 * The plot being cleared, put back once the count of clearings begun is back, if it could be taken
 * on now: by its name (`isStart`), asking for what it asked for when it began (something), and with
 * what it was given, no more than it wants; else nothing.
 */
function clearingOf(y: Yard, kept: Record<string, unknown>): Yard["clearing"] {
  const p = plotNamed(y.land, kept.plot);
  const start = isStart(kept.start) ? kept.start : null;
  const want = untally(kept.want, 1e6);
  if (p === null || start === null || clearRefusal(y, p) !== null || !want.some((k) => k > 0)) return null;
  const given = untally(kept.filled, 1e6);
  const filled = counts();
  for (const k of ALL_ITEMS) filled[k] = Math.min(given[k] ?? 0, want[k] ?? 0);
  return { plot: p, start, want, filled, ...(kept.queued === true ? { queued: true as const } : {}) };
}

/**
 * Fells each redwood kept as felled, by a tile of it on the land the yard was kept on (`on`), on a
 * plot the yard owns; anything else kept is let go. No more are read than the land has redwoods, as many as a yard ever keeps.
 */
function felledOnto(y: Yard, kept: unknown, on: KeptLand): void {
  const { land } = y;
  for (const v of Array.isArray(kept) ? kept.slice(0, land.trees.length) : []) {
    const i = tileOn(on, land, whole(v, on.w * on.h - 1) ?? -1);
    const t = land.tree[i] ?? -1;
    const plot = land.plots[land.plot[i] ?? NONE];
    if (t >= 0 && plot && y.plots.includes(plot.plot)) y.felled[t] = 1;
  }
}

/** An empty yard with as many holders' rows as the kept pieces hold things, and tunnel rows as they go in under the ground. */
export function roomFor(land: Land, pieces: readonly KeptPiece[]): Yard {
  const y = emptyYard(land);
  reserve(y, pieces.filter((o) => HOLDS[o.kind] === 1).length, pieces.filter((o) => (o.span ?? 0) > 0).length);
  return y;
}

// ---------- outposts ----------

/** A home's outposts as kept, each its place by its site, in the order taken: nothing for a home with none. `clocked`: as version 27 keeps them. */
export function* keptOutposts(y: Yard, clocked: boolean): Steps<{ outposts?: Rec[] }> {
  if (y.outposts.length === 0) return {};
  const outposts: Rec[] = [];
  for (const o of y.outposts) {
    yield;
    outposts.push({
      site: o.site,
      land: o.land.id ?? keptLandOf(o.land),
      charge: keptCharge(o.charge, clocked),
      plots: o.plots.map((p) => plotName(o.land, p)),
      ...(o.felled.includes(1) ? { felled: felledTiles(o) } : {}),
      ...keptClearing(o),
      cells: toBase64(yield* packCellSteps(o)),
    });
  }
  return { outposts };
}

/**
 * Puts back a home's outposts as kept (`keptOutposts`), each on its land from `lands` by its id, its
 * pieces stood through the rules and what cannot stand paid back into the player's till, as a home's
 * are; `studied` is the research being studied, for a Study's work. Nothing for a home kept with
 * none. Says false for any that cannot be read (a land not given, pieces that are not pieces, two of
 * one site, or anything this Leaf does not know): the state is then not read at all.
 */
export function* outpostsOnto(
  home: Yard,
  kept: unknown,
  lands: Lands,
  studied: Goal | undefined,
  clocked: boolean,
): Steps<boolean> {
  if (kept === undefined) return true;
  if (!Array.isArray(kept)) return false;
  for (const o of kept) {
    yield;
    const read = isRec(o) ? outpostRead(home, o, lands) : null;
    if (read === null) return false;
    const { site, land, on, pieces } = read;
    const outpost = standHouse(outpostOf(home, { ...emptyPlace(land), site }));
    reserve(outpost, pieces.filter((p) => HOLDS[p.kind] === 1).length, pieces.filter((p) => (p.span ?? 0) > 0).length);
    outpost.charge = chargeOf(o.charge, clocked) ?? 0;
    for (const name of Array.isArray(o.plots) ? o.plots : []) {
      const p = plotNamed(land, name);
      if (p !== null && !outpost.plots.includes(p)) outpost.plots.push(p);
    }
    landOnto(outpost, o, on);
    yield;
    earn(home, yield* stand(outpost, piecesOn(on, land, pieces), studied, false, false));
  }
  return true;
}

/** An outpost as kept, read: its site, its land from `lands`, the land it was kept on and its pieces; null for one that cannot be read, or of a site the home has. */
function outpostRead(
  home: Yard,
  o: Rec,
  lands: Lands,
): { site: number; land: Land; on: KeptLand; pieces: KeptPiece[] } | null {
  const site = whole(o.site, SITE_MOST);
  const deck = deckAt(site);
  const land =
    deck && hasProjectKey(home, deck.key) ? deckLand(deck) : isLandId(o.land) ? lands.get(o.land) : undefined;
  if (site === null || !land || typeof o.cells !== "string" || home.outposts.some((p) => p.site === site)) return null;
  const on = keptOn(o, land);
  const bytes = fromBase64(o.cells);
  const pieces = on && bytes ? unpackCells(bytes, on.w * on.h) : null;
  if (!on || !Array.isArray(pieces) || !knownHere(keptNames(o, pieces, [], on.w * on.h), land)) return null;
  return { site, land, on, pieces };
}

/** A shell is packed among the ordinary pieces. Its own record keeps a stable address, the
 * machines on the other side and any goods already crossing the wall. */
export function* keptFloors(home: Yard): Steps<Rec[]> {
  const floors: Rec[] = [];
  for (const y of [home, ...home.outposts]) {
    for (const f of Array.from(y.factories.values()).toSorted((a, b) => a.tile - b.tile)) {
      yield;
      floors.push({
        yard: y.site,
        at: tileFromCorner(y.land, f.tile),
        kind: y.kind[f.tile],
        site: f.floor.site,
        ...(f.paid ? { paid: f.paid, walls: f.walls } : {}),
        ...(f.plan > 0 ? { plan: f.plan, version: f.version } : {}),
        cells: toBase64(yield* packCellSteps(f.floor)),
        ports: f.ports.map((p) => (p.count ? [Number(p.inward)].concat(Array.from(p.cargo.subarray(0, p.count))) : [])),
      });
    }
  }
  return floors;
}

/** Missing or duplicate floors make the entire save unreadable. There is no fallback to an
 * empty shell when a layout, a kind or a travelling item is unknown. */
export function* floorsOnto(home: Yard, raw: Rec, studied: Goal | undefined, purchased: boolean): Steps<boolean> {
  if (raw.factorySerial === undefined) return !home.factorySerial && raw.floors === undefined;
  const serial = whole(raw.factorySerial, SITE_MOST);
  if (!serial || !Array.isArray(raw.floors) || raw.floors.length !== home.factorySerial) return false;
  const sites = new Set<number>();
  let index = 0,
    area = 0;
  for (const y of [home, ...home.outposts]) {
    for (const shell of Array.from(y.factories.values()).toSorted((a, b) => a.tile - b.tile)) {
      yield;
      const o: unknown = raw.floors[index++];
      const kind = y.kind[shell.tile];
      if (
        !isRec(o) ||
        o.yard !== y.site ||
        o.at !== tileFromCorner(y.land, shell.tile) ||
        kind === undefined ||
        o.kind !== kind ||
        typeof o.site !== "number" ||
        !whole(-o.site, serial) ||
        sites.has(o.site) ||
        typeof o.cells !== "string" ||
        !Array.isArray(o.ports) ||
        o.ports.length !== shell.ports.length
      )
        return false;
      sites.add(o.site);
      const paid = o.paid === undefined ? 0 : whole(o.paid, SHELL_PRICE.limit);
      if (paid === null || (paid ? !purchased || typeof o.walls !== "boolean" : o.walls !== undefined)) return false;
      const walls = o.walls === true;
      area += floorArea(kind, walls);
      if (area > FACTORY_TILES) return false;
      // These tile numbers, and even the wall locations, belong to the saved floor.
      const f = walls ? shell : makeFactory(y, shell.tile, kind, o.site, walls, paid);
      if (walls) {
        Object.assign(f.floor, { site: o.site });
        Object.assign(f, { paid });
      }
      if (o.plan !== undefined) {
        const plan = home.factoryPlans.find((b) => b.id === o.plan && b.kind === o.kind);
        if (!plan || plan.walls !== walls) return false;
        const version = whole(o.version, plan.version);
        if (!version) return false;
        f.plan = plan.id;
        f.version = version;
      }
      const bytes = fromBase64(o.cells);
      const pieces = bytes && unpackCells(bytes, f.floor.kind.length);
      if (!Array.isArray(pieces) || pieces.some((p) => !isKind(p.kind) || isFactory(p.kind) || p.kind === BOX))
        return false;
      reserve(
        f.floor,
        pieces.filter((p) => HOLDS[p.kind] === 1).length,
        pieces.filter((p) => (p.span ?? 0) > 0).length,
      );
      if ((yield* stand(f.floor, pieces, studied, false, false)) !== 0) return false;
      if (pieces.some((p) => f.floor.kind[p.tile] !== p.kind)) return false;
      for (let j = 0; j < f.ports.length; j++) {
        const items: unknown = o.ports[j],
          p = f.ports[j];
        if (!p || !Array.isArray(items)) return false;
        if (!items.length) continue;
        if (items.length < 2 || items.length > 1 + p.cargo.length || (items[0] !== 0 && items[0] !== 1)) return false;
        p.inward = items[0] === 1;
        for (const n of items.slice(1)) {
          if (typeof n !== "number" || !Number.isInteger(n)) return false;
          if (retiredItem(n)) continue;
          if (!isItem(n)) return false;
          p.cargo[p.count++] = n;
        }
      }
    }
  }
  home.factorySerial = serial;
  return true;
}
