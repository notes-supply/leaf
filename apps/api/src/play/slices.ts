/**
 * Which of the slices asked for runs next, in the play service's one budget of slices. Players'
 * slices go round: each state with one asked for gets one in its turn, in the order they were
 * asked for, so a state far behind cannot keep another's command waiting for all of its catching
 * up; one state's jobs ask one slice at a time, in the order they came. Leaf's own tends wait their
 * turn: the one that came first runs after every `tendWaits` of the players', and whenever no
 * player's is asked for. And which catch-up a free catch-up worker takes next (`nextCatchup`).
 */

/**
 * How many slices for players' jobs (a yard somebody has open, or a visitor waits on) a waiting
 * tend lets go first; the next is its own: Leaf's own tending takes one slice in eight while a
 * player waits on one. The catch-up workers take theirs otherwise (`nextCatchup`).
 */
export const TEND_WAITS = 7;

/** A slice asked for, as the budget weighs it: Leaf's own tend's, or a player's, and when its job came. */
export interface Asked {
  readonly tend: boolean;
  readonly seq: number;
}

/** The slice to run next (its place among those asked for), and how many players' slices a waiting tend has let go since. */
export interface Turn {
  readonly index: number;
  readonly waited: number;
}

/**
 * The next turn, from the slices asked for, in the order they were asked for, and how many players'
 * slices a waiting tend has let go (`waited`); null when none is asked for.
 */
export function nextSlice(asks: readonly Asked[], waited: number, tendWaits: number): Turn | null {
  let player = -1;
  let tend = -1;
  for (const [index, ask] of asks.entries()) {
    if (!ask.tend) {
      if (player < 0) player = index;
    } else if (tend < 0 || ask.seq < (asks[tend]?.seq ?? Infinity)) tend = index;
  }
  if (player < 0 && tend < 0) return null;
  const toTend = tend >= 0 && (player < 0 || waited >= tendWaits);
  return { index: toTend ? tend : player, waited: !toTend && tend >= 0 ? waited + 1 : 0 };
}

/**
 * A catch-up on a worker as its turns weigh it (`nextCatchup`): whether somebody waits on it (a page
 * asking for the state, or a command behind it in its line), whether it has had a slice, the work it
 * has still to do as its slices so far went (milliseconds), and when its job came.
 */
export interface Weighed {
  readonly waiting: boolean;
  readonly begun: boolean;
  readonly left: number;
  readonly seq: number;
}

/** Waited on and not begun, waited on and begun, or Leaf's own sweep. */
const rankOf = (w: Weighed): number => (!w.waiting ? 2 : w.begun ? 1 : 0);

/**
 * Whether catch-up `a` takes a free worker before `b`: those somebody waits on first, each one's
 * first slice in the order they came (which measures it), then theirs with the least work left
 * first; Leaf's own sweep of the others only after all of them, in the order they came, so that the
 * one begun goes on to its end before the next.
 */
export function goesBefore(a: Weighed, b: Weighed): boolean {
  const [ra, rb] = [rankOf(a), rankOf(b)];
  if (ra !== rb) return ra < rb;
  if (ra === 1 && a.left !== b.left) return a.left < b.left;
  return a.seq < b.seq;
}

/** Which of the catch-ups waiting for a worker takes it next (`goesBefore`): its place, or null for none. */
export function nextCatchup(asks: readonly Weighed[]): number | null {
  let next: number | null = null;
  for (const [index, ask] of asks.entries()) {
    const best = next === null ? undefined : asks[next];
    if (best === undefined || goesBefore(ask, best)) next = index;
  }
  return next;
}
