import type { Placed, PlayerName } from "@sequoia-leaf/core";

import { type Action, type Block, type Description, refresh, register, type Stat } from "./card.ts";
import { playerName, readPlayerName } from "./name.ts";
import { ask, isRecord, outside } from "./net.ts";
import { duration } from "./say.ts";
import { onTitlesChanged } from "./settings.ts";

export interface GameStats {
  readonly name: string;
  readonly numbers: (placed: Placed, spent: number) => readonly Stat[];
}

export interface InGame {
  readonly placed: Placed | null;
  readonly played: number;
  readonly afk: number;
  readonly spent: number;
}

export type Games = Readonly<Record<string, InGame>>;

export interface Person {
  readonly id: string;
  readonly name: string;
  readonly line: string;
  readonly games: Games | null;
}

const KEPT_MS = 60_000;

const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

function placedOf(v: unknown): Placed | null {
  if (!isRecord(v) || !whole(v.place) || !whole(v.score) || !isRecord(v.also)) return null;
  const also = Object.entries(v.also);
  if (!also.every((a): a is [string, number] => typeof a[1] === "number")) return null;
  return { place: v.place, score: v.score, also: Object.fromEntries(also) };
}

export type Row = Placed & {
  readonly id: string;
  readonly name: string;
  readonly guest: boolean;
  readonly you: boolean;
};
export interface Board {
  readonly top: readonly Row[];
  readonly you: Placed | null;
}

function rowOf(v: unknown): Row | null {
  const placed = placedOf(v);
  if (!placed || !isRecord(v) || typeof v.id !== "string" || typeof v.name !== "string") return null;
  return { ...placed, id: v.id, name: v.name, guest: v.guest === true, you: v.you === true };
}

export function readBoard(v: unknown): Board | null {
  if (!isRecord(v) || !Array.isArray(v.top)) return null;
  const top = v.top.map(rowOf);
  const you = v.you === null ? null : placedOf(v.you);
  if (top.some((r) => r === null) || (v.you !== null && you === null)) return null;
  return { top: top.filter((r) => r !== null), you };
}

export interface Said extends PlayerName {
  readonly name: string;
  readonly games: Games;
  readonly played: number;
  readonly afk: number;
}

function inGameOf(v: unknown): InGame | null {
  if (!isRecord(v) || !whole(v.played) || !whole(v.afk) || !whole(v.spent)) return null;
  const placed = v.place === undefined ? null : placedOf(v);
  return v.place !== undefined && placed === null ? null : { placed, played: v.played, afk: v.afk, spent: v.spent };
}

export function readPerson(v: unknown): Said | null {
  if (!isRecord(v) || typeof v.name !== "string" || !isRecord(v.games) || !whole(v.played) || !whole(v.afk))
    return null;
  const games = Object.entries(v.games).map(([game, g]): [string, InGame | null] => [game, inGameOf(g)]);
  return games.every((g): g is [string, InGame] => g[1] !== null)
    ? { ...readPlayerName(v), name: v.name, games: Object.fromEntries(games), played: v.played, afk: v.afk }
    : null;
}

export async function askPerson(id: string): Promise<Said | null> {
  const a = await ask(`/v1/game/people/${encodeURIComponent(id)}`);
  return a.status === 200 ? readPerson(a.body) : null;
}

const timeOf = (t: { readonly played: number; readonly afk: number }): Stat[] => [
  ...(t.played > 0 ? [{ label: "Time played", value: duration(t.played) }] : []),
  ...(t.afk >= 60 ? [{ label: "Time AFK", value: duration(t.afk) }] : []),
];

export function numbersOf(
  said: Said,
  stats: Readonly<Record<string, GameStats>>,
): Pick<Description, "stats" | "blocks"> {
  const shown: (Stat | string)[] = timeOf(said);
  for (const [game, says] of Object.entries(stats)) {
    const g = said.games[game];
    if (g) shown.push(says.name, ...(g.placed ? says.numbers(g.placed, g.spent) : []), ...timeOf(g));
  }
  return shown.length > 0 ? { stats: shown } : { blocks: [{ body: "Has not played yet." }] };
}

interface Head {
  readonly name: string;
  readonly line: string;
  readonly face: HTMLCanvasElement;
}
const heads = new Map<string, Head>();
const asked = new Map<string, { at: number; said: Said | null }>();
const first = new Map<string, Promise<void>>();

onTitlesChanged(() => {
  asked.clear();
  refresh();
});

export function known(p: Head & { readonly id: string }): void {
  heads.set(p.id, p);
}

async function askFor(id: string): Promise<void> {
  asked.set(id, { at: outside.now(), said: asked.get(id)?.said ?? null });
  const said = await askPerson(id);
  asked.set(id, { at: outside.now(), said });
  first.delete(id);
  refresh();
}

export function people(opts: {
  readonly stats: Readonly<Record<string, GameStats>>;
  readonly actions: (person: Person) => readonly Action[];
  readonly more?: (id: string) => readonly Block[];
}): void {
  register("person", (id) => {
    const head = heads.get(id);
    if (!head) return null;
    const had = asked.get(id);
    if (!had) first.set(id, askFor(id));
    else if (outside.now() - had.at >= KEPT_MS) void askFor(id);
    const said = asked.get(id)?.said ?? null;
    const coming = first.get(id);
    const numbers = said ? numbersOf(said, opts.stats) : {};
    const blocks = [...(numbers.blocks ?? []), ...(opts.more?.(id) ?? [])];
    return {
      name: head.name,
      member: true,
      ...(said?.title && { named: playerName({ name: head.name, title: said.title }) }),
      icon: head.face,
      ...(head.line === "" ? {} : { tag: head.line }),
      ...numbers,
      ...(blocks.length > 0 ? { blocks } : {}),
      actions: opts.actions({ id, name: head.name, line: head.line, games: said?.games ?? null }),
      ...(coming ? { coming } : {}),
    };
  });
}
