/**
 * The Study. Off (`Holders.goods` 0, as every Study is till its owner presses its card's switch: nothing a member built
 * changes till they ask, 13-12), it is as it always was: takes folios in from any side, holds up to 20 of each kind, and
 * works on one folio at a time that the research first in the line still wants (100 half-ticks at its grade's pace),
 * then gives it toward the research. Its work belongs to the research first in the line: when another comes first,
 * every Study's work is dropped (`studies`). On ("Takes goods"), it takes in any good worth something too
 * (`RESEARCH_WORTH`: what an order pays for one; a load at what it holds), holding room for goods by its grade, and puts
 * all it holds toward the research at once, each thing at its worth, with no work to do (13-12, the lead: research paid
 * by what a yard makes, not by waiting). Research is known once given its ask (`ASK`: what its folios come to).
 */
import { whole } from "@sequoia-leaf/core";

import type { KeptPiece } from "../cells.ts";
import { STUDY_HOLDS, TICKS } from "../content/machines.ts";
import type { Goal, Item } from "../tables.ts";
import type { Counts, Holders, Wire, Yard } from "../yard.ts";
import { keep, stockOnto, workOnto } from "./holder.ts";
import { kind, type Words } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { everySide } from "./line.ts";
import { as, holding, list, NO_POWER, rateOf, slow } from "./say.ts";

/** The work in studying one folio, in half-ticks. */
const WORK = TICKS.study * 2;

/** How many of each kind of goods a Study that takes goods holds, by its grade. Folios, 20 at any grade. */
export const studyHolds = (grade: number): number => STUDY_HOLDS * Math.max(1, grade);

/** Whether a Study's switch is on: it takes any goods, at once. */
const takesGoods = (k: Kit, y: Yard, i: number): boolean => y.holders.goods[k.holderOf(y, i)] === 1;
/** Whether a Study takes a thing in: a folio always; any other good worth something while its switch is on. */
const takes = (k: Kit, y: Yard, i: number, n: number): boolean =>
  k.isFolio(n) || ((k.RESEARCH_WORTH[n] ?? 0) > 0 && takesGoods(k, y, i));
/** How many of a thing a Study holds at most: a folio's 20, or its grade's room for goods; none of what it does not take. */
const holdsMost = (k: Kit, y: Yard, i: number, n: number): number =>
  !takes(k, y, i, n) ? 0 : k.isFolio(n) ? STUDY_HOLDS : studyHolds(y.grade[i] ?? 1);

/** Worth in tenths (`RESEARCH_WORTH`), as a page says it: whole, thousands set apart. */
const worthWords = (tenths: number): string => whole(Math.floor(tenths / 10));

/** The first folio a Study holds that a piece of research still wants, or `NONE`. */
function wanted(k: Kit, y: Yard, g: Goal, h: Holders, r: number): number {
  const want = k.GOALS[g]?.want;
  const got = y.got[g];
  if (!want || !got) return k.NONE;
  for (let f = 0; f < k.FOLIOS.length; f++) {
    const n = k.FOLIOS[f] ?? k.NONE;
    if ((h.stock[r * k.ITEM_COUNT + n] ?? 0) > 0 && (want[n] ?? 0) > (got[n] ?? 0)) return n;
  }
  return k.NONE;
}

/** Off: it studies a folio the research first in the line still wants, and when it is done the folio goes toward the research. Says whether it had one to study. */
function studyFolio(k: Kit, y: Yard, i: number, r: number, speed: number, wire: Wire, g: Goal): boolean {
  const h = y.holders;
  if (h.making[r] === k.NONE) {
    if (h.idle[r] === 1) return false;
    const found = wanted(k, y, g, h, r);
    if (found === k.NONE) {
      h.idle[r] = 1;
      return false;
    }
    h.making[r] = found;
  }
  h.work[r] = (h.work[r] ?? 0) + speed;
  if ((h.work[r] ?? 0) < WORK) return true;
  h.work[r] = (h.work[r] ?? 0) - WORK;
  const n = h.making[r] ?? k.NONE;
  h.making[r] = k.NONE;
  if (k.giveGoal(y, g, n, 1) > 0) {
    k.take(h, r, n);
    k.roomBeside(y, i, wire.waiting);
  }
  return true;
}

/** On: it puts everything it holds toward the research first in the line at once, at its worth, as much as that still asks. Says whether it gave any. */
function giveAll(k: Kit, y: Yard, i: number, r: number, wire: Wire, g: Goal): boolean {
  const h = y.holders;
  if ((h.count[r] ?? 0) === 0) return false;
  let gave = false;
  for (let j = 0; j < k.ALL_ITEMS.length; j++) {
    const n = k.ALL_ITEMS[j] ?? k.NONE;
    const held = k.held(h, r, n);
    if (held <= 0 || (k.RESEARCH_WORTH[n] ?? 0) <= 0) continue;
    const took = k.giveResearch(y, g, n, held);
    if (took > 0) {
      k.take(h, r, n, took);
      gave = true;
    }
    // Known now: what is left waits for the next.
    if (y.line[0] !== g) break;
  }
  if (gave) k.roomBeside(y, i, wire.waiting);
  return gave;
}

function work(k: Kit, y: Yard, i: number, r: number, speed: number, wire: Wire): boolean {
  const g = y.line[0];
  if (g === undefined) return false;
  return y.holders.goods[r] === 1 ? giveAll(k, y, i, r, wire, g) : studyFolio(k, y, i, r, speed, wire, g);
}

/** The folios the research first in the line still wants. */
const still = (k: Kit, y: Yard, g: Goal): Item[] =>
  k.FOLIOS.filter((n) => (k.GOALS[g]?.want[n] ?? 0) > (y.got[g]?.[n] ?? 0));

function condition(k: Kit, y: Yard, i: number, lit: boolean): number {
  if (!lit) return as("unpowered", true);
  const g = y.line[0];
  if (g === undefined) return as("idle");
  if (takesGoods(k, y, i)) return as("working");
  const r = k.holderOf(y, i);
  for (const n of k.FOLIOS)
    if ((k.GOALS[g]?.want[n] ?? 0) > (y.got[g]?.[n] ?? 0) && k.held(y.holders, r, n) > 0) return as("working");
  return as("waiting");
}

function words(k: Kit, y: Yard, i: number, state: string): Words {
  if (state === "unpowered") return { line: NO_POWER };
  const g = y.line[0];
  const r = k.holderOf(y, i);
  const holds = (y.holders.count[r] ?? 0) > 0 ? `Holds ${holding(k, y, r)}. ` : "";
  if (g === undefined) return { line: `${holds}Nothing is being studied.` };
  const name = k.GOALS[g]?.title ?? "";
  if (takesGoods(k, y, i)) {
    const [given, ask] = [worthWords(k.givenWorth(y.got[g])), worthWords(k.ASK[g] ?? 0)];
    return { line: `${holds}Takes any goods toward ${name}, each at its worth: ${given} of ${ask} given.` };
  }
  if (state === "working") return { line: `Studying ${name}${slow(k, y)}.` };
  const missing = still(k, y, g);
  return { line: `${holds}Waiting for ${list(k, missing)} for ${name}.`, missing };
}

/** What it needs a minute, off: the folios the research first in line still wants, in the shares it wants them. On, nothing in particular. */
function flow(k: Kit, y: Yard, i: number, _made: Counts, needed: Counts): void {
  const g = y.line[0];
  if (g === undefined || !k.GOALS[g] || takesGoods(k, y, i)) return;
  let left = 0;
  for (let f = 0; f < k.FOLIOS.length; f++) left += wantsMore(k, y, g, k.FOLIOS[f] ?? k.NONE);
  if (left <= 0) return;
  const studies = rateOf(k, y, i, null).effective;
  for (let f = 0; f < k.FOLIOS.length; f++) {
    const n = k.FOLIOS[f] ?? k.NONE;
    const more = wantsMore(k, y, g, n);
    if (more > 0) needed[n] = (needed[n] ?? 0) + (studies * more) / left;
  }
}

/** How many more of a folio a piece of research wants than it has been given. */
const wantsMore = (k: Kit, y: Yard, g: Goal, n: number): number =>
  Math.max(0, (k.GOALS[g]?.want[n] ?? 0) - (y.got[g]?.[n] ?? 0));

/** Its switch: on, it takes any goods at once; off, folios alone at its pace, what goods it holds staying till turned on again. */
function goods(k: Kit, y: Yard, i: number, on: boolean): void {
  const r = k.holderOf(y, i);
  if (r < 0) return;
  y.holders.goods[r] = on ? 1 : 0;
  y.holders.making[r] = k.NONE;
  y.holders.work[r] = 0;
  y.holders.idle[r] = 0;
}

/** A kept Study: its switch, what it holds, and off, its work on a folio it holds that `studied`, the research first in line, wants. */
function onto(k: Kit, y: Yard, i: number, r: number, o: KeptPiece, studied: Goal | undefined): void {
  y.holders.goods[r] = o.goods === true ? 1 : 0;
  stockOnto(k, y, i, r, o, 1e6);
  if (o.goods === true) return;
  // Goods it took while its switch was on and held when it was turned off stay its own: read back, not let go.
  for (const [n, kept] of o.held ?? []) {
    if (!k.isItem(n) || k.isFolio(n) || (k.RESEARCH_WORTH[n] ?? 0) <= 0) continue;
    const c = k.whole(kept, 1e6) ?? 0;
    for (let m = Math.min(c, studyHolds(y.grade[i] ?? 1)) - k.held(y.holders, r, n); m > 0; m--) k.put(y.holders, r, n);
  }
  const m = o.making;
  const wants = m !== undefined && studied !== undefined && k.isFolio(m) && (k.GOALS[studied]?.want[m] ?? 0) > 0;
  const making = wants && m !== undefined && k.held(y.holders, r, m) > 0 ? m : k.NONE;
  if (making !== k.NONE) y.holders.making[r] = making;
  if (studied !== undefined) workOnto(k, y, r, o, making === k.NONE ? k.PACE_MOST : WORK);
}

export const study = kind({
  name: "study",
  info: {
    name: "Study",
    cost: 200,
    draw: 6,
    gives: 0,
    what: "Takes in folios from any side, and puts 1 every 5 seconds towards the research being studied. Holds up to 20 of each kind. With Takes goods on, it takes any goods too, and puts them toward the research at once, each at its worth.",
  },
  graded: true,
  holds: true,
  studies: true,
  work: WORK,
  does: ["Studies", "folios"],
  rules: {
    sides: everySide,
    wants: takes,
    room: (k, y, i, n) => k.held(y.holders, k.holderOf(y, i), n) < holdsMost(k, y, i, n),
    give: keep,
    work,
    condition,
    words,
    flow,
    most: holdsMost,
    set: { goods },
    onto,
  },
});
