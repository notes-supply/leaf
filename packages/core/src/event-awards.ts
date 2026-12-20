import { leaf } from "./leaf.ts";
import type { MinecraftId } from "./player.ts";

export const MAX_EVENT_LEAF = 50_000;

export interface EventAward {
  readonly awardId: string;
  readonly playerUuid: MinecraftId;
  readonly leaf: number;
  readonly eventName: string;
  readonly milestone: string;
}

export function eventPayments(awards: readonly EventAward[], recorded: ReadonlySet<string>) {
  const seen = new Set(recorded);
  return awards.flatMap((award) => {
    if (seen.has(award.awardId)) return [];
    seen.add(award.awardId);
    return {
      account: award.playerUuid,
      idempotencyKey: award.awardId,
      amount: leaf(award.leaf),
      xp: 0,
      detail: `${award.eventName}: ${award.milestone}`,
    };
  });
}
