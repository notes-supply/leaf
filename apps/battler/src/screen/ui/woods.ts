import { type Choice, choices } from "@sequoia-leaf/kit/choices.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { isGuest, member } from "@sequoia-leaf/kit/live.ts";
import { ask as fetchLeaf, isRecord } from "@sequoia-leaf/kit/net.ts";
import { type Release, scope } from "@sequoia-leaf/kit/scope.ts";
import { ENDLESS, type EndlessWay, ROOM_COUNT, TRAILS } from "@sequoia-leaf/raid";

import { snd } from "../sounds.ts";
import { S } from "../state.ts";
import { askToBeMet, type DepthBoard, readDepthBoard, type Span, SPAN_NAMES, takenNews } from "./endless.ts";
import { type At, boardKey, type Mode } from "./modes.ts";
import { unshown } from "./own.ts";

export const READ_EVERY_MS = 60_000;
const readAt = new Map<string, number>();
export function readNow(what: string, read: () => Promise<void>, again = false): void {
  if (!again && Date.now() - (readAt.get(what) ?? -Infinity) < READ_EVERY_MS) return;
  readAt.set(what, Date.now());
  void read();
}

const woods: {
  boards: Map<string, DepthBoard>;
  span: Span;
  held: { fair: number[]; own: number[] };
  taken: string[];
  way: EndlessWay | null;
  own: boolean;
  redraw: () => void;
} = {
  boards: new Map(),
  span: "ever",
  held: { fair: [], own: [] },
  taken: [],
  way: null,
  own: false,
  redraw: () => undefined,
};
export const woodsAt = (): Pick<At, "depths" | "span"> => ({ depths: woods.boards, span: woods.span });
export const woodsAway = (): void => void (woods.taken = []);

const wayOf = (mode: Mode, at: At): EndlessWay | null => {
  const course = mode.setOut?.(at).course;
  return course === undefined || course.id === "trail" ? null : course.id;
};

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export const seenKey = (player: string): string => `raid.taken.v1:${player}`;
export async function readTaken(player: string, redraw: () => void): Promise<void> {
  const since = Number(keptText(seenKey(player)) ?? 0) || 0;
  const answer = await fetchLeaf(since > 0 ? `/v1/me/events?after=${since}` : "/v1/me/events");
  if (answer.status !== 200) return;
  const news = takenNews(answer.body, S.week.at, since);
  if (news.newest > since) keepText(seenKey(player), String(news.newest));
  const fresh = news.lines.filter((line) => !woods.taken.includes(line));
  if (fresh.length === 0) return;
  woods.taken = [...woods.taken, ...fresh];
  redraw();
}
const poolQuery = (own: boolean): string => (own ? "?pool=own" : "");
async function readBoard(own: boolean, way: EndlessWay, span: Span, redraw: () => void): Promise<void> {
  const answer = await fetchLeaf(`/v1/game/raid/depths/${way}/${span}${poolQuery(own)}`);
  const board = answer.status === 200 ? readDepthBoard(answer.body) : null;
  const key = boardKey(own, way, span);
  if (!board || same(board, woods.boards.get(key))) return;
  woods.boards.set(key, board);
  redraw();
}
async function readHeld(own: boolean, redraw: () => void): Promise<void> {
  const answer = await fetchLeaf(`/v1/game/raid/held${poolQuery(own)}`);
  const listed = isRecord(answer.body) && Array.isArray(answer.body.rooms) ? answer.body.rooms : null;
  const rooms = (listed ?? []).filter((r): r is number => typeof r === "number");
  const pool = own ? "own" : "fair";
  if (answer.status !== 200 || !listed || same(rooms, woods.held[pool])) return;
  woods.held[pool] = rooms;
  redraw();
}

function readAll(again: boolean): void {
  const { way, own, redraw } = woods;
  const player = isGuest() ? null : (member()?.id ?? null);
  if (player !== null) {
    readNow("taken", () => readTaken(player, redraw), again);
    readNow(own ? "held.own" : "held", () => readHeld(own, redraw), again);
  }
  if (!way) return;
  const span: Span = way === "deep" ? "week" : woods.span;
  readNow(boardKey(own, way, span), () => readBoard(own, way, span, redraw), again);
}
export function readWoods(mode: Mode, at: At, redraw: () => void): void {
  woods.way = wayOf(mode, at);
  woods.own = at.own;
  woods.redraw = redraw;
  readAll(false);
}

export function whileShown(every: (ms: number, tick: () => void) => Release, tick: () => void): (on: boolean) => void {
  const ticking: { stop: Release | null } = { stop: null };
  return (on) => {
    if (on && !ticking.stop) ticking.stop = every(READ_EVERY_MS, tick);
    if (!on && ticking.stop) {
      ticking.stop();
      ticking.stop = null;
    }
  };
}
const front = scope();
export const frontShown = whileShown(
  (ms, tick) => front.every(ms, tick),
  () => readAll(true),
);

export const takenLine = (): HTMLElement | null =>
  woods.taken.length > 0
    ? el("div", "k-card lit taken", {}, ...woods.taken.map((text) => el("b", "", { text })))
    : null;

const SPANS: readonly Choice<Span>[] = [
  { id: "ever", name: SPAN_NAMES.ever },
  { id: "week", name: SPAN_NAMES.week },
];
export function spanTabs(mode: Mode, at: At, redraw: () => void): HTMLElement | null {
  if (wayOf(mode, at) !== "wilds") return null;
  return choices(SPANS, {
    kind: "tabs",
    name: "Deepest room",
    chosen: woods.span,
    row: "spans",
    look: "sm",
    choose: (id) => {
      woods.span = id;
      snd.tap();
      redraw();
    },
  }).el;
}

const RULES = [
  `After room ${ROOM_COUNT}, the forest has ${ENDLESS.grows}% more health and attack every room, and every boss beaten lets you field 1 more figure, up to ${ENDLESS.chairs} more.`,
  `Rooms 1 to ${ROOM_COUNT} pay Coins as on ${TRAILS[0]?.name ?? ""}. Deeper rooms pay nothing.`,
];
export function woodsOpts(mode: Mode, at: At): HTMLElement[] {
  const way = wayOf(mode, at);
  if (!way) return [];
  const deep = way === "deep";
  const rooms = woods.held[at.own ? "own" : "fair"];
  const held = rooms.length > 0 ? `Rooms you hold this week: ${rooms.join(", ")}.` : "";
  const met = askToBeMet(at.own ? at.apart.deepest : at.almanac.deepest, at.endless, at.own)
    ? el("p", "k-read k-gold", { text: "Your board and your name can be met by other members in the Deep Woods." })
    : null;
  return [
    ...RULES.map((text) => el("p", "k-d", { text })),
    el("div", "stack", {}, el("div", "k-col tight", unshown(deep), el("p", "k-d held", { text: held }), met)),
  ];
}
