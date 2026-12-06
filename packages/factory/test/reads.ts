/**
 * The work a yard does, counted in numbers read out of its arrays rather than timed: a count is the
 * same on any machine, however busy, where a time is not.
 */
import type * as F from "../src/index.ts";

/** Whether a property is an array of numbers (or of anything: an index read is a read). */
const listed = (v: unknown): v is object => ArrayBuffer.isView(v) || Array.isArray(v);

/**
 * Counts every number read out of a yard's arrays from now on: its tile arrays, side tables,
 * plumbing, land, tallies, orders and routes, and each outpost's own (an outpost reads the player's fields
 * on its home, which are counted there). The arrays are set in place, each in a counting proxy of
 * itself, so a tick of the yard moves it as ever: for a yard a test made to count, and no other.
 * Gives the count so far.
 */
export function countReads(y: F.Yard): () => number {
  const count = { n: 0 };
  const handler: ProxyHandler<object> = {
    get(target, key) {
      const c = typeof key === "string" ? key.charCodeAt(0) : 0;
      if (c >= 48 && c <= 57) count.n++;
      const v: unknown = Reflect.get(target, key);
      return typeof v === "function" ? v.bind(target) : v;
    },
  };
  /** Each array an object holds as its own, set to a counting proxy of itself. */
  const counting = (o: object): void => {
    for (const key of Object.keys(o)) {
      const v: unknown = Reflect.get(o, key);
      if (listed(v)) Reflect.set(o, key, new Proxy(v, handler));
    }
  };
  // The routes are the player's, kept on the home: each one's rings, once.
  for (const r of y.routes) counting(r);
  const yards = [y, ...y.outposts];
  for (const one of yards) {
    counting(one);
    for (const part of [one.holders, one.tunnels, one.land, one.wire, one.seen, ...one.board]) if (part) counting(part);
  }
  return () => count.n;
}
