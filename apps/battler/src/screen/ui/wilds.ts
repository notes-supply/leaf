import {
  type BossId,
  catalogOf,
  type FightResult,
  figureIn,
  isBossId,
  type Party,
  picksOf,
  pieces,
  type RaidNote,
  ROOM_RULES,
  roomAt,
  roomOf,
  type RoomRun,
  type RuleId,
  type RunView,
  WILDS,
  wingEnd,
  wingOf,
} from "@sequoia-leaf/raid";
import { nowCalled, regularOf } from "@sequoia-leaf/raid/content/rooms.ts";

export const ruleSaid = (rule: RuleId): string => `${ROOM_RULES[rule].name}: ${ROOM_RULES[rule].text}`;
export const ruleLine = (run: RoomRun, at = run.room): string | null => {
  const { named } = roomOf(run, at);
  return named.length > 0 ? named.map(ruleSaid).join(" ") : null;
};

export const wingRooms = (room: number): [number, number] => [wingOf(room) * WILDS.wing + 1, wingEnd(room) + 1];

export function bossOfWing(room: number): { room: number; name: string; kind: BossId | null } {
  const end = wingEnd(room);
  const plan = roomAt(end)?.plans[0];
  return { room: end + 1, name: plan?.name ?? "", kind: plan?.party.map((m) => m[0]).find(isBossId) ?? null };
}

export const ruleTitle = (room: number): string => {
  const [from, to] = wingRooms(room);
  return `A rule for rooms ${from} to ${to}`;
};

export function shiftedLine(notes: readonly RaidNote[], run: Pick<RunView, "board" | "bench" | "era">): string | null {
  const moved = notes.flatMap((n) => (n.t === "shifted" ? [n.piece] : []));
  if (moved.length === 0) return null;
  const names = pieces(run).flatMap((p) => (moved.includes(p.id) ? [figureIn(catalogOf(run), p.kind).name] : []));
  return `Moved off closed hexes: ${names.join(", ")}.`;
}

function whose(party: Party): string {
  const regular = regularOf(party);
  if (regular) return `${regular.name}'s party`;
  if (party.by !== undefined) return `${party.who}'s board`;
  const boss = party.figures.some((p) => isBossId(p.kind));
  return boss ? nowCalled(party.title) : party.title.charAt(0).toLowerCase() + party.title.slice(1);
}
const HOW: Readonly<Record<FightResult, string>> = { win: "won against", loss: "lost to", draw: "a draw with" };

export interface BackLines {
  readonly where: string;
  readonly rule: string;
  readonly boss: string;
  readonly best: string | null;
  readonly last: string | null;
}
export function backLines(run: RunView, best: number): BackLines {
  const [, to] = wingRooms(run.room);
  const boss = bossOfWing(run.room);
  const picking = picksOf(run)[0]?.kind === "rule";
  const rule =
    ruleLine(run) ??
    (picking
      ? `You pick the rule for rooms ${wingRooms(run.room).join(" to ")} next.`
      : run.room < WILDS.first
        ? `After the boss in room ${WILDS.first + 1}, you pick a rule for each 5 rooms.`
        : `No rule in these rooms. You pick one after the boss in room ${to}.`);
  const last = run.record.at(-1);
  const across = run.last?.sides[1];
  return {
    where: `Room ${run.room + 1} of the wing ending at ${to}. Health ${run.resolve}.`,
    rule,
    boss: `The boss waiting: ${boss.name}, room ${boss.room}.`,
    best: best > 0 ? `Best ever: room ${best}.` : null,
    last: last && across ? `Last room: ${HOW[last.result]} ${whose(across)}.` : null,
  };
}
