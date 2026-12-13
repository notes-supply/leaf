/**
 * How a piece stands, as its card says it: steady. The rules say how a piece stands tick by tick
 * (`status`), and a fast machine short of a part is waiting, full and at work by turns within a
 * second: a card that said each as it came changed its words, its buttons and its size with the
 * ticks. So a card's status is held, by two rules.
 *
 * A way the piece has stood for a moment, tick after tick, is how it stands: its card says so
 * (`HELD`, about a second; trouble a little sooner, and trouble is let go a little later). So a
 * machine that works for more than a second and waits for less says it is working, whenever its card
 * is opened, and a piece that turns to stand another way for good says so a second on.
 *
 * A piece that stands no way that long (an assembler at work, waiting and full within a second) says
 * the way it stands most: each way has its share of the piece's last three seconds or so (`KEEPS`),
 * and once three seconds are counted the card changes to another only when that one's share leads
 * the shown one's by `LEADS`; trouble counts `TROUBLE` more. No lead that size comes and goes within
 * a second, so the card does not turn back and forth.
 *
 * What is shown of a way the piece does not stand just now is what the rules last said of it; of the
 * way it stands now, what they say now, so a number in a sentence is never old.
 *
 * A piece is taken as it is found the first time it is looked at, and again when what stands in the
 * yard has changed (a recipe told, a machine emptied): what a player mended is not held against it.
 * Only pieces looked at are kept (the card that is up, one pointed at), each by its own tile, of one
 * yard: another yard's begin again, but Leaf's read of the same yard afresh keeps them (`keepSteady`).
 *
 * The ticks are counted as the yard runs them (`noteSteady`, with the page's other counts,
 * `counters.ts`), not as a card is drawn: a screen that draws a few frames a second, or a tab coming
 * back, looks at a piece once in many ticks, and what it happens to find then is not what the piece
 * did meanwhile. Ticks no count saw (a card opened again after a while) go to how the piece stands at
 * the look.
 */
import { type Status, status, type Yard } from "@sequoia-leaf/factory";

/** Ticks a piece stands another way, one after another, before its card says so; into trouble, and out of it. */
const HELD = 10;
const INTO_TROUBLE = 9;
const OUT_OF_TROUBLE = 15;
/** What each way's count keeps of itself a tick; the lead another way's share needs to be shown; and what trouble counts for besides its share. */
const KEEPS = 29 / 30;
const LEADS = 0.2;
const TROUBLE = 0.2;
/** What the counts come to before a share says anything, about three seconds' ticks: fewer are too few to call a way the most. */
const COUNTED = 19;
/** Ticks counted at most between two looks: past them the piece stands as it is found, near enough. */
const LONG = 120;
/** A count below this is of a way the piece no longer stands: forgotten. */
const GONE = 0.05;
/** Ticks a piece is counted on after it was last looked at: its card put away, the yard runs on as it always has. */
const LOOKED = 50;
/** Pieces kept at most: those not looked at longest are let go past it. */
const KEPT = 16;

/** One way a piece has stood: its count of the piece's last ticks (older ticks count less), and what the rules last said of it. */
interface Way {
  count: number;
  said: Status;
}

/**
 * A piece looked at: the ways it has stood by `wayOf`, the one shown, the one it stands now and for
 * how many ticks running, the tick counted to, and the tick it was last looked at.
 */
interface Piece {
  readonly ways: Map<string, Way>;
  shown: string;
  now: string;
  run: number;
  tick: number;
  looked: number;
}

const held: { yard: Yard | null; rev: number; readonly pieces: Map<number, Piece> } = {
  yard: null,
  rev: -1,
  pieces: new Map(),
};

/** A way of standing: the rules' state, and whether it is trouble. What its sentence names (which part, how many) is not another way. */
const wayOf = (st: Status): string => `${st.state}${st.trouble ? "!" : ""}`;

/**
 * How the piece on its own tile `i` stands, as its card says it: `now` (the rules' `status` this
 * tick), or the way it stood that is still shown.
 */
export function steady(y: Yard, i: number, now: Status): Status {
  // Another yard, or what stands in this one has changed: each piece is taken as it is found.
  if (held.yard !== y || held.rev !== y.rev) held.pieces.clear();
  Object.assign(held, { yard: y, rev: y.rev });
  const key = wayOf(now);
  const p = held.pieces.get(i);
  if (!p || y.tick < p.tick) {
    const ways = new Map([[key, { count: 1, said: now }]]);
    held.pieces.set(i, { ways, shown: key, now: key, run: 1, tick: y.tick, looked: y.tick });
    if (held.pieces.size > KEPT) forget();
    return now;
  }
  p.looked = y.tick;
  tally(p, key, now, y.tick);
  return p.shown === key ? now : (p.ways.get(p.shown)?.said ?? now);
}

/** Counts the ticks up to `tick` that a piece has not been counted for as stood the way `key` (`said`, the rules' words for it now), and shows what they make of it. */
function tally(p: Piece, key: string, said: Status, tick: number): void {
  const here = p.ways.get(key) ?? { count: 0, said };
  here.said = said;
  p.ways.set(key, here);
  const ticks = Math.min(tick - p.tick, LONG);
  if (ticks <= 0) return;
  p.tick = tick;
  p.run = key === p.now ? p.run + ticks : ticks;
  p.now = key;
  const keeps = KEEPS ** ticks;
  for (const [k, w] of p.ways) {
    w.count = w.count * keeps + (k === key ? (1 - keeps) / (1 - KEEPS) : 0);
    if (w.count < GONE && k !== key && k !== p.shown) p.ways.delete(k);
  }
  show(p);
}

/** The way shown, after a tick counted: the one the piece has stood for a moment, or with none, the one it stands most. */
function show(p: Piece): void {
  if (p.now === p.shown) return;
  const was = p.ways.get(p.shown);
  const moment = p.ways.get(p.now)?.said.trouble ? INTO_TROUBLE : was?.said.trouble ? OUT_OF_TROUBLE : HELD;
  if (p.run >= moment) {
    // That is how it stands, and what it did before is over.
    p.shown = p.now;
    for (const k of p.ways.keys()) if (k !== p.now) p.ways.delete(k);
    return;
  }
  let all = 0;
  for (const w of p.ways.values()) all += w.count;
  if (all < COUNTED) return;
  // The way shown stays, unless another leads it: the one that leads it most.
  let lead = weight(was, all) + LEADS;
  for (const [k, w] of p.ways)
    if (weight(w, all) >= lead) {
      p.shown = k;
      lead = weight(w, all);
    }
}

/** What a way counts for against another: its share of `all` the ticks counted, and for trouble `TROUBLE` more. */
const weight = (w: Way | undefined, all: number): number => (w ? w.count / all + (w.said.trouble ? TROUBLE : 0) : 0);

/** Whether the page counts a tick at a time for a yard: while a piece of it has been looked at in the last few seconds. */
export function counting(y: Yard): boolean {
  if (held.yard !== y) return false;
  for (const p of held.pieces.values()) if (y.tick - p.looked <= LOOKED) return true;
  return false;
}

/** Notes how each piece looked at lately stands after the tick the yard has just run. */
export function noteSteady(y: Yard): void {
  if (held.yard !== y || held.rev !== y.rev) return;
  for (const [i, p] of held.pieces) {
    if (y.tick - p.looked > LOOKED || y.tick <= p.tick) continue;
    const said = status(y, i);
    if (said) tally(p, wayOf(said), said, y.tick);
  }
}

/** Lets go of the piece not looked at longest. */
function forget(): void {
  let [oldest, tick] = [-1, Infinity];
  for (const [i, p] of held.pieces)
    if (p.looked < tick) {
      oldest = i;
      tick = p.looked;
    }
  held.pieces.delete(oldest);
}

/** Leaf's yard read afresh (`into`) in place of the page's copy (`from`): its pieces' statuses stay as they are held. */
export function keepSteady(from: Yard, into: Yard): void {
  if (held.yard === from) Object.assign(held, { yard: into, rev: into.rev });
}

/** Forgets every piece (for tests). */
export function forgetSteady(): void {
  held.yard = null;
  held.pieces.clear();
}
