import { ask, isRecord, outside } from "@sequoia-leaf/kit/net.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import type { TablesRecord } from "../ui/modes.ts";
import { type Follower, follower, type Went } from "./follow.ts";
import { hearing, hearLive, onHearing, onNudge, POLL_EVERY } from "./heard.ts";
import { AFTER_DEADLINE, type Line, openLine } from "./line.ts";
import { refusalWords } from "./reads.ts";
import { atLiveTable, doneWithTable, liveLine, onDone, takeUp } from "./seated.ts";

export interface Listed {
  readonly id: string;
  readonly by: string;
  readonly sat: number;
  readonly starts: number | null;
}

export const T: {
  scope: Scope | null;
  me: { id: string; name: string } | null;
  redraw: () => void;
  open: readonly Listed[] | null;
  record: TablesRecord | null;
  recordAt: number;
  why: string | null;
  leaving: boolean;
  asking: boolean;
  gen: number;
  listAt: number;
  closesAt: number | null;
  restored: boolean;
  shown: () => boolean;
  follow: Follower | null;
  callTable: string | null;
} = {
  scope: null,
  me: null,
  redraw: () => undefined,
  open: null,
  record: null,
  recordAt: -Infinity,
  why: null,
  leaving: false,
  asking: false,
  gen: 0,
  listAt: -Infinity,
  closesAt: null,
  restored: false,
  shown: () => false,
  follow: null,
  callTable: null,
};

const RECORD_EVERY = 60_000;
const LOOK_EVERY = 1000;

function soonestOf(body: { readonly now?: unknown }, open: readonly unknown[]): number | null {
  const now = typeof body.now === "string" ? Date.parse(body.now) : Number.NaN;
  const closes = open.flatMap((t) => (isRecord(t) && typeof t.closes === "string" ? [Date.parse(t.closes)] : []));
  const soonest = Math.min(...closes.filter(Number.isFinite));
  return Number.isFinite(now) && Number.isFinite(soonest) ? soonest - now : null;
}

function pageMoment(at: unknown, now: unknown): number | null {
  const [moment, leaf] = [
    typeof at === "string" ? Date.parse(at) : Number.NaN,
    typeof now === "string" ? Date.parse(now) : Number.NaN,
  ];
  return Number.isFinite(moment) && Number.isFinite(leaf) ? outside.now() + moment - leaf : null;
}

function readListed(body: unknown): { open: Listed[]; yours: string | null; closesIn: number | null } | null {
  if (!isRecord(body) || !Array.isArray(body.open)) return null;
  const open = body.open.flatMap((t): Listed[] =>
    isRecord(t) &&
    typeof t.id === "string" &&
    isRecord(t.by) &&
    typeof t.by.name === "string" &&
    typeof t.sat === "number"
      ? [{ id: t.id, by: t.by.name, sat: t.sat, starts: pageMoment(t.starts, body.now) }]
      : [],
  );
  return { open, yours: typeof body.yours === "string" ? body.yours : null, closesIn: soonestOf(body, body.open) };
}

export async function readList(): Promise<Went> {
  const asked = T.gen;
  const answer = await ask("/v1/game/sittings");
  const listed = answer.status === 200 ? readListed(answer.body) : null;
  if (!listed) return "failed";
  if (asked !== T.gen) return "landed";
  const before = JSON.stringify(T.open);
  T.open = listed.open;
  T.closesAt = listed.closesIn === null ? null : outside.now() + listed.closesIn + AFTER_DEADLINE;
  const restored = listed.yours && !liveLine() ? (await follow(listed.yours)) !== null : true;
  if (JSON.stringify(T.open) !== before) T.redraw();
  if (!restored) return "failed";
  T.restored = true;
  return "landed";
}

const listRead = (): Promise<Went> => (T.restored && !looking() ? Promise.resolve("later") : readList());

async function readRecord(): Promise<void> {
  T.recordAt = Date.now();
  const answer = await ask("/v1/game/sittings/record");
  const b = answer.body;
  if (answer.status !== 200 || !isRecord(b)) return;
  const { played, won, top_four: four } = b;
  if (typeof played !== "number" || typeof won !== "number" || typeof four !== "number") return;
  T.record = { played, won, four };
  T.redraw();
}
export function recordIfOld(): void {
  if (Date.now() - T.recordAt >= RECORD_EVERY) void readRecord();
}

function lineFrom(id: string, body: unknown, asked: number): Line | null {
  if (asked !== T.gen || !T.scope || !T.me) return null;
  const line = openLine(T.scope, id, T.me.id, body);
  if (!line) return null;
  takeUp(line);
  T.gen++;
  return line;
}

async function follow(id: string): Promise<Line | null> {
  const asked = T.gen;
  const answer = await ask(`/v1/game/sittings/${id}`);
  const line = answer.status === 200 ? lineFrom(id, answer.body, asked) : null;
  T.redraw();
  return line;
}

async function asking(what: () => Promise<string | null>): Promise<void> {
  if (T.asking) return;
  T.asking = true;
  T.why = null;
  try {
    T.why = await what();
  } finally {
    T.asking = false;
    T.redraw();
  }
}

function seatFrom(path: string, body: object, final = false): Promise<void> {
  return asking(async () => {
    const before = T.gen;
    const answer = await ask(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (answer.status === 200 && isRecord(answer.body) && typeof answer.body.id === "string") {
      if (final) T.callTable = answer.body.id;
      if (liveLine()?.id === answer.body.id) return null;
      return lineFrom(answer.body.id, answer.body, final ? T.gen : before) ? null : "That table could not be read.";
    }
    return isRecord(answer.body) && typeof answer.body.message === "string"
      ? `${answer.body.message}.`
      : "Leaf did not answer. Try again.";
  });
}

export const openTable = (): Promise<void> => seatFrom("/v1/game/sittings", { player: T.me?.id });

export const joinCall = (instance: string): Promise<void> =>
  seatFrom("/v1/game/sittings/call", { player: T.me?.id, instance }, true);

export const atCallTable = (): boolean => T.callTable !== null && liveLine()?.id === T.callTable;

export const tablesWhy = (): string | null => T.why;

export function sitAt(id: string): Promise<void> {
  return asking(async () => {
    const line = await follow(id);
    if (!line) return "That table is gone.";
    const answer = await line.send({ do: "sit" });
    if (!("refused" in answer)) return null;
    doneWithTable();
    return refusalWords(answer.refused, answer.why);
  });
}

export function command(c: { do: "start" } | { do: "leave" }, then: () => void = () => undefined): Promise<void> {
  return asking(async () => {
    const line = liveLine();
    if (!line) return null;
    const answer = await line.send(c);
    if ("refused" in answer) return refusalWords(answer.refused, answer.why);
    then();
    return null;
  });
}

export function leave(): Promise<void> {
  return asking(async () => {
    const line = liveLine();
    if (!line) return null;
    const answer = await line.send({ do: "leave" });
    if ("refused" in answer && answer.refused !== "not_seated") return refusalWords(answer.refused, answer.why);
    doneWithTable();
    return null;
  });
}

export const tablesRecord = (): TablesRecord | null => T.record;

export function knowTables(scope: Scope, me: { id: string; name: string }, redraw: () => void): void {
  T.scope = scope;
  T.me = me;
  T.redraw = redraw;
  onDone((why) => {
    T.gen++;
    T.recordAt = -Infinity;
    T.leaving = false;
    if (why !== null) T.why = why;
    T.redraw();
  });
}

function looking(): boolean {
  return !liveLine() && T.shown();
}

function listens(shown: boolean): boolean {
  const line = liveLine();
  if (!line) return shown;
  const { at } = line.view.stage;
  return at === "open" || at === "over" || (atLiveTable() && !outside.hidden());
}

export function followTables(
  scope: Scope,
  me: { id: string; name: string },
  redraw: () => void,
  shown: () => boolean,
): void {
  knowTables(scope, me, redraw);
  T.shown = shown;
  T.restored = false;
  const list = follower(scope, listRead);
  T.follow = list;
  followHeard(list);
  T.listAt = outside.now();
  list.want();
  scope.every(LOOK_EVERY, () => {
    hearLive(listens(shown()));
    if (!looking()) return;
    const now = outside.now();
    if (!hearing() && now - T.listAt >= POLL_EVERY) {
      T.listAt = now;
      list.want();
    }
    if (T.closesAt !== null && now >= T.closesAt) {
      T.closesAt = null;
      list.want();
    }
    list.kick();
  });
}

function followHeard(list: Follower): void {
  onNudge((n) => {
    if (n.t === "sittings") return list.want();
    const line = liveLine();
    if (line?.id === n.id) line.heard(n.rev);
  });
  onHearing((now) => {
    liveLine()?.liveMoved(now);
    if (now) list.want();
  });
  onDone(() => list.want());
}
