export const TEND_WAITS = 7;

export interface Asked {
  readonly tend: boolean;
  readonly seq: number;
}

export interface Turn {
  readonly index: number;
  readonly waited: number;
}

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

export interface Weighed {
  readonly waiting: boolean;
  readonly begun: boolean;
  readonly left: number;
  readonly seq: number;
}

const rankOf = (w: Weighed): number => (!w.waiting ? 2 : w.begun ? 1 : 0);

export function goesBefore(a: Weighed, b: Weighed): boolean {
  const [ra, rb] = [rankOf(a), rankOf(b)];
  if (ra !== rb) return ra < rb;
  if (ra === 1 && a.left !== b.left) return a.left < b.left;
  return a.seq < b.seq;
}

export function nextCatchup(asks: readonly Weighed[]): number | null {
  let next: number | null = null;
  for (const [index, ask] of asks.entries()) {
    const best = next === null ? undefined : asks[next];
    if (best === undefined || goesBefore(ask, best)) next = index;
  }
  return next;
}
