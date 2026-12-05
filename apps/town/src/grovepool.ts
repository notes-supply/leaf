/**
 * Which pool the Grove has on show through a visit, with no page in it. Until the player chooses one
 * themselves (a press on a choice, or a pull sent from the pool on show), it is the banner closing
 * soonest that Leaf's confirmed view and its people let the page show (`firstPool`), however late
 * those come: a view kept from before a banner opened, or a member's banner Leaf names after the
 * Grove was entered. Once they have chosen, their choice stays while it can still be shown, and a
 * banner that closes gives way to the always-open pool (`poolStill`).
 *
 * A pull goes only to the pool its button was drawn for, and only while that pool is still on show:
 * one drawn before the pool moved sends nothing.
 */
import { firstPool, GROVE, poolStill, type Showing } from "./pulls.ts";

export interface PoolOnShow {
  /** The pool on show. */
  now(): string;
  /** The Grove is entered: nothing chosen yet, and the banner closing soonest on show. */
  enter(shown: readonly Showing[]): void;
  /** The player chooses a pool. */
  choose(id: string): void;
  /** Leaf's view, or who a banner's people are, has changed: the pool on show follows, as above. */
  heard(shown: readonly Showing[]): void;
  /** Whether a pull drawn for `from` goes now: only while it is the pool on show, which it then chooses. */
  pull(from: string): boolean;
}

export function poolOnShow(): PoolOnShow {
  let pool = GROVE;
  let chosen = false;
  return {
    now: () => pool,
    enter(shown) {
      chosen = false;
      pool = firstPool(shown);
    },
    choose(id) {
      chosen = true;
      pool = id;
    },
    heard(shown) {
      pool = chosen ? poolStill(pool, shown) : firstPool(shown);
    },
    pull(from) {
      if (from !== pool) return false;
      chosen = true;
      return true;
    },
  };
}
