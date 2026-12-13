/**
 * How a piece stands, as its card says it: steady. The rules say how a piece stands tick by tick
 * (`status`), and a fast machine short of a part is waiting, full and at work by turns within a
 * second: a card that said each as it came changed its words, its buttons and its size with the
 * ticks. So a card's status is held: another shows only once the piece has stood so for a moment, and
 * the one shown stays until the piece has not stood so for a moment.
 *
 * Each way the piece has stood has a share of its last second or so: each tick the yard has run since
 * the last look every share keeps `KEEPS` of itself, and the way it stands now takes the rest. The
 * card says one way, and changes to another only when that one's share leads by `LEADS`; trouble
 * counts `TROUBLE` more, so it is said sooner and let go later. So a piece that turns to stand
 * another way shows it after about a second (trouble, a little under; leaving trouble, a second and a
 * half); one that stands two ways by turns, faster than that, shows the way it stands most, the same
 * whenever its card is opened; and a short wait between batches never shows. What is shown of a way
 * the piece does not stand just now is what the rules last said of it; of the way it stands now, what
 * they say now, so a number in a sentence is never old.
 *
 * A piece is taken as it is found the first time it is looked at, and again when what stands in the
 * yard has changed (a recipe told, a machine emptied): what a player mended is not held against it.
 * Only pieces looked at are kept (the card that is up, one pointed at), each by its own tile, of one
 * yard: another yard's begin again, but Leaf's read of the same yard afresh keeps them (`keepSteady`).
 */
import type { Status, Yard } from "@sequoia-leaf/factory";

/** What each way's share keeps of itself a tick; the lead another way's share needs to be shown; and what trouble counts for besides its share. */
const KEEPS = 11 / 12;
const LEADS = 0.25;
const TROUBLE = 0.2;
/** Ticks counted at most between two looks: past them the piece stands as it is found, near enough. */
const LONG = 120;
/** A share below this is of a way the piece no longer stands: forgotten. */
const GONE = 0.01;
/** Pieces kept at most: those not looked at longest are let go past it. */
const KEPT = 16;

/** One way a piece has stood: its share of the piece's last ticks, and what the rules last said of it. */
interface Way {
  share: number;
  said: Status;
}

/** A piece looked at: the ways it has stood by `wayOf`, the one shown, and the tick it was last looked at. */
interface Piece {
  readonly ways: Map<string, Way>;
  shown: string;
  tick: number;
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
  const had = held.pieces.get(i);
  if (!had || y.tick < had.tick) {
    held.pieces.set(i, { ways: new Map([[key, { share: 1, said: now }]]), shown: key, tick: y.tick });
    if (held.pieces.size > KEPT) forget();
    return now;
  }
  const p = had;
  const here = p.ways.get(key) ?? { share: 0, said: now };
  here.said = now;
  p.ways.set(key, here);
  const keeps = KEEPS ** Math.min(y.tick - p.tick, LONG);
  p.tick = y.tick;
  for (const [k, w] of p.ways) {
    w.share = w.share * keeps + (k === key ? 1 - keeps : 0);
    if (w.share < GONE && k !== key && k !== p.shown) p.ways.delete(k);
  }
  // The way shown stays, unless another leads it: the one that leads it most.
  let lead = weight(p.ways.get(p.shown)) + LEADS;
  for (const [k, w] of p.ways)
    if (weight(w) >= lead) {
      p.shown = k;
      lead = weight(w);
    }
  return p.shown === key ? now : (p.ways.get(p.shown)?.said ?? now);
}

/** What a way counts for against another: its share, and for trouble `TROUBLE` more. */
const weight = (w: Way | undefined): number => (w ? w.share + (w.said.trouble ? TROUBLE : 0) : 0);

/** Lets go of the piece not looked at longest. */
function forget(): void {
  let [oldest, tick] = [-1, Infinity];
  for (const [i, p] of held.pieces)
    if (p.tick < tick) {
      oldest = i;
      tick = p.tick;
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
