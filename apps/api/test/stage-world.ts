/**
 * The world's home sites on the play server (`play.ts`): whoever asks takes a home, moves it or gives it up
 * (`POST /test/play/world`), and `--world <n>` seeds neighbours with homes over every town and a staged
 * yard each, through the claims' own rules.
 */
import { readFileSync } from "node:fs";

import type { PlayerId } from "@sequoia-leaf/core";
import { readWorld } from "@sequoia-leaf/world";
import { Clock, Effect } from "effect";

import { PlayerNames } from "../src/game/names.ts";
import { WorldClaims, WorldFile } from "../src/world/claims.ts";
import { stageWorks } from "./stage-works.ts";

/** The staged yards neighbours are given in turn, small to large. */
const SIZES = ["small", "short", "mid", "hall", "study", "gate", "large"] as const;

/** Each town's home sites, by id, towns in the map's order (the capital first). */
const homesByTown = Effect.map(WorldFile, (file) => {
  const world = readWorld(readFileSync(file, "utf8"));
  return world.towns.map((t) => world.sites.filter((s) => s.town === t.id && s.kind === "home").map((s) => s.id));
});

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/**
 * Stages the asker's home: `{ "home": <site> }` takes or moves it there, `{ "home": { "town": <id> } }`
 * to that town's first free home site, `{ "home": null }` gives it up. Answers what the last claim came to.
 */
export const stageWorld = (player: PlayerId, ops: readonly unknown[]) =>
  Effect.gen(function* () {
    const claims = yield* WorldClaims;
    const now = yield* Clock.currentTimeMillis;
    let said: unknown = null;
    for (const op of ops) {
      if (!isRecord(op) || !("home" in op)) continue;
      const home = op.home;
      if (home === null) {
        yield* claims.giveUp(player);
        said = { is: "free" };
      } else if (typeof home === "number") said = yield* claims.claim(player, home, now);
      else if (isRecord(home) && typeof home.town === "number") {
        const held = new Set((yield* claims.all).map((c) => c.site));
        const site = ((yield* homesByTown)[home.town] ?? []).find((s) => !held.has(s));
        said = site === undefined ? { is: "town_full" } : yield* claims.claim(player, site, now);
      }
    }
    return said;
  });

/**
 * Neighbours with homes: the nth takes a home site of town n mod the towns' count, three sites apart
 * within the town and never its first (which `{ "town" }` leaves for the asker), with the nth staged
 * yard size on it, and their name kept for its plate.
 */
export const seedNeighbours = (neighbours: readonly { readonly id: PlayerId; readonly name: string }[]) =>
  Effect.gen(function* () {
    const towns = yield* homesByTown;
    const claims = yield* WorldClaims;
    const names = yield* PlayerNames;
    const now = yield* Clock.currentTimeMillis;
    for (const [n, who] of neighbours.entries()) {
      const site = towns[n % towns.length]?.[1 + 3 * Math.floor(n / towns.length)];
      if (site === undefined) continue;
      yield* names.remember(who.id, who.name, now);
      yield* stageWorks(who.id, [{ yard: SIZES[n % SIZES.length] }], []);
      yield* claims.claim(who.id, site, now);
    }
  });
