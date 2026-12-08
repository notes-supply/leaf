import { ECONOMY, type RoomKind } from "./content/rooms.ts";
import { apart, bind, type FightRules, PLAIN_RULES, ROOM_RULES, ruled, shut } from "./content/rules.ts";
import type { RuleId } from "./content/wilds.ts";
import { extraChairs } from "./endless.ts";
import type { FightSetup } from "./fight/types.ts";
import { foughtAt } from "./record.ts";
import type { RunView } from "./run.ts";
import { courseOf } from "./way.ts";
import { wingOf } from "./wing.ts";

export interface Room {
  readonly at: number;
  readonly kind: RoomKind;
  readonly rules: FightRules;
  readonly named: readonly RuleId[];
  readonly might: number;
  readonly chairs: number;
  readonly picks: { readonly won: number; readonly lost: number; readonly boon: boolean };
}

export type RoomRun = Pick<RunView, "room" | "wing" | "way" | "level" | "boons" | "record" | "before" | "era">;

const COMPONENT_PICKS: Readonly<Record<RoomKind, { readonly won: number; readonly lost: number }>> = {
  trouble: { won: 1, lost: 1 },
  boss: { won: 2, lost: 1 },
  spar: { won: 0, lost: 0 },
};

function inForce(run: Pick<RoomRun, "wing">, at: number): { named: RuleId[]; rules: FightRules } {
  const { wing } = run;
  const named = wing && wing.at === wingOf(at) ? [wing.rule] : [];
  const [first, ...rest] = named.map((id) => ruled(ROOM_RULES[id].sets(wing?.stumps ?? [])));
  return { named, rules: first ? rest.reduce(bind, first) : PLAIN_RULES };
}

export function roomOf(run: RoomRun, at = run.room): Room {
  const course = courseOf(run.way);
  const kind = course.rooms(at)?.kind ?? "spar";
  return {
    at,
    kind,
    ...inForce(run, at),
    might: course.grows(at),
    chairs: run.level + extraChairs(run),
    picks: {
      ...COMPONENT_PICKS[kind],
      boon: ECONOMY.boonRooms.some((r) => r === at) && !foughtAt(run, at),
    },
  };
}

export const closedNow = (run: RoomRun): ReadonlySet<number> => shut(roomOf(run).rules);

export function setupRules(room: Pick<Room, "rules" | "named">): Pick<FightSetup, "rules" | "named"> {
  const rules = apart(room.rules);
  return {
    ...(Object.keys(rules).length > 0 && { rules }),
    ...(room.named.length > 0 && { named: room.named.slice() }),
  };
}
