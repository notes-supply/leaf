import { DEFAULT_RULES } from "@sequoia-leaf/core";
import { Clock, Effect } from "effect";

import { AppConfig } from "../config.ts";
import type { SyncMode } from "../sync/windowed.ts";
import { readAwards } from "./feed.ts";
import { syncAchievements } from "./sync.ts";

export const runAchievementSync = Effect.fnUntraced(function* (mode: SyncMode) {
  const { sierraUrl, backendToken } = yield* AppConfig;
  if (sierraUrl === undefined || backendToken === undefined) {
    return undefined;
  }
  const feed = { baseUrl: sierraUrl, token: backendToken };
  return yield* syncAchievements(
    (from, to) => readAwards(feed, from, to),
    DEFAULT_RULES,
    yield* Clock.currentTimeMillis,
    mode,
  );
});
