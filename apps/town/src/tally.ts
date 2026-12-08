import {
  type Period,
  TALLY_KEPT_MS,
  type TallyBoard,
  tallyPath,
  type TallyUnit,
  utcWeekStart,
  WEEK_MS,
} from "@sequoia-leaf/core";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { isRecord } from "@sequoia-leaf/kit/net.ts";
import { duration, whole } from "@sequoia-leaf/kit/say.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

export const SEEN = "town.tally.seen";

export const tallyNew = (): boolean => keptText(SEEN) !== "1";

export function sawTally(): boolean {
  const first = tallyNew();
  if (first) keepText(SEEN, "1");
  return first;
}

export interface Row {
  readonly place: number;
  readonly id: string;
  readonly name: string;
  readonly guest: boolean;
  readonly score: number;
  readonly you: boolean;
}

export interface Place {
  readonly place: number;
  readonly score: number;
}

export interface Board {
  readonly board: string;
  readonly period: Period;
  readonly from: string | null;
  readonly top: readonly Row[];
  readonly you: Place | null;
}

const isWhole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

function placeOf(v: unknown): Place | null {
  return isRecord(v) && isWhole(v.place) && isWhole(v.score) ? { place: v.place, score: v.score } : null;
}

function rowOf(v: unknown): Row | null {
  const place = placeOf(v);
  if (!place || !isRecord(v) || typeof v.id !== "string" || typeof v.name !== "string") return null;
  return { ...place, id: v.id, name: v.name, guest: v.guest === true, you: v.you === true };
}

export function readBoard(v: unknown): Board | null {
  if (!isRecord(v) || typeof v.board !== "string" || !Array.isArray(v.top)) return null;
  const period = v.period === "week" || v.period === "all" ? v.period : null;
  const from = typeof v.from === "string" || v.from === null ? v.from : undefined;
  const top = v.top.map(rowOf);
  const you = v.you === null ? null : placeOf(v.you);
  if (period === null || from === undefined || (v.you !== null && you === null)) return null;
  const rows = top.filter((r) => r !== null);
  return rows.length === top.length ? { board: v.board, period, from, top: rows, you } : null;
}

export function scoreText(unit: TallyUnit, score: number): string {
  if (unit === "time") return duration(score);
  if (unit === "level") return `Level ${score}`;
  return whole(score);
}

export function weeklyReset(now: number, zone?: string): string {
  const at = utcWeekStart(now) + WEEK_MS;
  const as = (o: Intl.DateTimeFormatOptions): string =>
    new Intl.DateTimeFormat("en-GB", { ...o, timeZone: zone }).format(at);
  return `Weekly reset: ${as({ weekday: "long" })} at ${as({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`;
}

export function laidOut(board: Board): { podium: readonly Row[]; rest: readonly Row[]; own: Place | null } {
  return {
    podium: board.top.slice(0, 3),
    rest: board.top.slice(3),
    own: board.top.some((r) => r.you) ? null : board.you,
  };
}

export type Note = readonly [ms: number, play: () => void];

export interface Answer {
  readonly at: number;
  readonly board: Board | "unread";
}

export type Shown =
  | { readonly at: "asking"; readonly of: TallyBoard }
  | { readonly at: "unread"; readonly of: TallyBoard; readonly again: () => void }
  | { readonly at: "board"; readonly of: TallyBoard; readonly board: Board; readonly rise: boolean };

export interface TallyPage {
  ask(path: string): Promise<Board | null>;
  draw(shown: Shown): readonly Note[];
}

export interface TallyBoards {
  show(of: TallyBoard, period: Period): void;
  again(): void;
  redraw(): void;
}

interface View {
  readonly of: TallyBoard;
  readonly path: string;
  readonly scope: Scope;
  drawn: string | undefined;
  risen: boolean;
}

export function tallyBoards(life: Scope, answers: Map<string, Answer>, page: TallyPage): TallyBoards {
  let view: View | null = null;
  const asking = new Set<string>();
  const shown = (): View | null => (view === null || view.scope.closed ? null : view);
  const draw = (v: View): void => {
    const got = answers.get(v.path)?.board;
    v.drawn = JSON.stringify(got);
    if (got === undefined) page.draw({ at: "asking", of: v.of });
    else if (got === "unread") page.draw({ at: "unread", of: v.of, again: () => retry(v) });
    else {
      for (const [ms, play] of page.draw({ at: "board", of: v.of, board: got, rise: !v.risen }))
        v.scope.after(ms, play);
      v.risen = true;
    }
  };
  const ask = async (v: View): Promise<void> => {
    const had = answers.get(v.path);
    if ((had && Date.now() - had.at < TALLY_KEPT_MS) || asking.has(v.path)) return;
    asking.add(v.path);
    const board = (await page.ask(v.path)) ?? "unread";
    asking.delete(v.path);
    answers.set(v.path, { at: Date.now(), board });
    const now = shown();
    if (now?.path === v.path && JSON.stringify(board) !== now.drawn) draw(now);
  };
  const retry = (v: View): void => {
    if (shown() !== v) return;
    answers.delete(v.path);
    draw(v);
    void ask(v);
  };
  return {
    show(of, period) {
      const path = tallyPath(of.id, period);
      if (shown()?.path === path) return;
      view?.scope.close();
      const v: View = { of, path, scope: life.child(), drawn: undefined, risen: false };
      view = v;
      draw(v);
      void ask(v);
    },
    again() {
      const v = shown();
      if (v) void ask(v);
    },
    redraw() {
      const v = shown();
      if (v) draw(v);
    },
  };
}
