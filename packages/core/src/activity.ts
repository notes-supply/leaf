import type { MinecraftId, PlayerId } from "./player.ts";

export const RAIDS = {
  notg: "Nest of the Grootslangs",
  nol: "Orphion's Nexus of Light",
  tcc: "The Canyon Colossus",
  tna: "The Nameless Anomaly",
  wtp: "The Wartorn Palace",
} as const;

export type RaidKey = keyof typeof RAIDS;

export const RAID_KEYS: readonly RaidKey[] = ["notg", "nol", "tcc", "tna", "wtp"];

export function raidKeyForName(name: string): RaidKey | undefined {
  return RAID_KEYS.find((key) => RAIDS[key] === name);
}

interface ActivityBase {
  readonly sourceKey: string;
  readonly occurredAt: number;
  readonly seasonRating: number;
}

type ActivityOf<Who> =
  | (ActivityBase &
      Who & {
        readonly kind: "raid";
        readonly raid: RaidKey | undefined;
        readonly raidName: string;
      })
  | (ActivityBase &
      Who & {
        readonly kind: "war";
        readonly territory: string;
        readonly warPoints: number;
        readonly inClaim?: boolean;
      });

export type Activity = ActivityOf<{ readonly playerId: PlayerId }>;

export type ReportedActivity = ActivityOf<{ readonly account: MinecraftId }>;

export function activityOf(reported: ReportedActivity, playerId: PlayerId): Activity {
  const { account: _account, ...done } = reported;
  return { ...done, playerId };
}

export type ActivityKind = Activity["kind"];
