import { backoff } from "@sequoia-leaf/kit/net.ts";
import { RETRY } from "@sequoia-leaf/kit/play.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

export const GATHER_MS = 25;

export type Went = "landed" | "failed" | "later" | "stop";

export interface Follower {
  want(): void;
  kick(): void;
  owed(): boolean;
  stop(): void;
}

type At = "idle" | "waiting" | "reading" | "stopped";

export function follower(scope: Scope, read: () => Promise<Went>): Follower {
  const f: { wanted: number; had: number; misses: number; at: At; kicked: boolean } = {
    wanted: 0,
    had: 0,
    misses: 0,
    at: "idle",
    kicked: false,
  };
  const went = (result: Went, started: number): void => {
    if (f.at === "stopped") return;
    f.at = "idle";
    if (result === "stop") {
      f.at = "stopped";
      return;
    }
    if (result === "landed") {
      f.had = Math.max(f.had, started);
      f.misses = 0;
    } else if (result === "failed") f.misses++;
    if (result !== "later" || f.kicked) pump();
  };
  const start = (): void => {
    if (f.at !== "waiting") return;
    f.at = "reading";
    f.kicked = false;
    const started = f.wanted;
    void read().then(
      (result) => went(result, started),
      () => went("failed", started),
    );
  };
  function pump(): void {
    if (f.at !== "idle" || f.wanted <= f.had) return;
    f.at = "waiting";
    scope.after(f.misses > 0 ? backoff(RETRY, f.misses - 1) : GATHER_MS, start);
  }
  return {
    want() {
      if (f.at === "stopped") return;
      f.wanted++;
      pump();
    },
    kick() {
      f.kicked = true;
      pump();
    },
    owed: () => f.wanted > f.had,
    stop() {
      f.at = "stopped";
    },
  };
}
