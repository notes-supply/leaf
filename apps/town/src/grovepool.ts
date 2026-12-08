import { firstPool, GROVE, poolStill, type Showing } from "./pulls.ts";

export interface PoolOnShow {
  now(): string;
  enter(shown: readonly Showing[]): void;
  choose(id: string): void;
  heard(shown: readonly Showing[]): void;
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
