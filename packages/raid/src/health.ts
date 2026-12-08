import { boonOr } from "./content/boons.ts";
import { catalogOf } from "./content/catalog.ts";
import { ECONOMY, VERSUS, versusStage } from "./content/rooms.ts";
import type { FightSummary } from "./fight/types.ts";
import { roomsFought } from "./record.ts";
import type { RunView } from "./run.ts";

export function resolveLost(run: RunView, fight: FightSummary): number {
  if (fight.result === "win") return 0;
  const less = boonOr(catalogOf(run), run.boons, "blanket", "less", 0);
  if (run.versus) {
    return Math.max(VERSUS.least, versusStage(roomsFought(run)).damage + VERSUS.perEnemy * fight.standing[1] - less);
  }
  const standing = fight.result === "draw" ? 0 : fight.standing[1];
  return Math.max(1, Math.min(ECONOMY.lossMost, ECONOMY.lossBase + standing) - less);
}
