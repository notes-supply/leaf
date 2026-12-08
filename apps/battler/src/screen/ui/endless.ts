import {
  type Almanac,
  chairsOf,
  ENDLESS,
  type EndlessWay,
  lanes,
  ROOM_COUNT,
  type RunView,
  wayOn,
  wayWords,
} from "@sequoia-leaf/raid";

const OWN_FIGURES = wayWords(wayOn({ id: "deep" }, {})).figures;
export const courseName = (course: EndlessWay): string => wayWords(wayOn({ id: course })).name;
const DEEP_WOODS = { fair: lanes(wayOn({ id: "deep" })), own: lanes(wayOn({ id: "deep" }, {})) };

export type Span = "ever" | "week";
export const SPAN_NAMES: Readonly<Record<Span, string>> = { ever: "Ever", week: "This week" };

export interface DepthBoard {
  readonly top: readonly { place: number; name: string; room: number; you: boolean }[];
  readonly you: { place: number; room: number } | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

function rowOf(v: unknown): DepthBoard["top"][number] | null {
  if (!isRecord(v) || !whole(v.place) || !whole(v.room) || typeof v.name !== "string") return null;
  return { place: v.place, name: v.name, room: v.room, you: v.you === true };
}
export function readDepthBoard(v: unknown): DepthBoard | null {
  if (!isRecord(v) || !Array.isArray(v.top)) return null;
  const top = v.top.map(rowOf);
  if (top.some((r) => r === null)) return null;
  const you =
    isRecord(v.you) && whole(v.you.place) && whole(v.you.room) ? { place: v.you.place, room: v.you.room } : null;
  return { top: top.filter((r) => r !== null), you };
}

interface Shown {
  readonly title: string;
  readonly rows: readonly { place: number | null; name: string; value: string; you: boolean }[];
  readonly you: { place: number | null; name: string; value: string; you: true } | null;
}
const roomWord = (room: number): string => `Room ${room}`;
export function depthBoard(title: string, board: DepthBoard | null, own: number): Shown {
  const you = board?.you ?? (own > 0 ? { place: null, room: own } : null);
  return {
    title,
    rows: (board?.top ?? []).map((r) => ({ place: r.place, name: r.name, value: roomWord(r.room), you: r.you })),
    you: you ? { place: you.place, name: "You", value: roomWord(you.room), you: true } : null,
  };
}

export function chairsSaid(run: Pick<RunView, "way" | "record" | "before">): string[] {
  const n = chairsOf(run);
  if (n === 0) return [];
  return [
    `Bosses beaten after room ${ROOM_COUNT}: ${n} more ${n === 1 ? "figure" : "figures"} than your level, ${ENDLESS.chairs} at most.`,
  ];
}

export const endlessWhere = (run: Pick<RunView, "room" | "resolve">): string =>
  `Room ${run.room + 1}. Health ${run.resolve}.`;

export const askToBeMet = (deepest: Almanac["deepest"], endless: RunView | null, own = false): boolean =>
  deepest.deep === 0 && !(endless?.way.course.id === "deep" && (endless.way.figures.pool === "own") === own);

export interface Taken {
  readonly id: number;
  readonly room: number;
  readonly own: boolean;
  readonly by: string;
}
function takenOf(v: unknown, since: number): Taken | null {
  if (!isRecord(v) || v.type !== "held_taken" || !whole(v.id) || !isRecord(v.data)) return null;
  const at = typeof v.created_at === "string" ? Date.parse(v.created_at) : Number.NaN;
  const { game, slot, by } = v.data;
  const fair = typeof slot === "string" ? DEEP_WOODS.fair.heldRoom(slot) : null;
  const room = fair ?? (typeof slot === "string" ? DEEP_WOODS.own.heldRoom(slot) : null);
  const name = isRecord(by) && typeof by.username === "string" ? by.username : null;
  if (game !== "raid" || room === null || name === null || !(at >= since)) return null;
  return { id: v.id, room: room + 1, own: fair === null, by: name };
}

export function takenNews(body: unknown, since: number, seen: number): { newest: number; lines: string[] } {
  const events = isRecord(body) && Array.isArray(body.events) ? body.events : [];
  const newest = Math.max(seen, ...events.map((e) => (isRecord(e) && whole(e.id) ? e.id : 0)));
  const last = new Map<string, Taken>();
  for (const t of events.map((e) => takenOf(e, since))) {
    const key = `${t?.own ? "own." : ""}${t?.room}`;
    if (t && t.id > seen && (last.get(key)?.id ?? -1) < t.id) last.set(key, t);
  }
  const lines = [...last.values()]
    .toSorted((a, b) => Number(a.own) - Number(b.own) || a.room - b.room)
    .map((t) => `Room ${t.room}${t.own ? `, ${OWN_FIGURES.toLowerCase()},` : ""} was taken from you by ${t.by}.`);
  return { newest, lines };
}
