// The page is never shown either stream, nor any pick drawn but not yet offered.
import {
  type CoinChange,
  type Ctx,
  type Done,
  draw32,
  type Game,
  type Kept,
  LOGGED,
  type Logged,
  type Meeting,
  mix,
  type Refused,
} from "@sequoia-leaf/core";

import { type Habit, type Hands, planWith } from "./bot.ts";
import {
  act,
  type Aimed,
  aimedAt,
  isPredicted,
  isRunCommand,
  plan,
  type RaidCommand,
  readAimed,
  type Slot,
  type TableCommand,
} from "./command.ts";
import { type EndlessWay, isEndlessWay } from "./content/endless.ts";
import {
  isBoughtLook,
  isLookKind,
  type LookId,
  type LookKind,
  LOOKS,
  type Looks,
  newLooks,
  owns,
  wear,
  wornOf,
} from "./content/looks.ts";
import { type Era, eraAt } from "./content/releases.ts";
import { TRAIL_COUNT } from "./content/rooms.ts";
import { type Apart, type Depths, noApart, paidFor, reached, readWeek, type Week, weekAt } from "./depths.ts";
import { isHeld } from "./endless.ts";
import { keptBoard } from "./foe.ts";
import { fightRecord } from "./fought.ts";
import { decodeTable, encodeTable } from "./keep.ts";
import {
  type Almanac,
  beatenBosses,
  newAlmanac,
  type News,
  type Payout,
  payout,
  recordRun,
  trailOpen,
} from "./outside.ts";
import { type Roster, rosterOf } from "./own.ts";
import { isRecord, isWhole } from "./party.ts";
import { postcard } from "./postcard.ts";
import { metLately, roomsFought } from "./record.ts";
import {
  abandon,
  type Choice,
  fieldCap,
  type Fought,
  foughtOf,
  type Note,
  refusal,
  REFUSALS,
  type Run,
  type RunSummary,
  type RunView,
  type Stage,
  startRun,
  summariseRun,
  takenTo,
  type Why,
  whyText,
} from "./run.ts";
import {
  counts,
  type Course,
  courseOf,
  lanes,
  offered,
  payKey,
  slotOf,
  trailOf,
  type Way,
  wayLogged,
  wayOn,
} from "./way.ts";

export type { RunView } from "./run.ts";

export interface Table {
  rng: number;
  era: Era;
  begun: Record<Slot, number>;
  held: Record<Slot, Run | null>;
  almanac: Almanac;
  trail: number;
  looks: Looks;
  week: Week;
  apart: Apart;
}

export interface TableView {
  era: Era;
  begun: Record<Slot, number>;
  held: Record<Slot, RunView | null>;
  week: Week;
  apart: Apart;
  almanac: Almanac;
  trail: number;
  looks: Looks;
  roster: Roster;
}

export type RaidNote =
  | Note
  | { t: "started"; trail: number; run: number; endless?: EndlessWay }
  | { t: "trail"; trail: number }
  | { t: "look"; kind: LookKind; id: LookId }
  | { t: "ended"; run: RunView; summary: RunSummary; paid: Payout; news: News[] };

export const TABLE_REFUSALS = {
  no_run: "There is no raid laid out.",
  unfought: "The first room has not been fought yet.",
  trail_closed: "That trail is not open yet.",
  nothing_pulled: "You have pulled no figures yet.",
  no_such_look: "There is no such look.",
  not_owned: "That look is not yours yet.",
  owned: "That look is yours already.",
  not_enough_leaf: "Not enough Leaf.",
  leaf_closed: "Leaf cannot be spent here.",
  members_only: "For guild members.",
} as const;
export type TableWhy = keyof typeof TABLE_REFUSALS;

export function refusalText(code: string, view?: TableView): string {
  const table = Object.entries(TABLE_REFUSALS).find(([c]) => c === code);
  if (table) return table[1];
  const run = Object.keys(REFUSALS).find((c): c is Why => c === code);
  if (run) return whyText(run, view?.held.main ? fieldCap(view.held.main) : undefined);
  return "That cannot be done just now.";
}

function unseen(choice: Choice): Choice {
  return choice.kind === "boon" ? { kind: "boon", options: [], redraws: choice.redraws } : { ...choice, options: [] };
}

const stageView = (stage: Stage): Stage =>
  stage.phase === "plan" ? { phase: "plan", picks: stage.picks.map((c, i) => (i === 0 ? c : unseen(c))) } : stage;

export function runView(run: RunView): RunView {
  return {
    era: run.era,
    way: run.way,
    versus: run.versus,
    room: run.room,
    stage: stageView(run.stage),
    resolve: run.resolve,
    acorns: run.acorns,
    streak: run.streak,
    level: run.level,
    xp: run.xp,
    board: run.board,
    bench: run.bench,
    rack: run.rack,
    stall: run.stall,
    held: run.held,
    rustles: run.rustles,
    bought: run.bought,
    boons: run.boons,
    foe: run.foe,
    record: run.record,
    before: run.before,
    nextId: run.nextId,
    last: run.last,
    wing: run.wing,
    ...(run.noItems !== undefined && { noItems: run.noItems }),
    seen: run.seen,
  };
}

export function tableView(state: Table, ctx: Pick<Ctx, "awards" | "now">): TableView {
  const { main, endless } = state.held;
  return {
    era: state.era,
    begun: { ...state.begun },
    held: { main: main && runView(main), endless: endless && runView(endless) },
    week: weekAt(state.week, ctx.now),
    apart: { deepest: state.apart.deepest, week: weekAt(state.apart.week, ctx.now) },
    almanac: state.almanac,
    trail: state.trail,
    looks: state.looks,
    roster: rosterOf(ctx.awards),
  };
}

type Answer = Done<Table, RaidNote> | Refused;
const no = (code: TableWhy | Why): Refused => ({ refused: code });

function finish(s: Table, run: Run, notes: RaidNote[], log: Logged[], room: number): CoinChange[] {
  const summary = summariseRun(run);
  const worth = payout(paidFor(run, summary));
  const paid: Payout =
    worth.coins > room ? { coins: Math.max(0, room), lines: [...worth.lines, { why: "full", coins: 0 }] } : worth;
  const recorded = counts(run.way).almanac ? recordRun(s.almanac, summary) : { almanac: s.almanac, news: [] };
  s.almanac = recorded.almanac;
  const slot = slotOf(run.way);
  s.held[slot] = null;
  notes.push({ t: "ended", run: runView(run), summary, paid, news: recorded.news });
  log.push({
    kind: LOGGED.raidEnded,
    data: {
      trail: trailOf(run.way),
      rooms_won: summary.cleared,
      ended: summary.ending ?? "lost",
      coins: paid.coins,
      ...logged(run.way),
    },
  });
  const key = payKey({ at: "table", slot }, s.begun[slot]);
  return paid.coins > 0 ? [{ amount: paid.coins, reason: "The Little Raid", key }] : [];
}

const logged = (way: Way): Record<string, unknown> => ({
  ...(way.figures.pool === "own" && { own: true }),
  ...(way.course.id !== "trail" && { endless: way.course.id }),
  ...wayLogged(way),
  tallied: counts(way).tally,
});

function putDown(s: Table, run: Run | null, notes: RaidNote[], log: Logged[], room: number): CoinChange[] {
  if (!run) return [];
  const left = abandon(run);
  if (left.ok) notes.push(...left.notes);
  return finish(s, run, notes, log, room);
}

type SetOut = Extract<TableCommand, { do: "start" }>;
const courseOfStart = (c: SetOut): Course => ("course" in c ? { id: c.course } : { id: "trail", trail: c.trail });
const setOutIn = (c: SetOut): Slot => slotOf(wayOn(courseOfStart(c)));

function setOut(s: Table, c: SetOut, ctx: Ctx): Answer {
  const way = wayOn(courseOfStart(c), c.own === true ? rosterOf(ctx.awards) : null);
  if (way.figures.pool === "own" && Object.keys(way.figures.roster).length === 0) return no("nothing_pulled");
  const slot = slotOf(way);
  const notes: RaidNote[] = [];
  const log: Logged[] = [];
  const coins = putDown(s, s.held[slot], notes, log, ctx.room);
  s.begun[slot] += 1;
  s.held[slot] = startRun(draw32(s), { era: s.era, way });
  if (way.course.id === "trail") s.trail = way.course.trail;
  const endless = way.course.id === "trail" ? {} : { endless: way.course.id };
  notes.push({ t: "started", trail: trailOf(way), run: s.begun[slot], ...endless });
  log.push({ kind: LOGGED.raidStarted, data: { trail: trailOf(way), ...logged(way) } });
  return { state: s, notes, coins, log };
}

function deepestOf(s: Table, way: Way, now: number): { ever: Depths; week: Week } {
  if (way.figures.pool === "own") {
    s.apart.week = weekAt(s.apart.week, now);
    return { ever: s.apart.deepest, week: s.apart.week };
  }
  s.week = weekAt(s.week, now);
  return { ever: s.almanac.deepest, week: s.week };
}

function kept(s: Table, run: Run, decided: Fought, ctx: Ctx): Kept[] {
  if (counts(run.way).deepest) return reached(deepestOf(s, run.way, ctx.now), run, decided, ctx.player.guest);
  const slot = lanes(run.way).board(run.room);
  if (ctx.player.guest || slot === null || courseOf(run.way).rooms(run.room)?.kind !== "spar") return [];
  return [{ slot, data: keptBoard(decided.setup) }];
}

function play(s: Table, c: Aimed, ctx: Ctx): Answer {
  const slot = aimedAt(c);
  const run = s.held[slot];
  if (!run) return no("no_run");
  run.era = s.era;
  const rooms = roomsFought(run);
  // The takings are paid from the fight as it was decided when the party set out, against whoever was across.
  const before = foughtOf(run);
  const seconds = before?.outcome.seconds ?? 0;
  const across = before?.setup.sides[1].by;
  const done = act(run, c, { met: ctx.met });
  if (!done.ok) return no(done.code);
  const notes: RaidNote[] = [...done.notes];
  const decided = c.do === "fight" ? foughtOf(run) : null;
  const log: Logged[] = decided ? [{ kind: LOGGED.raidFight, data: fightRecord(s.begun[slot], run, decided) }] : [];
  const fought = roomsFought(run) > rooms ? run.record.at(-1) : undefined;
  if (c.do === "take" && fought) {
    log.push({
      kind: LOGGED.raidRoom,
      data: {
        room: fought.room + 1,
        kind: fought.kind,
        won: fought.result === "win",
        resolve: run.resolve,
        seconds: Math.round(seconds * 10) / 10,
        ...(across === undefined ? {} : { met: across }),
        ...logged(run.way),
      },
    });
  }
  const keep = decided ? kept(s, run, decided, ctx) : [];
  const coins = run.stage.phase === "over" ? finish(s, run, notes, log, ctx.room) : [];
  return { state: s, notes, coins, log, keep };
}

export function meets(state: Table, c: RaidCommand): Meeting | null {
  const run = c.do === "take" ? state.held[aimedAt(c)] : null;
  const to = run && takenTo(run);
  if (!run || to === null || courseOf(run.way).rooms(to)?.kind !== "spar") return null;
  const lane = lanes(run.way);
  const held = isHeld(run, to) ? lane.held(to) : null;
  if (held !== null) return { slot: held, avoid: [], held: true };
  const board = lane.board(to);
  return board === null ? null : { slot: board, avoid: metLately(run, run.foe) };
}

export const unfought = (run: Pick<Run, "record" | "before">): boolean => roomsFought(run) === 0;
function putsDownUnfought(s: Table, c: RaidCommand): boolean {
  const slot = c.do === "start" ? setOutIn(c) : c.do === "abandon" ? aimedAt(c) : null;
  const run = slot && s.held[slot];
  return run !== null && unfought(run);
}

export function applyCommand(state: Table, c: RaidCommand, ctx: Ctx): Answer {
  if (c.do === "start" && !("course" in c) && !trailOpen(state.almanac, c.trail)) return no("trail_closed");
  if (putsDownUnfought(state, c)) return no("unfought");
  const s = structuredClone(state);
  // Leaf's clock says the era the command is done in; Leaf's dice are stirred into every stream before anything is drawn.
  s.era = eraAt(ctx.now);
  s.rng = mix(s.rng, ctx.seed);
  for (const run of [s.held.main, s.held.endless]) if (run) run.rng = mix(run.rng, ctx.seed);
  return isRunCommand(c) ? play(s, c, ctx) : doTable(s, c, ctx);
}

interface TableSpec<C extends TableCommand> {
  readonly read: (v: Record<string, unknown>) => C | null;
  readonly run: (s: Table, c: C, ctx: Ctx) => Answer;
}
type TableDo = TableCommand["do"];
type TableCommandOf<D extends TableDo> = Extract<TableCommand, { do: D }>;

const trailIndex = (v: unknown): number | null => (isWhole(v, 0, TRAIL_COUNT - 1) ? v : null);
const lookOf = (v: Record<string, unknown>): { kind: LookKind; look: string } | null =>
  isLookKind(v.kind) && typeof v.look === "string" && v.look.length <= 32 ? { kind: v.kind, look: v.look } : null;

function readStart(v: Record<string, unknown>): SetOut | null {
  const course = v.course ?? "trail";
  const trail = trailIndex(v.trail);
  const c: SetOut | null = isEndlessWay(course)
    ? { do: "start", course }
    : course === "trail" && trail !== null
      ? { do: "start", trail }
      : null;
  if (c === null) return null;
  const own = v.own === true;
  return offered(wayOn(courseOfStart(c), own ? {} : null)) ? (own ? { ...c, own } : c) : null;
}

export function startOf({ course, figures }: Way): SetOut {
  const own = figures.pool === "own" ? { own: true } : {};
  return course.id === "trail"
    ? { do: "start", trail: course.trail, ...own }
    : { do: "start", course: course.id, ...own };
}

const TABLE: { readonly [D in TableDo]: TableSpec<TableCommandOf<D>> } = {
  start: { read: readStart, run: setOut },
  trail: {
    read: (v) => {
      const trail = trailIndex(v.trail);
      return trail === null ? null : { do: "trail", trail };
    },
    run: (s, c) => {
      if (!trailOpen(s.almanac, c.trail)) return no("trail_closed");
      s.trail = c.trail;
      return { state: s, notes: [{ t: "trail", trail: c.trail }] };
    },
  },
  look: {
    read: (v) => {
      const look = lookOf(v);
      return look && { do: "look", ...look };
    },
    run: (s, c) => dress(s, c),
  },
  buyLook: {
    read: (v) => {
      const look = lookOf(v);
      return look && { do: "buyLook", ...look };
    },
    run: (s, c) => dress(s, c),
  },
};
const tableSpec = <D extends TableDo>(name: D): TableSpec<TableCommandOf<D>> => TABLE[name];
const isTableDo = (name: unknown): name is TableDo => typeof name === "string" && Object.hasOwn(TABLE, name);
const doTable = (s: Table, c: TableCommand, ctx: Ctx): Answer => tableSpec(c.do).run(s, c, ctx);

// Setting out on an endless run is still read as it was once sent, `{ do: "endless", way }`.
export function readCommand(v: unknown): RaidCommand | null {
  if (!isRecord(v)) return null;
  if (v.do === "endless") return readStart({ course: v.way });
  return isTableDo(v.do) ? tableSpec(v.do).read(v) : readAimed(v);
}

function dress(s: Table, c: TableCommandOf<"look" | "buyLook">): Answer {
  const spec = LOOKS[c.kind].find((l) => l.id === c.look);
  if (!spec) return no("no_such_look");
  if (c.do === "look") {
    if (!wear(s.looks, c.kind, c.look)) return no("not_owned");
    return { state: s, notes: [{ t: "look", kind: c.kind, id: wornOf(s.looks, c.kind) }] };
  }
  if (owns(s.looks, c.kind, spec.id)) return no("owned");
  s.looks.owned.push(spec.id);
  wear(s.looks, c.kind, spec.id);
  return {
    state: s,
    notes: [{ t: "look", kind: c.kind, id: spec.id }],
    leaf: [{ amount: spec.leaf, reason: `Raid table look: ${spec.name}`, key: `look:${spec.id}`, for: spec.for }],
  };
}

export function predict(
  view: TableView,
  c: RaidCommand,
): { view: TableView; notes: RaidNote[] } | { refused: string } | null {
  if (!isPredicted(c)) return null;
  const slot = aimedAt(c);
  const held = view.held[slot];
  if (!held) return { refused: "no_run" };
  const run = structuredClone(held);
  run.era = view.era;
  const done = plan(run, c);
  if (!done) return null;
  if (!done.ok) return { refused: done.code };
  return { view: { ...view, held: { ...view.held, [slot]: run } }, notes: done.notes };
}

export function planCommands(view: TableView, habit: Habit, slot: Slot = "main"): RaidCommand[] {
  const held = view.held[slot];
  if (held?.stage.phase !== "plan") return [];
  const run = structuredClone(held);
  const out: Aimed[] = [];
  const hands: Hands<RunView> = (r, c) => {
    const done = plan(r, c);
    if (done?.ok || (!done && (c.do === "choose" || c.do === "whetstone")))
      out.push(slot === "main" ? c : { ...c, slot });
    return done ?? refusal(c.do === "choose" ? "nothing_to_choose" : "not_enough_acorns");
  };
  planWith(run, habit, hands, { rng: mix(view.begun[slot], 9000 + roomsFought(run)) });
  return out;
}

export { decodeTable, encodeTable, TABLE_VERSION } from "./keep.ts";

// A run moves into the era only when it next moves (`play`).
function advance(state: Table, ctx: Pick<Ctx, "awards" | "now">): Table {
  const won = ctx.awards
    .map((award) => award.replace(/^pull:look:/, ""))
    .filter((id): id is LookId => isBoughtLook(id) && !state.looks.owned.includes(id));
  const era = eraAt(ctx.now);
  if (won.length === 0 && era === state.era) return state;
  return { ...state, era, looks: { ...state.looks, owned: [...state.looks.owned, ...won] } };
}

export const newTable = (ctx: Pick<Ctx, "seed" | "now">): Table => ({
  rng: mix(ctx.seed >>> 0, 0x7ab1e),
  era: eraAt(ctx.now),
  begun: { main: 0, endless: 0 },
  held: { main: null, endless: null },
  almanac: newAlmanac(),
  trail: 0,
  looks: newLooks(),
  week: readWeek(undefined),
  apart: noApart(),
});

const trophies = (almanac: Almanac): string[] => [...beatenBosses(almanac)].map((boss) => `trophy-${boss}`);

export const RAID: Game<Table, RaidCommand, TableView, RaidNote> = {
  id: "raid",
  create: newTable,
  advance,
  apply: applyCommand,
  meets,
  view: tableView,
  decode: decodeTable,
  encode: encodeTable,
  command: readCommand,
  standing: ({ almanac }) => {
    const carved = trophies(almanac);
    return { score: carved.length, also: { runs: almanac.runs, room: Math.max(0, ...almanac.best) }, counts: carved };
  },
  awards: (state) => trophies(state.almanac),
  postcard,
};
