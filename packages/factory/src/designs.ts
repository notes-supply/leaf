/**
 * Designs: a block a member built in their own yard with today's pieces, kept as one (`saveDesign`),
 * lifted out onto a land of its own, fed without limit and measured once by Leaf's worker (`measure.ts`):
 * whole counts of what went in and what came out over a span of ticks it comes round in, and the power it
 * draws. A box is one piece that does just what its design measured. A design is the player's for ever:
 * a change of what its measuring reads measures it again (`toMeasure`), and none is thrown away but by its owner.
 *
 * Lifted out, each line that came into the block from a piece beside it is fed from a crate that never
 * runs out, of a thing the machines it reaches take (`feedsOf`), as a player brings one thing a line; each line
 * that left it for a piece beside it ends in a shut crate emptied every tick. Everything stands in
 * power. It runs `DESIGN_WARM` ticks, then is counted until it comes round (`measure.ts`). What it measures depends on
 * its pieces and the rules alone: it runs with everything open, so one block measures the same for
 * every member.
 */
import { boosted, boxesOf, piecesPrice, refreshBoxes } from "./boxes.ts";
import { type Dir, isDir } from "./build.ts";
import { fromBase64, toBase64 } from "./bytes.ts";
import {
  ACROSS,
  BUFFER,
  DESIGN_BUDGET,
  DESIGN_KINDS,
  DESIGN_SPAN_MOST,
  DESIGN_WARM,
  DESIGN_WINDOW,
  DESIGNS_MOST,
  GRADES,
  MEASURE_VERSION,
} from "./content/machines.ts";
import { tally, untally } from "./counted.ts";
import { KIND_DEFS, RULES } from "./kinds/list.ts";
import { toward } from "./land.ts";
import { CHARGED } from "./launch.ts";
import { EVERYTHING, FILL, handsTo, lift } from "./lift.ts";
import {
  boxOf,
  clocksOf,
  keptOf,
  packPieces,
  type Piece,
  pieceRefusal,
  piecesAt,
  piecesOf,
  placed,
  tilesOf,
} from "./pieces.ts";
import { packPrint, unpackPrint } from "./prints.ts";
import { pieceOf, sizeOf } from "./sizes.ts";
import {
  ALL_GOALS,
  ALL_ITEMS,
  BOX,
  type DesignRoom,
  DRAW,
  FIXED,
  GOALS,
  GROW_OF,
  isKind,
  type Item,
  ITEM_COUNT,
  ITEM_INFO,
  itemNamed,
  kind,
  KIND_COUNT,
  KIND_INFO,
  kindNamed,
  LEAPFROG,
  loadHolds,
  makesThing,
  MIX_OF,
  NONE,
  type Open,
  PACE,
  POWER,
  RECIPE,
  recipesFor,
  UNPACKER,
  WORK_OF,
} from "./tables.ts";
import { pickupOf, unpackWays } from "./tiles.ts";
import { nextOf, takes } from "./wire.ts";
import { type Counts, counts, holderOf, type Landing, type Print, type PrintBox, type Yard } from "./yard.ts";

export { DESIGN_WARM, DESIGN_WINDOW } from "./content/machines.ts";

/**
 * A tile beside a design where a line crossed it as it stood in its yard, from the corner of its box
 * (so -1 to its width or height): the crate lifted out there faces `dir`, into the block where things
 * came in (`feeds`), away from it where they went out.
 */
export interface Edge {
  readonly x: number;
  readonly y: number;
  readonly dir: Dir;
  readonly feeds: boolean;
}

/**
 * What a design did, measured under the rules of `stamp`: what went in and came out over `span` ticks, and its draw,
 * in thousandths. Where it never came round, an hour's of each, rounded (`measure.ts`), with `cut` saying by how
 * many an hour each thing out was rounded down: it runs unevenly.
 */
export interface Measured {
  readonly stamp: string;
  readonly span: number;
  readonly ins: Counts;
  readonly outs: Counts;
  readonly draw: number;
  readonly cut?: Counts;
  /** Why it could not be measured, where it could not (it piles up, it gives out more than the player's room): it does nothing, and says so. */
  readonly why?: string;
}

/** A design: its number (never given twice, `Yard.designsMade`), its box, its pieces from the box's corner, where lines crossed it, and what it measured. */
export interface Design {
  readonly id: number;
  readonly w: number;
  readonly h: number;
  readonly pieces: readonly Piece[];
  readonly edges: readonly Edge[];
  readonly made: Measured;
}

/** The tier each kind and each thing first opens at: 0 for one open from the start. */
const OPENS = ((): { readonly kinds: Uint8Array; readonly items: Uint8Array } => {
  const kinds = new Uint8Array(KIND_COUNT).fill(255);
  const items = new Uint8Array(ITEM_COUNT).fill(255);
  for (const g of ALL_GOALS) {
    const info = GOALS[g];
    if (!info) continue;
    for (const name of info.unlocks.kinds ?? []) {
      const k = kindNamed(name);
      if (k !== null) kinds[k] = Math.min(kinds[k] ?? 255, info.tier);
    }
    for (const name of info.unlocks.recipes ?? []) {
      const n = itemNamed(name);
      if (n !== null) items[n] = Math.min(items[n] ?? 255, info.tier);
    }
  }
  for (const a of [kinds, items]) for (let k = 0; k < a.length; k++) if (a[k] === 255) a[k] = 0;
  return { kinds, items };
})();

/** What a design may be for a member with what is open (`Open.designs`): none before tier 6's commission. */
export const designRoom = (open: Open): DesignRoom | null => open.designs;

/** 1 for each kind a design may hold (`DESIGN_KINDS`). */
const HOLDS = (() => {
  const out = new Uint8Array(KIND_COUNT);
  for (const name of DESIGN_KINDS) {
    const k = kindNamed(name);
    if (k !== null) out[k] = 1;
  }
  return out;
})();

/** Copy at the machine's grade or slower. Leave the source and its overclock slots alone. */
export function forDesign(p: Piece): Piece {
  if (!boosted(p)) return p;
  const { clock: _clock, ...copy } = p;
  return copy;
}

/** Why a piece cannot go in a design of a member with what is open, who may make things of tiers up to `upTo`; or nothing. */
export function pieceWhy(open: Open, p: Piece, upTo: number): string | null {
  const name = KIND_INFO[p.kind]?.name ?? "piece";
  if (HOLDS[p.kind] !== 1) return `A design cannot hold a ${name}`;
  if (boosted(p)) return "Machines inside a Modular Machine run at 100% at most";
  const locked = pieceRefusal(open, p);
  if (locked !== null) return locked;
  const rules = RULES[p.kind];
  if (rules?.work === null) return null;
  const { kinds, items } = OPENS;
  const tier = kinds[p.kind] ?? 0;
  if (tier > upTo) return `The ${name} is of tier ${tier}: a design makes only what tiers up to ${upTo} make`;
  if (rules?.set.recipe && p.recipe === undefined) return `Tell the ${name} what to make first`;
  if (p.recipe !== undefined && makesThing(p.kind, p.recipe)) {
    const of = items[p.recipe] ?? 0;
    const thing = ITEM_INFO[p.recipe]?.name ?? "That";
    if (of > upTo) return `${thing} is of tier ${of}: a design makes only what tiers up to ${upTo} make`;
  }
  return null;
}

/** Whether a box `w` by `h` fits a room, either way about. */
const fits = (w: number, h: number, r: DesignRoom): boolean => (w <= r.w && h <= r.h) || (w <= r.h && h <= r.w);

/** Whether the piece on `from` hands things to the tile beside it `to`, and that takes them from that side. */
const meets = (y: Yard, from: number, to: number): boolean => handsTo(y, from).includes(to) && takes(y, to, from);

const MEETS_TWICE = "A piece just outside it meets it at more than one tile: take it in, or leave it out";

/** Why some tiles of a yard cannot be kept as a design (`saveDesignWhy`), and the tile it is about where it is one: a piece in them, or one just outside. */
export interface DesignWhy {
  readonly why: string;
  readonly tile: number | null;
}

/**
 * Where lines cross a set of pieces in their yard, from the corner of their box: each tile beside them
 * where a piece hands into one of them, or takes from one of them. Says why not where a piece beside
 * them meets them at more than one tile, or both ways, or where another of them hands toward it: the
 * crate lifted out there would take what the piece beside it did not.
 */
function edgesOf(
  y: Yard,
  pieces: readonly Piece[],
  box: { x: number; y: number },
  hatches?: readonly number[],
): Edge[] | DesignWhy {
  const inside = new Set(tilesOf(y, pieces));
  // Measuring substitutes adjacent crates at the boundary. Keep each
  // spring's pickup and landing inside so neither can become a probe.
  for (let i = y.kind.indexOf(LEAPFROG); i >= 0; i = y.kind.indexOf(LEAPFROG, i + 1)) {
    const pickup = pickupOf(y, i);
    const landing = nextOf(y, i);
    if (inside.has(i) !== inside.has(pickup) || inside.has(i) !== inside.has(landing))
      return { why: "Include the Arm, its pickup and its landing together", tile: i };
  }
  const edges = new Map<number, Edge>();
  const meeting = new Map<number, number>();
  const W = y.land.w;
  for (const t of inside)
    for (let d = 0; d < 4; d++) {
      const o = toward(y.land, t, d);
      if (o < 0 || inside.has(o) || (y.kind[o] ?? NONE) === NONE) continue;
      const input = hatches !== undefined && y.holders.open[holderOf(y, o)] === 1;
      const feeds = (!hatches || input) && meets(y, o, t);
      const goes = meets(y, t, o);
      if (input && goes) return { why: "An input hatch cannot take things back", tile: o };
      if (!feeds && !goes) continue;
      if ((feeds && goes) || edges.has(o)) return { why: MEETS_TWICE, tile: pieceOf(y, o) };
      const dir = feeds ? (d + 2) & 3 : d;
      if (!isDir(dir)) continue;
      edges.set(o, { x: (o % W) - box.x, y: Math.floor(o / W) - box.y, dir, feeds });
      meeting.set(o, pieceOf(y, t));
    }
  for (const [o, own] of meeting)
    for (let d = 0; d < 4; d++) {
      const t = toward(y.land, o, d);
      if (t >= 0 && inside.has(t) && pieceOf(y, t) !== own && handsTo(y, t).includes(o))
        return { why: MEETS_TWICE, tile: pieceOf(y, o) };
    }
  if (hatches) {
    // When lines can take several ingredients, their order breaks ties. Preserve the test run's order.
    const ordered: Edge[] = [];
    for (const tile of hatches) {
      const edge = edges.get(tile);
      if (!edge) return { why: "Connect every hatch to a machine or belt", tile };
      ordered.push(edge);
    }
    if (!ordered.some((e) => !e.feeds)) return { why: "Point a machine or belt into an output hatch", tile: null };
    return ordered;
  }
  return [...edges.values()];
}

/** How many kinds of things a count has any of. */
const kindsIn = (c: Counts): number => ALL_ITEMS.reduce((sum, n) => sum + ((c[n] ?? 0) > 0 ? 1 : 0), 0);

/** What each line coming into a design is fed as it is measured, by its edges' order (`Design.edges`, those that feed). */
export function designFeeds(d: Design): Item[][] | string {
  const l = lift(d.pieces, d.w, d.h, d.edges);
  return typeof l === "string" ? l : l.feeds.map((f) => Array.from(f.things));
}

/** What a design's measuring reads beyond its pieces, by the kinds and things they are: made once a design (`designStamp`). */
const STAMPS = new WeakMap<Design, string>();

/**
 * A design's stamp: 32 bits of what measuring it reads beyond its pieces, and the hand-kept version of how pieces
 * behave (`MEASURE_VERSION`, which `measure-version.test.ts` holds to three designs' measures): for each kind among its
 * pieces its draw, size, pace, work and what it stands in for; each recipe its machines are told; the grades' paces,
 * carries and draws, and the measuring's own numbers. A design measured under another stamp is measured again
 * (`toMeasure`); a deploy that changes none of these measures nothing.
 */
export function designStamp(d: Design): string {
  const known = STAMPS.get(d);
  if (known !== undefined) return known;
  const kinds = [...new Set(d.pieces.map((p) => p.kind))].toSorted((a, b) => a - b);
  const recipes = [...new Set(d.pieces.flatMap((p) => (p.recipe === undefined ? [] : [p.recipe])))].toSorted(
    (a, b) => a - b,
  );
  const read = JSON.stringify([
    MEASURE_VERSION,
    [DESIGN_WARM, DESIGN_WINDOW, DESIGN_SPAN_MOST, DESIGN_BUDGET, FILL, ACROSS, BUFFER],
    GRADES,
    PACE,
    // A machine told nothing (the airworks) makes what its kind may: its recipes are read as a told one's are.
    kinds.map((k) => [
      k,
      DRAW[k],
      sizeOf(k, 0),
      WORK_OF[k],
      KIND_DEFS[k]?.as ?? null,
      MIX_OF[k] ?? null,
      GROW_OF[k] ?? null,
      RULES[k]?.set.recipe ? null : recipesFor(EVERYTHING, k),
    ]),
    recipes.map((n) => [n, RECIPE[n] ?? null]),
    // What chargers and unpackers read beyond their kinds: the charge's times, and what each load holds.
    kinds.includes(kind("charger")) ? CHARGED : null,
    kinds.includes(UNPACKER) ? ALL_ITEMS.map(loadHolds) : null,
  ]);
  let h = 0x811c9dc5;
  for (let k = 0; k < read.length; k++) h = Math.imul(h ^ read.charCodeAt(k), 0x01000193);
  const stamp = `m${MEASURE_VERSION}.${(h >>> 0).toString(36)}`;
  STAMPS.set(d, stamp);
  return stamp;
}

/** What Leaf's worker measured, as it travels (`measureText`), read back: what it measured, why not, or null for text that is neither. */
export function measureResult(text: string): Measured | string | null {
  const v = parsed(text);
  if (isRec(v) && typeof v.why === "string" && v.why.length <= WHY_MOST) return v.why;
  return measuredRead(v);
}

/** Whether a measure is kept as no Leaf before spans kept one (`SPANNED`): over a span other than a window, or rounded. */
export const isSpanned = (m: Measured): boolean => m.span !== DESIGN_WINDOW || m.cut !== undefined;

/** What a design measured, as kept (`keptDesign`) and as a measure travels (`measureText`). */
export const keptMeasured = (m: Measured): Record<string, unknown> => ({
  stamp: m.stamp,
  ...(m.span === DESIGN_WINDOW ? {} : { span: m.span }),
  in: tally(m.ins),
  out: tally(m.outs),
  draw: m.draw,
  ...(m.cut === undefined ? {} : { cut: tally(m.cut) }),
  ...(m.why === undefined ? {} : { why: m.why }),
});

/** A measure on its way, as kept and as an answer carries it (`Answer.landing`): its tick, its design, and what it measured or why not. */
export const keptLanding = (l: Landing): Record<string, unknown> => ({
  at: l.at,
  design: l.design,
  ...(l.made ? { made: keptMeasured(l.made) } : {}),
  ...(l.why === undefined ? {} : { why: l.why }),
});

/** Measures on their way read back (`keptLanding`), each to one of the player's designs (when given), in the order they land. */
export function landingRead(v: unknown, designs?: readonly Design[]): Landing[] {
  const out: Landing[] = [];
  for (const l of Array.isArray(v) ? v : []) {
    if (!isRec(l) || !whole(l.at, 0, 1e12) || !whole(l.design, 1, 1e9)) continue;
    if (designs && !designs.some((d) => d.id === l.design)) continue;
    const made = measuredRead(l.made);
    const why = typeof l.why === "string" && l.why.length <= WHY_MOST ? l.why : undefined;
    if (made) out.push({ at: l.at, design: l.design, made });
    else if (why !== undefined) out.push({ at: l.at, design: l.design, why });
  }
  return out.toSorted((a, b) => a.at - b.at);
}

/** The longest a measure's why may be, as kept. */
const WHY_MOST = 200;

/** What a design measured read back as kept (`keptMeasured`); none for what is not one. */
function measuredRead(v: unknown): Measured | null {
  if (!isRec(v) || typeof v.stamp !== "string" || !whole(v.draw, 0, COUNT_MOST * POWER)) return null;
  // Measured before spans, over a window.
  const span = v.span === undefined ? DESIGN_WINDOW : v.span;
  if (!whole(span, 1, DESIGN_SPAN_MOST)) return null;
  const cut = v.cut === undefined ? {} : { cut: untally(v.cut, COUNT_MOST) };
  const why = typeof v.why === "string" && v.why.length <= WHY_MOST ? { why: v.why } : {};
  return {
    stamp: v.stamp,
    span,
    ins: untally(v.in, COUNT_MOST),
    outs: untally(v.out, COUNT_MOST),
    draw: v.draw,
    ...cut,
    ...why,
  };
}

/** Text as JSON, or null for text that is none. */
export function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** What a design saved and not yet measured has measured: nothing, under no stamp. */
const UNMEASURED = (): Measured => ({ stamp: "", span: DESIGN_WINDOW, ins: counts(), outs: counts(), draw: 0 });

/** Whether a design is still being measured: saved, and its measure not landed (`Yard.landing`). No box of it may be set down. */
export const isMeasuring = (d: Design): boolean => d.made.stamp === "";

/** Whether a design was measured under what its measuring reads now (`designStamp`). */
export const isFresh = (d: Design): boolean => d.made.stamp === designStamp(d);

/**
 * The player's designs Leaf has to measure (`FACTORY.asks`), the first first: each saved and not measured, then each
 * measured under another stamp that a box stands of, then the rest so; none whose measure is on its way (`landing`).
 */
export function toMeasure(y: Yard): Design[] {
  const home = y.home ?? y;
  const coming = new Set(home.landing.map((l) => l.design));
  const due = home.designs.filter((d) => !coming.has(d.id) && !isFresh(d));
  const order = (d: Design): number => (isMeasuring(d) ? 0 : boxesOf(home, d.id) > 0 ? 1 : 2);
  return due.toSorted((a, b) => order(a) - order(b) || a.id - b.id);
}

/** How many ticks after Leaf has a measure it lands: time enough for a page to hear of it first (`hear`). */
export const LANDS_AFTER = 50;

/**
 * What Leaf's worker measured of the player's design (or why it cannot be measured), put on its way: it lands
 * `LANDS_AFTER` ticks on (`landedNow`), at a tick both Leaf and the page see (`Answer.landing`).
 */
export function landMeasure(y: Yard, id: number, result: Measured | string, after = LANDS_AFTER): void {
  const home = y.home ?? y;
  const landing: Landing = {
    at: home.tick + after,
    design: id,
    ...(typeof result === "string" ? { why: result } : { made: result }),
  };
  home.landing = [...home.landing.filter((l) => l.design !== id), landing].toSorted((a, b) => a.at - b.at);
}

/** Why a design measured as `made` cannot be kept by a player with what is open: what comes out of it, and what goes in, against their room; or nothing. */
function roomWhy(open: Open, made: Measured): string | null {
  const room = designRoom(open);
  if (room === null) return "Designs open once tier 6's commission is finished";
  const out = kindsIn(made.outs);
  if (out === 0) return "Nothing comes out of it";
  if (out > room.outs) return `It gives out ${out} kinds of things: a design gives out at most ${room.outs}`;
  const fed = kindsIn(made.ins);
  return fed > room.ins ? `It takes in ${fed} kinds of things: a design takes in at most ${room.ins}` : null;
}

/**
 * Every measure due by the yard's tick put on its design (`tick.ts`, as the clock reaches it on Leaf and the page
 * alike), each with the player's news: what it measured, or why it cannot be kept as measured (it piles up, a design
 * saved gives out more kinds than the player's room), when it does nothing and says why on its own row until the player
 * forgets it. None is ever let go. Every box of it does it as measured now.
 */
export function landedNow(y: Yard): void {
  const home = y.home ?? y;
  const due = home.landing.filter((l) => l.at <= home.tick);
  if (due.length === 0) return;
  home.landing = home.landing.filter((l) => l.at > home.tick);
  for (const l of due) {
    const k = home.designs.findIndex((d) => d.id === l.design);
    const d = home.designs[k];
    if (!d) continue;
    const why = l.why ?? (l.made && isMeasuring(d) ? roomWhy(home.open, l.made) : null);
    if (why === null && l.made) {
      home.designs[k] = { ...d, made: l.made };
      home.news.push({ kind: "measured", design: d.id });
    } else {
      // Never let go: it does nothing, says why, and is measured again when what it reads changes.
      home.designs[k] = { ...d, made: { ...UNMEASURED(), stamp: designStamp(d), why: why ?? "It cannot be measured" } };
      home.news.push({ kind: "unmeasured", design: d.id, why: why ?? "It cannot be measured" });
    }
    refreshBoxes(home, d.id);
  }
}

/**
 * Keeps the pieces on some tiles of a yard as a design of its player's, to be measured (`isMeasuring`): says why
 * not, and the tile it is about where it is one, or nothing once it is kept. Leaf's worker measures it, and it is
 * kept or let go as the measure lands.
 */
export function saveDesignWhy(
  y: Yard,
  tiles: readonly number[],
  workshop?: { floor: Yard; hatches: readonly number[] },
): DesignWhy | null {
  const floor = workshop?.floor ?? y;
  const no = (why: string, tile: number | null = null): DesignWhy => ({ why, tile });
  const room = designRoom(y.open);
  if (room === null) return no("Designs open once tier 6's commission is finished");
  const found = piecesAt(floor, tiles).map(forDesign);
  if (found.length === 0) return no("There is nothing here to save");
  if (y.designs.length >= DESIGNS_MOST)
    return no(`You keep ${DESIGNS_MOST} designs, the most there may be: forget one first`);
  const box = boxOf(found);
  if (!fits(box.w, box.h, room))
    return no(`A design is at most ${room.w} by ${room.h} tiles: this is ${box.w} by ${box.h}`);
  for (const p of found) {
    const why = pieceWhy(y.open, p, room.upTo);
    if (why !== null) return no(why, p.y * floor.land.w + p.x);
  }
  const edges = edgesOf(floor, found, box, workshop?.hatches);
  if (!Array.isArray(edges)) return edges;
  const pieces = placed(found, 0, 0, 0);
  const l = lift(pieces, box.w, box.h, edges);
  if (typeof l === "string") return no(l);
  const fed = new Set(l.feeds.flatMap((f) => f.things)).size;
  if (fed > room.ins) return no(`It would take in ${fed} kinds of things: a design takes in at most ${room.ins}`);
  // Measured by Leaf's worker, off the thread that serves (`toMeasure`), and kept or let go as the measure lands.
  y.designsMade++;
  y.designs.push({ id: y.designsMade, w: box.w, h: box.h, pieces, edges, made: UNMEASURED() });
  return null;
}
/** `saveDesignWhy`, saying only why not. */
export const saveDesign = (y: Yard, tiles: readonly number[]): string | null => saveDesignWhy(y, tiles)?.why ?? null;

/** Forgets one of the player's designs, by its number: not while boxes of it stand. Says why not, or nothing once it is forgotten. */
export function forgetDesign(y: Yard, id: number): string | null {
  const k = y.designs.findIndex((d) => d.id === id);
  if (k < 0) return "There is no such design";
  const standing = boxesOf(y, id);
  if (standing > 0)
    return standing === 1
      ? "One Modular Machine uses this design. Remove it or change its design first"
      : `${standing} Modular Machines use this design. Remove them or change their designs first`;
  y.designs.splice(k, 1);
  // Its measure on its way goes with it, as a yard read back has none for a design it does not keep (`landingRead`).
  const home = y.home ?? y;
  home.landing = home.landing.filter((l) => l.design !== id);
  return null;
}

/** What a design's pieces cost, every one at its price: what a box of it costs, and gives back taken away (`boxes.ts`). */
export const designPrice = (d: Design): number => piecesPrice(d);

/** A design's draw in power, and what it takes in and gives out a minute, as a screen says them. */
export function designReading(d: Design): {
  readonly draw: number;
  readonly ins: readonly { readonly item: Item; readonly a: number }[];
  readonly outs: readonly { readonly item: Item; readonly a: number }[];
  /** Where it runs unevenly (`Measured.cut`), by how many an hour each thing out was rounded down: "rounded down by 12 an hour". */
  readonly cut: readonly { readonly item: Item; readonly a: number }[];
} {
  const each = (c: Counts, per: number) =>
    ALL_ITEMS.flatMap((item) => ((c[item] ?? 0) > 0 ? [{ item, a: (c[item] ?? 0) / per }] : []));
  const minutes = d.made.span / 600;
  return {
    draw: d.made.draw / POWER,
    ins: each(d.made.ins, minutes),
    outs: each(d.made.outs, minutes),
    cut: d.made.cut ? each(d.made.cut, 1) : [],
  };
}

// ---------- kept ----------

/** Each design as kept, made once: a design is never changed in place. */
const KEPT = new WeakMap<Design, Record<string, unknown>>();

/** A design as a yard keeps it: its pieces packed as a blueprint's are (`prints.ts`), their shares beside them, its edges, and what it measured. */
export function keptDesign(d: Design): Record<string, unknown> {
  const known = KEPT.get(d);
  if (known) return known;

  const kept = {
    id: d.id,
    w: d.w,
    h: d.h,
    ...packedLayout(d.pieces),
    edges: d.edges.map((e) => [e.x, e.y, e.dir, e.feeds ? 1 : 0]),
    ...keptMeasured(d.made),
  };
  KEPT.set(d, kept);
  return kept;
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, least: number, most: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= least && v <= most;
/** The most a design measures of a thing, and its draw in thousandths. */
const COUNT_MOST = 1e9;

/** The layout alone crosses the wire from the workshop. No measurements or inventory. */
export function packedLayout(pieces: readonly Piece[]) {
  const shares = pieces.flatMap((p, k) => (p.shares === undefined ? [] : [[k, p.shares]]));
  return {
    pieces: toBase64(packPrint(packPieces(pieces), false, clocksOf(pieces))),
    ...(shares.length > 0 ? { shares } : {}),
  };
}

export function readLayout(v: Record<string, unknown>, w: number, h: number): Piece[] | null {
  const print = typeof v.pieces === "string" ? unpackPrint(fromBase64(v.pieces)) : null;
  if (!print || print.length === 0) return null;
  const shares = new Map<number, number>();
  for (const s of Array.isArray(v.shares) ? v.shares : [])
    if (Array.isArray(s) && whole(s[0], 0, print.length - 1) && whole(s[1], 0, 0xffffffff)) shares.set(s[0], s[1]);
  const pieces: Piece[] = [];
  for (const [k, p] of print.entries()) {
    const { kind } = p;
    if (!isKind(kind) || FIXED[kind] === 1 || !isDir(p.dir) || p.x >= w || p.y >= h) return null;
    const { recipe, tint, grade, clock } = p;
    const ways = unpackWays(p.ways);
    const kept = { recipe, open: p.open ? undefined : false, tint, ...ways, grade, clock, shares: shares.get(k) };
    pieces.push({ kind, x: p.x, y: p.y, dir: p.dir, span: p.span, ...keptOf(kept, kind) });
  }
  return pieces;
}

/** A kept design read back, as it was measured; null for one that is not a design. */
export function designRead(v: unknown): Design | null {
  if (!isRec(v) || !whole(v.id, 1, 1e9) || !whole(v.w, 1, 255) || !whole(v.h, 1, 255)) return null;
  const { id, w, h } = v;
  const pieces = readLayout(v, w, h);
  if (!pieces) return null;
  const edges: Edge[] = [];
  for (const e of Array.isArray(v.edges) ? v.edges : []) {
    if (!Array.isArray(e) || !whole(e[0], -1, w) || !whole(e[1], -1, h) || !isDir(e[2])) return null;
    edges.push({ x: e[0], y: e[1], dir: e[2], feeds: e[3] === 1 });
  }
  // Kept under another stamp, it keeps what it measured then until Leaf has measured it again (`toMeasure`).
  return { id, w, h, pieces, edges, made: measuredRead(v) ?? UNMEASURED() };
}

/** A kept player's designs read back, in their order, each once; and the count of them ever made, never below the highest number of one. */
export function designsRead(v: unknown, made: unknown): { designs: Design[]; designsMade: number } {
  const designs: Design[] = [];
  for (const kept of Array.isArray(v) ? v.slice(0, DESIGNS_MOST) : []) {
    const d = designRead(kept);
    if (d && !designs.some((o) => o.id === d.id)) designs.push(d);
  }
  const most = Math.max(0, ...designs.map((d) => d.id));
  return { designs, designsMade: whole(made, 0, 1e9) ? Math.max(made, most) : most };
}

// ---------- in blueprints ----------

/** Each design's mark, made once: a design is never changed in place. */
const MARKS = new WeakMap<Design, number>();

/**
 * A design's mark: 32 bits of its pieces and where lines cross it, the same whoever keeps it and whatever its
 * number, which tells a design a blueprint's box does from another of the same number (`printPieces`).
 */
export function designMark(d: Design): number {
  const known = MARKS.get(d);
  if (known !== undefined) return known;
  let h = 0x811c9dc5;
  const mix = (v: number): void => {
    h = Math.imul(h ^ (v & 0xffff), 0x01000193);
    h = Math.imul(h ^ (v >>> 16), 0x01000193);
  };
  for (const v of packPieces(d.pieces)) mix(v);
  for (const p of d.pieces) for (const v of [p.clock?.n ?? 0, p.clock?.d ?? 0, p.shares ?? 0]) mix(v);
  for (const e of d.edges) for (const v of [e.x + 1, e.y + 1, e.dir, e.feeds ? 1 : 0]) mix(v);
  const mark = h >>> 0;
  MARKS.set(d, mark);
  return mark;
}

/** The boxes among some pieces, as a blueprint keeps them: each by its tile, with its design's number and mark; none where none is of a design the player keeps. */
export function printedBoxes(y: Yard, pieces: readonly Piece[]): PrintBox[] | undefined {
  const designs = (y.home ?? y).designs;
  const boxes = pieces.flatMap((p): PrintBox[] => {
    const d = p.kind === BOX ? designs.find((o) => o.id === p.design) : undefined;
    return d ? [{ x: p.x, y: p.y, design: d.id, mark: designMark(d) }] : [];
  });
  return boxes.length > 0 ? boxes : undefined;
}

/**
 * A blueprint's pieces as its player sets them down: each box doing the design of theirs its mark names,
 * of its number first where they keep more than one alike. Says why not where they keep no such design,
 * by its number.
 */
export function printPieces(y: Yard, print: Print): Piece[] | string {
  const designs = (y.home ?? y).designs;
  const pieces = piecesOf(print.pieces, print.clocks);
  for (const [k, p] of pieces.entries()) {
    if (p.kind !== BOX) continue;
    const b = print.boxes?.find((o) => o.x === p.x && o.y === p.y);
    const marked = b ? designs.filter((d) => designMark(d) === b.mark) : [];
    const d = marked.find((o) => o.id === b?.design) ?? marked[0];
    if (!d) return `A Modular Machine uses a design you no longer have${b ? ` (design ${b.design})` : ""}`;
    pieces[k] = { ...p, design: d.id };
  }
  return pieces;
}
