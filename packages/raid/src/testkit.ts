import { isPlanning, type RunCommand } from "./command.ts";
import { available, type Catalog, catalogAt } from "./content/catalog.ts";
import type { FigureId, Stars, UnitKind } from "./content/figures.ts";
import type { ItemId } from "./content/items.ts";
import { LEGACY_ERA } from "./content/releases.ts";
import { openFight, stepFight } from "./fight/engine.ts";
import type { Fight, FightEvent, Unit } from "./fight/types.ts";
import { newTable, type TableView, tableView } from "./game.ts";
import { cellSeat, COLS, type Side } from "./hex.ts";
import type { Party, Placed } from "./party.ts";
import { beginFight, newPiece, type Run, type RunView, takeTakings } from "./run.ts";
import { readWay } from "./way.ts";

export const CAT: Catalog = catalogAt(LEGACY_ERA);
export const EVERYONES: readonly FigureId[] = available(CAT, { for: "regular" });

export const inOrder = (numbers: readonly number[]): number[] => numbers.toSorted((a, b) => a - b);
export const abc = (words: readonly string[]): string[] => words.toSorted((a, b) => a.localeCompare(b));

export const at = (kind: UnitKind, col: number, row: number, stars: Stars = 1, items: ItemId[] = []): Placed => ({
  kind,
  stars,
  seat: row * COLS + col,
  items,
  fed: 0,
});
export function onCell(kind: UnitKind, side: Side, cell: number, stars: Stars = 1, items: ItemId[] = []): Placed {
  const seat = cellSeat(side, cell);
  if (seat < 0) throw new Error(`hex ${cell} is not on side ${side}'s half`);
  return { kind, stars, seat, items, fed: 0 };
}
export const partyOfFigures = (figures: Placed[], more: Partial<Party> = {}): Party => ({
  who: "test",
  title: "",
  figures,
  boons: [],
  might: 100,
  ...more,
});
export function fightOf(
  ours: Placed[],
  theirs: Placed[],
  more: { seed?: number; ours?: Partial<Party>; theirs?: Partial<Party> } = {},
): Fight {
  return openFight({
    seed: more.seed ?? 7,
    era: LEGACY_ERA,
    sides: [partyOfFigures(ours, more.ours), partyOfFigures(theirs, more.theirs)],
  });
}
export function unitOf(f: Fight, kind: UnitKind, side: Side = 0): Unit {
  const u = f.units.find((o) => o.kind === kind && o.side === side);
  if (!u) throw new Error(`no ${kind} on side ${side}`);
  return u;
}
export const unitsOf = (f: Fight, kind: UnitKind, side: Side): Unit[] =>
  f.units.filter((o) => o.kind === kind && o.side === side);
export function still(u: Unit, health = 100_000): Unit {
  u.attack = 0;
  u.attack0 = 0;
  u.manaFull = 0;
  u.mana = 0;
  u.rooted = true;
  u.armour = 0;
  u.ward = 0;
  u.slip = 0;
  u.thorns = 0;
  u.maxHp = health;
  u.hp = health;
  u.shield = 0;
  u.shields = [];
  u.digs = false;
  return u;
}
export function stillSide(f: Fight, side: Side, health = 100_000): void {
  for (const u of f.units) if (u.side === side) still(u, health);
}
export function ready(u: Unit): Unit {
  u.mana = u.manaFull;
  return u;
}
export function steps(f: Fight, count: number): FightEvent[] {
  const out: FightEvent[] = [];
  for (let i = 0; i < count && !f.over; i++) out.push(...stepFight(f));
  return out;
}
export function stepUntil(f: Fight, found: (ev: FightEvent) => boolean, most = 1200): FightEvent[] {
  const out: FightEvent[] = [];
  for (let i = 0; i < most && !f.over; i++) {
    const step = stepFight(f);
    out.push(...step);
    if (step.some(found)) break;
  }
  return out;
}
export function only<T extends FightEvent["t"]>(events: readonly FightEvent[], t: T): Extract<FightEvent, { t: T }>[] {
  const out: Extract<FightEvent, { t: T }>[] = [];
  for (const ev of events) if (isSort(ev, t)) out.push(ev);
  return out;
}
function isSort<T extends FightEvent["t"]>(ev: FightEvent, t: T): ev is Extract<FightEvent, { t: T }> {
  return ev.t === t;
}

function planning(run: Run): void {
  Object.assign(run, { acorns: 30, level: 4, xp: 0, rustles: 1, held: false, rack: { thorn: 1, bark: 1 } });
  run.stage = { phase: "plan", picks: [] };
  run.board = run.board.map(() => null);
  run.bench = run.bench.map(() => null);
  run.board[3] = newPiece(run, "crab7");
  run.board[4] = newPiece(run, "worm");
  run.bench[0] = newPiece(run, "moth");
  run.stall[0] = "crab7";
}
function gregHungry(run: Run): void {
  planning(run);
  run.board[5] = newPiece(run, "greg");
}
function tooled(run: Run): void {
  planning(run);
  run.rack = { ...run.rack, tongs: 1, whetstone: 1 };
  const worm = run.board[4];
  if (worm) worm.items = ["plume"];
}
function boonsUp(run: Run): void {
  planning(run);
  run.stage = {
    phase: "plan",
    picks: [{ kind: "boon", options: ["secondwind", "headstart", "smallfry"], redraws: 1 }],
  };
}

// `endless`: refused by a main run, and so by every seat.
export const EVERY_COMMAND: {
  readonly [D in RunCommand["do"]]: {
    readonly c: Extract<RunCommand, { do: D }>;
    readonly ready: (run: Run) => void;
    readonly endless?: true;
  };
} = {
  choose: { c: { do: "choose", option: 0 }, ready: boonsUp },
  redraw: { c: { do: "redraw" }, ready: boonsUp },
  buy: { c: { do: "buy", offer: 0 }, ready: planning },
  sell: { c: { do: "sell", from: { on: "bench", at: 0 } }, ready: planning },
  feed: { c: { do: "feed", from: { on: "bench", at: 0 }, to: { on: "board", at: 5 } }, ready: gregHungry },
  move: { c: { do: "move", from: { on: "board", at: 3 }, to: { on: "board", at: 10 } }, ready: planning },
  bench: { c: { do: "bench", seat: 3 }, ready: planning },
  rustle: { c: { do: "rustle" }, ready: planning },
  hold: { c: { do: "hold", on: true }, ready: planning },
  noItems: { c: { do: "noItems", on: true }, ready: planning, endless: true },
  xp: { c: { do: "xp" }, ready: planning },
  give: { c: { do: "give", item: "bark", to: { on: "board", at: 3 } }, ready: planning },
  forge: { c: { do: "forge", item: "bark", with: "thorn" }, ready: planning },
  melt: { c: { do: "melt", item: "bark" }, ready: planning },
  tongs: { c: { do: "tongs", to: { on: "board", at: 4 } }, ready: tooled },
  whetstone: { c: { do: "whetstone", to: { on: "board", at: 4 } }, ready: tooled },
  fight: { c: { do: "fight" }, ready: planning },
  take: {
    c: { do: "take" },
    ready: (run) => {
      planning(run);
      beginFight(run);
    },
  },
  abandon: {
    c: { do: "abandon" },
    ready: (run) => {
      planning(run);
      beginFight(run);
      takeTakings(run);
    },
  },
};
export const EVERY_PLANNING = Object.values(EVERY_COMMAND).flatMap((each) =>
  isPlanning(each.c) ? [{ c: each.c, ready: each.ready, endless: each.endless === true }] : [],
);

function roomWhole(row: unknown): unknown {
  if (!Array.isArray(row)) return row;
  const [room, kind, result, ours, theirs, boss, met] = row;
  return { room, kind, result, standing: [ours, theirs], boss, ...(met === undefined ? {} : { met }) };
}
export function runKeptWhole(run: unknown): unknown {
  if (typeof run !== "object" || run === null || !("record" in run) || !Array.isArray(run.record)) return run;
  const rest = Object.entries(run).filter(([key]) => key !== "before" && key !== "record");
  return { ...Object.fromEntries(rest), record: run.record.map(roomWhole) };
}
export function runKeptBefore(kept: unknown): unknown {
  const run = runKeptWhole(kept);
  if (typeof run !== "object" || run === null || !("way" in run)) return run;
  const { way, ...rest } = run;
  const read = readWay(way);
  if (!read) return run;
  const { course, figures } = read;
  return {
    ...rest,
    trail: course.id === "trail" ? course.trail : 0,
    own: figures.pool === "own" ? figures.roster : null,
    endless: course.id === "trail" ? null : course.id,
  };
}
export function tableKeptAs(text: string, v: number): Record<string, unknown> & { run: Kept; endless: Kept } {
  const { held, begun, apart: _, ...rest } = JSON.parse(text);
  return {
    ...rest,
    v,
    runs: begun.main,
    run: runKeptBefore(held.main),
    ventures: begun.endless,
    endless: runKeptBefore(held.endless),
  };
}
type Kept = Record<string, unknown>;

export function viewWith(run: RunView): TableView {
  const blank = tableView(newTable({ seed: 1, now: 0 }), { awards: [], now: 0 });
  return { ...blank, era: LEGACY_ERA, begun: { main: 1, endless: 0 }, held: { main: run, endless: null } };
}
