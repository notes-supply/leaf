/**
 * What a room not won costs a run in health. The raid's own: a base and one more for each enemy
 * left, up to a most, a draw only the base. Versus, at a live table (`Run.versus`): as Teamfight
 * Tactics charges it (`VERSUS`), the stage's damage and one more for each enemy left, with no most,
 * and a draw the same, as both sides lose it. The stage is by the rooms the run has fought before
 * this one, as every seat at a table fights every room. Warm Blanket takes some off either. Never
 * below 1. The numbers are in `content/rooms.ts`.
 */
import { boonOr } from "./content/boons.ts";
import { catalogOf } from "./content/catalog.ts";
import { ECONOMY, VERSUS, versusStage } from "./content/rooms.ts";
import type { FightSummary } from "./fight/types.ts";
import { roomsFought } from "./record.ts";
import type { RunView } from "./run.ts";

/** What the room being fought costs in health when it is not won; a win nothing. */
export function resolveLost(run: RunView, fight: FightSummary): number {
  if (fight.result === "win") return 0;
  const less = boonOr(catalogOf(run), run.boons, "blanket", "less", 0);
  if (run.versus) {
    return Math.max(VERSUS.least, versusStage(roomsFought(run)).damage + VERSUS.perEnemy * fight.standing[1] - less);
  }
  const standing = fight.result === "draw" ? 0 : fight.standing[1];
  return Math.max(1, Math.min(ECONOMY.lossMost, ECONOMY.lossBase + standing) - less);
}
