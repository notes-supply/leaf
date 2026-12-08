import type { BossId } from "./content/figures.ts";
import { ROOM_COUNT, type RoomKind, ROOMS } from "./content/rooms.ts";
import type { FightResult } from "./fight/types.ts";
import type { Party } from "./party.ts";
import { courseOf, type Way } from "./way.ts";

export interface RoomRecord {
  room: number;
  kind: RoomKind;
  result: FightResult;
  standing: [number, number];
  boss: BossId | null;
  met?: string;
}

export const KEPT_ROOMS = 100;
export const MET_APART = 2;

export interface RoomTotals {
  fought: number;
  won: number;
  lost: number;
  furthest: number;
  deepest: number;
  cleared: number[];
  bosses: BossId[];
  bossesPast: number;
  met: string[];
}

export const noRooms = (): RoomTotals => ({
  fought: 0,
  won: 0,
  lost: 0,
  furthest: 0,
  deepest: 0,
  cleared: [],
  bosses: [],
  bossesPast: 0,
  met: [],
});

const once = <T>(list: T[], v: T): T[] => (list.includes(v) ? list : [...list, v]);

function won(t: RoomTotals, r: RoomRecord, paysThrough: number): Partial<RoomTotals> {
  return {
    deepest: Math.max(t.deepest, r.room + 1),
    cleared: r.kind === ROOMS[r.room]?.kind ? once(t.cleared, r.room) : t.cleared,
    bosses: r.boss !== null && r.room < paysThrough ? once(t.bosses, r.boss) : t.bosses,
    bossesPast: t.bossesPast + (r.room >= ROOM_COUNT && r.kind === "boss" ? 1 : 0),
  };
}

export function addRoom(t: RoomTotals, r: RoomRecord, way: Way): RoomTotals {
  return {
    ...t,
    fought: t.fought + 1,
    won: t.won + (r.result === "win" ? 1 : 0),
    lost: t.lost + (r.result === "loss" ? 1 : 0),
    furthest: Math.max(t.furthest, r.room + 1),
    ...(r.result === "win" && won(t, r, courseOf(way).paysThrough)),
    met: r.met === undefined ? t.met : [...t.met, r.met].slice(-MET_APART),
  };
}

export interface Recorded {
  readonly way: Way;
  readonly record: readonly RoomRecord[];
  readonly before: RoomTotals;
}

export const totalsOf = (run: Recorded): RoomTotals => run.record.reduce((t, r) => addRoom(t, r, run.way), run.before);

export const roomsFought = (run: Pick<Recorded, "record" | "before">): number => run.before.fought + run.record.length;

export function folded(
  way: Way,
  record: RoomRecord[],
  before: RoomTotals,
): { record: RoomRecord[]; before: RoomTotals } {
  const over = Math.max(0, record.length - KEPT_ROOMS);
  return { record: record.slice(over), before: record.slice(0, over).reduce((t, r) => addRoom(t, r, way), before) };
}

export function keepRoom(run: { way: Way; record: RoomRecord[]; before: RoomTotals }, r: RoomRecord): void {
  const kept = folded(run.way, [...run.record, r], run.before);
  run.record = kept.record;
  run.before = kept.before;
}

export const foughtAt = (run: Pick<Recorded, "record" | "before">, room: number): boolean =>
  room < run.before.furthest || run.record.some((r) => r.room === room);

export const metLately = (run: Recorded, now: Party): string[] =>
  [...totalsOf(run).met, ...(now.by === undefined ? [] : [now.by])].slice(-MET_APART);

// A room's record as a run is stored: its fields in order, and whose board it was only when it was a member's.
export type RoomRow =
  | [room: number, kind: RoomKind, result: FightResult, ours: number, theirs: number, boss: BossId | null]
  | [room: number, kind: RoomKind, result: FightResult, ours: number, theirs: number, boss: BossId | null, met: string];
export const roomRow = (r: RoomRecord): RoomRow => {
  const row: RoomRow = [r.room, r.kind, r.result, r.standing[0], r.standing[1], r.boss];
  return r.met === undefined ? row : [...row, r.met];
};

export const storedRun = <R extends { record: readonly RoomRecord[] }>(
  run: R,
): Omit<R, "record"> & { record: RoomRow[] } => ({ ...run, record: run.record.map(roomRow) });
