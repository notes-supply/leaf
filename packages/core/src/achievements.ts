import type { MinecraftId, PlayerId } from "./player.ts";

export interface AchievementAward {
  readonly awardId: string;
  readonly playerId: PlayerId;
  readonly ladder: string;
  readonly milestoneId: string | null;
  readonly tier: string | null;
  readonly threshold: number | null;
  // The milestone's name, such as `Diamond`, as it was when reached.
  readonly label: string | null;
  readonly earnedAt: number;
}

export interface AchievementRules {
  readonly ladders: readonly PayingLadder[];
  readonly grantsXp: boolean;
}

export interface PayingLadder {
  readonly prefix: string;
  readonly leafByMilestone: ReadonlyMap<string, number>;
}

export type ReportedAward = Omit<AchievementAward, "playerId"> & { readonly account: MinecraftId };

export function awardOf(reported: ReportedAward, playerId: PlayerId): AchievementAward {
  const { account: _account, ...award } = reported;
  return { ...award, playerId };
}

export function leafForAward(award: AchievementAward, rules: AchievementRules): number {
  if (award.milestoneId === null) {
    return 0;
  }
  const ladder = rules.ladders.find(({ prefix }) => award.ladder.startsWith(prefix));
  return ladder?.leafByMilestone.get(award.milestoneId) ?? 0;
}
