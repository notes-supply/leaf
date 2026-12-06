/**
 * A neighbour as a stand-in Leaf keeps their yard, for the tests of walking into it
 * (`stills/watched.ts`): their whole state with the real rules, the owner's commands done as the play
 * service does them (`FACTORY`), each batch at the next revision, their state as Leaf keeps it at each
 * revision, and their still as Leaf gives it: the state as last kept, with its revision.
 */
import {
  addOutpost,
  clockOf,
  decode,
  encode,
  FACTORY as WORKS,
  type Land,
  stepTo,
  stillAt,
  type Yard,
} from "@sequoia-leaf/factory";
import { sitedLand } from "@sequoia-leaf/factory/review/sited.ts";
import { type Stage, staged } from "@sequoia-leaf/factory/test/yards.ts";

import { ctx } from "./fake-leaf.ts";

/** The outpost a neighbour may have, by its site. */
export const OUTPOST = 53_001;

/** The land records a state names (an outpost's), by id; the guild's land needs none. */
export const landsOf = (y: Yard): Map<string, Land> =>
  new Map(y.outposts.flatMap((o) => (o.land.id === undefined ? [] : [[o.land.id, o.land] as const])));

/** A state read back as Leaf's page reads it. */
export function readBack(state: string, lands: Map<string, Land>): Yard {
  const yard = decode(state, lands);
  if (!yard) throw new Error("the state does not read back");
  return yard;
}

/** A batch Leaf tells of the owner's yard: its revision, each command as done, and Leaf's answer after them. */
export interface Batch {
  readonly rev: number;
  readonly did: unknown[];
  readonly after: unknown;
}

/**
 * The owner's whole state as a stand-in Leaf keeps it, from `ctx()`'s moment, at revision 1 (`stage`:
 * how far its yard has come; `outpost`: with an outpost; `rich`: with Coins for anything). `batch` does the owner's commands `ms` on as
 * the play service does, at the next revision, and gives the batch as the watch tells it; `untold` does
 * one Leaf tells no page of (as a fix by hand), at the next revision too; `still` is their still as Leaf
 * gives it now; `kept` their state as Leaf kept it at each revision.
 */
export function aNeighbour(o: { readonly outpost?: boolean; readonly stage?: Stage; readonly rich?: boolean } = {}) {
  const leaf = staged(o.stage ?? "mid");
  leaf.seen = { ...leaf.seen, tick: leaf.tick };
  // Coins enough for anything its owner builds, however long they go on.
  if (o.rich) leaf.till = 1e10;
  leaf.at = ctx().now;
  if (o.outpost) addOutpost(leaf, sitedLand({ w: 64, h: 48, ring: 1, at: [20, 20], seed: 9 }).land, OUTPOST);
  const lands = landsOf(leaf);
  const rev = { now: 1 };
  const kept = new Map<number, string>([[1, encode(leaf)]]);
  const still = (): { yard: Yard; rev: number } => ({ yard: readBack(encode(leaf), lands), rev: rev.now });
  /** The owner's commands done `ms` on, as the play service does: what each did, as told. */
  const done = (ms: number, commands: readonly Record<string, unknown>[]): unknown[] => {
    const at = { ...ctx(), now: ctx().now + ms };
    WORKS.tend?.(leaf, at, () => true);
    WORKS.advance(leaf, at);
    const did: unknown[] = [];
    for (const raw of commands) {
      const c = WORKS.command({ ...raw, tick: clockOf(leaf, at.now) });
      if (!c) throw new Error(`${JSON.stringify(raw)} does not read`);
      WORKS.tend?.(leaf, at, () => true, c);
      const result = WORKS.apply(leaf, c, at);
      if ("refused" in result) throw new Error(`${JSON.stringify(raw)} refused: ${JSON.stringify(result)}`);
      did.push(WORKS.echo?.(leaf, c));
    }
    rev.now++;
    kept.set(rev.now, encode(leaf));
    return did;
  };
  const batch = (ms: number, commands: readonly Record<string, unknown>[]): Batch => {
    const did = done(ms, commands);
    return { rev: rev.now, did, after: WORKS.answer?.(leaf, { ...ctx(), now: ctx().now + ms }) };
  };
  const untold = (ms: number, command: Record<string, unknown>): number => {
    done(ms, [command]);
    return rev.now;
  };
  return { leaf, lands, rev, kept, still, batch, untold };
}

/**
 * Free tiles of a yard's (`site`: an outpost's) own plots near its depot, where a crate may stand, as
 * many as `most`: tried on one copy, on which each is built, so that none is another's.
 */
export function freeTiles(state: Yard, most = 1, site: number | null = null): { x: number; y: number }[] {
  const probe = readBack(encode(state), landsOf(state));
  const yard = site === null ? probe : (probe.outposts.find((o) => o.site === site) ?? null);
  if (!yard) throw new Error("no such outpost");
  const [dx, dy] = yard.land.depot;
  const found: { x: number; y: number }[] = [];
  for (let r = 2; r < 30 && found.length < most; r++)
    for (let k = -r; k <= r && found.length < most; k++)
      for (const p of [
        { x: dx + k, y: dy + r },
        { x: dx + r, y: dy + k },
      ]) {
        const c = WORKS.command({
          do: "build",
          kind: "crate",
          dir: 0,
          ...p,
          tick: probe.tick,
          ...(site === null ? {} : { site }),
        });
        const had = found.some((q) => q.x === p.x && q.y === p.y);
        if (!had && found.length < most && c && !("refused" in WORKS.apply(probe, c, ctx()))) found.push(p);
      }
  if (found.length < most) throw new Error("no free tile");
  return found;
}

/** A free tile of a yard's own plots near its depot where a crate may stand. */
export const freeTile = (state: Yard, site: number | null = null): { x: number; y: number } =>
  freeTiles(state, 1, site)[0] ?? { x: 0, y: 0 };

/** A yard run on by the rules to `tick`, as far as it runs (`stillAt`). */
export function runTo(y: Yard, tick: number): Yard {
  while (y.tick < Math.min(tick, stillAt(y))) stepTo(y, y.tick + 1);
  return y;
}

/** Leaf's state at a revision (`kept`) run on by the rules to `tick`. */
export const keptAt = (kept: string, lands: Map<string, Land>, tick: number): Yard =>
  runTo(readBack(kept, lands), tick);
