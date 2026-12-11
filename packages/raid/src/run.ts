// `beginFight` locks both boards, draws the fight's seed from the run's stream and works the fight out to its end there and then; the run keeps how it came out, and the takings are paid from that, so the result never depends on what the screen did.
import { draw32, type Met, mix, pick } from "@sequoia-leaf/core";

import { chairsOn, overfills } from "./chairs.ts";
import { type BoonId, boonIn, boonNumber, boonOr, FIGHT_BOONS, giftOf, giftsTrait } from "./content/boons.ts";
import { type Catalog, catalogAt, catalogOf, type Era } from "./content/catalog.ts";
import { type BossId, type FigureId, figureIn, type Stars, traitsOf } from "./content/figures.ts";
import { drawnComponents, type FinishedId, type ItemId } from "./content/items.ts";
import { holdItem } from "./content/recipes.ts";
import { ECONOMY, MAX_LEVEL, mostResolve, type RoomKind, sellPrice } from "./content/rooms.ts";
import { topStep, type TraitId, traitNumber } from "./content/traits.ts";
import { drawOffer, starters } from "./draws.ts";
import { lastRoom } from "./endless.ts";
import type { Fed } from "./feed.ts";
import { resolveFight } from "./fight/engine.ts";
import { afterRoom } from "./fight/hooks.ts";
import type { FightResult, FightSetup, FightSummary } from "./fight/types.ts";
import { across, foeOf } from "./foe.ts";
import { resolveLost } from "./health.ts";
import { COLS, SEATS } from "./hex.ts";
import { handOver, takeMade } from "./made.ts";
import { placedOf } from "./own.ts";
import { type Party, type TraitState, traitStates, traitSteps } from "./party.ts";
import { newPiece, type Piece } from "./piece.ts";
import { counted, countOn, type Rack, type RackNote, withAll } from "./racks.ts";
import { keepRoom, noRooms, type RoomRecord, type RoomTotals, totalsOf } from "./record.ts";
import { componentOptions, type ComponentPick, type Pickable, roomPicks } from "./rewards.ts";
import { closedNow, roomOf, type RoomRun, setupRules } from "./room.ts";
import { courseOf, onTrail, onTrailThere, slotOf, trailOf, type Way } from "./way.ts";
import { enterRoom, ruleOptions, rulePicks, takeRule } from "./wilds.ts";
import type { Wing } from "./wing.ts";

export { newPiece, type Piece } from "./piece.ts";

export interface Spot {
  on: "board" | "bench";
  at: number;
}
export type Choice =
  | { kind: "starter"; options: FigureId[] }
  | ComponentPick
  | { kind: "boon"; options: BoonId[]; redraws: number }
  | { kind: "rule"; options: Wing["rule"][] };
export type Ending = "won" | "lost" | "left";
export type Stage =
  { phase: "plan"; picks: Choice[] } | { phase: "fight"; fight: Fought } | { phase: "over"; ending: Ending };
export type Phase = Stage["phase"];
export type { RoomRecord, RoomTotals } from "./record.ts";
export interface Run {
  // The bot's own habits are drawn from it; the run's draws never are.
  seed: number;
  rng: number;
  era: Era;
  way: Way;
  versus: boolean;
  room: number;
  stage: Stage;
  resolve: number;
  acorns: number;
  streak: number;
  level: number;
  xp: number;
  board: (Piece | null)[];
  bench: (Piece | null)[];
  rack: Rack;
  stall: (FigureId | null)[];
  held: boolean;
  rustles: number;
  bought: number;
  boons: BoonId[];
  foe: Party;
  record: RoomRecord[];
  before: RoomTotals;
  nextId: number;
  last: FightSetup | null;
  wing: Wing | null;
  // Endless runs only: while true, rooms give no components or tools (`stopItems`).
  noItems?: boolean;
  seen: {
    fielded: FigureId[];
    threeStars: FigureId[];
    forged: FinishedId[];
    topped: TraitId[];
  };
}

export type RunView = Omit<Run, "seed" | "rng">;

export const picksOf = (run: Pick<Run, "stage">): readonly Choice[] =>
  run.stage.phase === "plan" ? run.stage.picks : [];
export const foughtOf = ({ stage }: Pick<Run, "stage">): Fought | null =>
  stage.phase === "fight" ? stage.fight : null;
export const endingOf = ({ stage }: Pick<Run, "stage">): Ending | null =>
  stage.phase === "over" ? stage.ending : null;

export interface Fought {
  setup: FightSetup;
  outcome: FightSummary;
}

export function playsAsKept({ setup, outcome }: Fought): boolean {
  const here = resolveFight(setup);
  return (
    here.result === outcome.result &&
    here.ticks === outcome.ticks &&
    here.standing[0] === outcome.standing[0] &&
    here.standing[1] === outcome.standing[1]
  );
}

export type AcornsWhy = "room" | "win" | "interest" | "gnomes" | "streak" | "windfall";
export type ItemsWhy = "basket" | "charm" | "crafter";
export const ITEMS_WHYS: readonly ItemsWhy[] = ["basket", "charm", "crafter"];
export const ACORNS_WHYS: readonly AcornsWhy[] = ["room", "win", "interest", "gnomes", "streak", "windfall"];

export type Note =
  | { t: "starter"; kind: FigureId; piece: number; to: Spot }
  | { t: "component"; item: Pickable }
  | { t: "boon"; boon: BoonId }
  | { t: "redrawn"; options: BoonId[] }
  | { t: "bought"; kind: FigureId; piece: number; offer: number; cost: number; to: Spot | null }
  | {
      t: "merged";
      kind: FigureId;
      stars: Stars;
      piece: number;
      at: Spot;
      gone: number[];
      items: ItemId[];
      spilled: ItemId[];
    }
  | { t: "sold"; kind: FigureId; stars: Stars; piece: number; from: Spot; acorns: number; items: ItemId[] }
  | { t: "moved"; piece: number; from: Spot; to: Spot; swapped: number | null }
  | { t: "shifted"; piece: number; from: number; to: Spot }
  | { t: "rustled"; cost: number; stall: (FigureId | null)[] }
  | { t: "held"; on: boolean }
  | { t: "xp"; gained: number; cost: number }
  | { t: "level"; level: number }
  | { t: "gave"; item: ItemId; piece: number; forged: ItemId | null; holds: ItemId[] }
  | { t: "made"; item: ItemId }
  | { t: "acorns"; why: AcornsWhy; amount: number }
  | { t: "items"; why: ItemsWhy; items: ItemId[] }
  | RackNote
  | { t: "resolve"; change: number; left: number }
  | { t: "fight"; room: number; seed: number; setup: FightSetup; outcome: FightSummary }
  | { t: "result"; room: number; result: FightResult; standing: [number, number] }
  | Fed
  | { t: "choice"; kind: Choice["kind"] }
  | { t: "room"; room: number; kind: RoomKind; who: string; title: string }
  | { t: "over"; won: boolean };

export const REFUSALS = {
  raid_over: "The raid is over.",
  fighting: "The figures are busy fighting.",
  pick_starter: "Pick who sets out with you first.",
  pick_boon: "Pick a boon first.",
  pick_component: "Pick a component first.",
  pick_rule: "Pick a rule first.",
  nothing_to_choose: "There is nothing to choose.",
  not_one_of_three: "That is not one of the three.",
  not_on_offer: "That is not on offer.",
  no_boons: "There are no boons on offer.",
  redrawn: "You have already asked for others.",
  stall_empty: "That place on the stall is empty.",
  not_enough_acorns: "Not enough acorns.",
  bench_full: "The bench is full.",
  nobody_there: "Nobody is there.",
  last_figure: "Somebody has to go on the raid.",
  no_such_place: "There is no such place.",
  closed_hex: "That hex is closed.",
  already_there: "It is already there.",
  field_full: "You can field no more figures for now.",
  top_level: "There is no level above this one.",
  no_such_item: "There is no such item.",
  hands_full: "It is holding all it can.",
  already_kin: "It is of that origin already.",
  two_components: "It takes two components.",
  boon_held: "You have that boon already.",
  board_empty: "Put somebody on the board first.",
  too_many_fielded: "There are more on the board than you can field.",
  no_fight: "There has been no fight yet.",
  no_such_room: "There is no such room.",
  not_from_bench: "Greg only eats from the bench.",
  not_greg: "Only Greg eats.",
  greg_on_greg: "Greg does not eat Greg.",
  greg_full: "Greg is full.",
  holds_nothing: "It holds nothing.",
  only_emblems: "It holds no component or finished item.",
  not_endless: "Only an endless run can stop items.",
} as const;
export type Why = keyof typeof REFUSALS;

export type Refused = { ok: false; code: Why; why: string };
export type Done = { ok: true; notes: Note[] } | Refused;
export type Begun = { ok: true; notes: Note[]; setup: FightSetup } | Refused;
export type Taken = { ok: true; notes: Note[]; fight: FightSummary } | Refused;

export function whyText(code: Why, cap?: number): string {
  if (code === "field_full" && cap !== undefined) return `You can field ${cap} figure${cap === 1 ? "" : "s"} for now.`;
  return REFUSALS[code];
}
export const refusal = (code: Why, cap?: number): Refused => ({ ok: false, code, why: whyText(code, cap) });
const no = refusal;
const yes = (notes: Note[]): Done => ({ ok: true, notes });

export const pieces = (run: Pick<Run, "board" | "bench">): Piece[] =>
  [...run.board, ...run.bench].filter((p) => p !== null);
export const fielded = (run: Pick<Run, "board">): number => run.board.reduce((n, p) => n + (p ? 1 : 0), 0);
export const fieldCap = (run: RoomRun): number => roomOf(run).chairs;
export function pieceAt(run: RunView, spot: Spot): Piece | null | undefined {
  if (!Number.isInteger(spot.at)) return undefined;
  return spot.on === "board" ? run.board[spot.at] : run.bench[spot.at];
}
const put = (run: RunView, at: Spot, who: Piece | null) => ((at.on === "board" ? run.board : run.bench)[at.at] = who);
export function spotOf(run: Pick<Run, "board" | "bench">, piece: number): Spot | null {
  const seat = run.board.findIndex((p) => p?.id === piece);
  if (seat >= 0) return { on: "board", at: seat };
  const slot = run.bench.findIndex((p) => p?.id === piece);
  return slot >= 0 ? { on: "bench", at: slot } : null;
}
export const xpToNext = (run: Pick<Run, "level" | "xp">): number =>
  run.level >= MAX_LEVEL ? 0 : (ECONOMY.levelXp[run.level - 1] ?? 0) - run.xp;
export const interestCap = (run: Pick<Run, "boons" | "era">): number =>
  boonOr(catalogOf(run), run.boons, "deeppockets", "cap", ECONOMY.interestMost);
export const interestNow = (run: Pick<Run, "boons" | "acorns" | "era">): number => {
  const per = boonOr(catalogOf(run), run.boons, "deeppockets", "per", ECONOMY.interestPer);
  return Math.min(interestCap(run), Math.floor(run.acorns / per));
};
export function nextStreak(streak: number, result: FightResult): number {
  if (result === "win") return streak > 0 ? streak + 1 : 1;
  if (result === "loss") return streak < 0 ? streak - 1 : -1;
  return 0;
}
export function streakPay(streak: number): number {
  const table = ECONOMY.streakAcorns;
  return table[Math.min(Math.abs(streak), table.length - 1)] ?? 0;
}
export function priceOf(run: Pick<Run, "stall" | "boons" | "bought" | "era">, offer: number): number {
  const kind = run.stall[offer];
  if (!kind) return 0;
  const off = run.bought === 0 ? boonOr(catalogOf(run), run.boons, "haggler", "off", 0) : 0;
  return Math.max(0, figureIn(catalogOf(run), kind).tier - off);
}
export const sellValue = (cat: Catalog, piece: Piece): number => sellPrice(figureIn(cat, piece.kind).tier, piece.stars);
export const rustleCost = (run: Pick<Run, "rustles">): number => (run.rustles > 0 ? 0 : ECONOMY.rustle);
export function partyOf(run: Pick<Run, "board" | "boons" | "way">): Party {
  return {
    who: "You",
    title: "",
    figures: run.board.flatMap((p, seat) => (p ? [placedOf(run, p, seat)] : [])),
    boons: run.boons.filter((b) => FIGHT_BOONS.includes(b)),
    might: 100,
  };
}
export const traitsNow = (run: Pick<Run, "board" | "era">): TraitState[] =>
  traitStates(catalogOf(run), pieces({ board: run.board, bench: [] }));

export const stallSize = (run: Pick<Run, "boons" | "era">): number =>
  boonOr(catalogOf(run), run.boons, "widestall", "offers", ECONOMY.stall);
function restock(run: Run): void {
  run.stall = Array.from({ length: stallSize(run) }, () => drawOffer(run));
}

export function boonOptions(run: Run, not: readonly BoonId[], cat = catalogOf(run)): BoonId[] {
  const owned = new Set(pieces(run).flatMap((p) => traitsOf(cat, p.kind)));
  const owns = (trait: TraitId | undefined): boolean => trait === undefined || owned.has(trait);
  const fits = (id: BoonId) => !run.boons.includes(id) && owns(giftsTrait(cat, id));
  const all = cat.ids.boons.filter(fits);
  const fresh = all.filter((id) => !not.includes(id));
  const left = fresh.length >= ECONOMY.boonOptions ? fresh : all;
  const out: BoonId[] = [];
  let charm = false;
  while (out.length < ECONOMY.boonOptions) {
    const pool = left.filter((id) => !out.includes(id) && !(charm && boonIn(cat, id).sort === "charm"));
    if (pool.length === 0) break;
    const id = pick(run, pool);
    out.push(id);
    if (boonIn(cat, id).sort === "charm") charm = true;
  }
  return out;
}
export function remember<T>(list: T[], v: T): void {
  if (!list.includes(v)) list.push(v);
}

export interface RunOptions {
  era: Era;
  way?: Way;
  versus?: boolean;
}
export function startRun(seed: number, options: RunOptions): Run {
  const way = onTrailThere(options.way ?? onTrail(0));
  const run: Run = {
    seed: seed >>> 0,
    rng: mix(seed >>> 0, 1),
    era: options.era,
    way,
    versus: options.versus ?? false,
    room: 0,
    stage: { phase: "plan", picks: [] },
    resolve: mostResolve(options.versus ?? false),
    acorns: ECONOMY.startAcorns,
    streak: 0,
    level: 1,
    xp: 0,
    board: Array.from({ length: SEATS }, () => null),
    bench: Array.from({ length: ECONOMY.bench }, () => null),
    rack: {},
    stall: [],
    held: false,
    rustles: ECONOMY.freeRustles,
    bought: 0,
    boons: [],
    foe: { who: "", title: "", figures: [], boons: [], might: 100 },
    record: [],
    before: noRooms(),
    nextId: 1,
    last: null,
    wing: null,
    ...(slotOf(way) === "endless" && { noItems: false }),
    seen: { fielded: [], threeStars: [], forged: [], topped: [] },
  };
  run.stage = {
    phase: "plan",
    picks: [{ kind: "starter", options: starters(run) }],
  };
  restock(run);
  run.foe = foeOf(run, draw32(run));
  return run;
}

export function layOutAfresh(run: Run, seed: number): void {
  run.seed = seed >>> 0;
  run.rng = mix(run.seed, 1);
  run.last = null;
  run.held = false;
  run.bought = 0;
  run.rustles = ECONOMY.freeRustles + boonOr(catalogOf(run), run.boons, "regular", "rustles", 0);
  const picks = picksOf(run).map((choice): Choice => {
    if (choice.kind === "starter") return { kind: "starter", options: starters(run) };
    if (choice.kind === "component") {
      const count = Math.min(ECONOMY.componentsWon, Math.max(ECONOMY.componentsLost, choice.options.length));
      return { kind: "component", options: componentOptions(run, count) };
    }
    if (choice.kind === "rule") return { kind: "rule", options: ruleOptions(run, null) };
    return { kind: "boon", options: boonOptions(run, []), redraws: Math.min(choice.redraws, ECONOMY.boonRedraws) };
  });
  run.stage = { phase: "plan", picks };
  restock(run);
  run.foe = foeOf(run, draw32(run));
}

export function notPlanning({ stage }: Pick<Run, "stage">): Why | null {
  if (stage.phase === "over") return "raid_over";
  if (stage.phase === "fight") return "fighting";
  const up = stage.picks[0];
  return up ? `pick_${up.kind}` : null;
}

export function choose(run: Run, option: number): Done {
  const { stage } = run;
  if (stage.phase === "over") return no("raid_over");
  const choice = picksOf(run)[0];
  if (stage.phase !== "plan" || !choice) return no("nothing_to_choose");
  const notes: Note[] = [];
  if (choice.kind === "starter") {
    const kind = choice.options[option];
    if (kind === undefined) return no("not_one_of_three");
    const piece = newPiece(run, kind);
    const seat = Math.floor(COLS / 2);
    run.board[seat] = piece;
    notes.push({ t: "starter", kind, piece: piece.id, to: { on: "board", at: seat } });
  } else if (choice.kind === "component") {
    const item = choice.options[option];
    if (item === undefined) return no("not_on_offer");
    run.rack = counted(run.rack, item, 1);
    notes.push({ t: "component", item });
  } else if (choice.kind === "rule") {
    const rule = choice.options[option];
    if (rule === undefined) return no("not_on_offer");
    notes.push(...takeRule(run, rule));
  } else {
    const boon = choice.options[option];
    if (boon === undefined) return no("not_on_offer");
    run.boons.push(boon);
    notes.push({ t: "boon", boon });
    const cat = catalogOf(run);
    if (boon === "windfall") {
      const amount = boonNumber(cat, boon, "acorns");
      run.acorns += amount;
      notes.push({ t: "acorns", why: "windfall", amount });
    } else if (boon === "basket") {
      const items = Array.from({ length: boonNumber(cat, boon, "components") }, () => pick(run, drawnComponents(cat)));
      run.rack = withAll(run.rack, items);
      notes.push({ t: "items", why: "basket", items });
    } else if (boon === "blanket") {
      const back = Math.min(boonNumber(cat, boon, "now"), mostResolve(run.versus) - run.resolve);
      run.resolve += back;
      notes.push({ t: "resolve", change: back, left: run.resolve });
    } else if (boon === "widestall") {
      while (run.stall.length < stallSize(run)) run.stall.push(drawOffer(run));
    } else if (boon === "regular") {
      run.rustles += boonNumber(cat, boon, "rustles");
    } else if (boonIn(cat, boon).gives) {
      run.rack = withAll(run.rack, giftOf(cat, boon));
      notes.push({ t: "items", why: "charm", items: giftOf(cat, boon) });
    }
  }
  stage.picks.shift();
  const next = stage.picks[0];
  if (next) notes.push({ t: "choice", kind: next.kind });
  return yes(notes);
}
export function redraw(run: Run): Done {
  if (run.stage.phase === "over") return no("raid_over");
  const choice = picksOf(run)[0];
  if (choice?.kind !== "boon") return no("no_boons");
  if (choice.redraws <= 0) return no("redrawn");
  choice.redraws--;
  choice.options = boonOptions(run, choice.options);
  return yes([{ t: "redrawn", options: choice.options.slice() }]);
}

export function merge(run: RunView, loose: Piece | null, notes: Note[]): void {
  let spare = loose;
  for (;;) {
    const groups = new Map<string, Piece[]>();
    const all = pieces(run);
    if (spare) all.push(spare);
    let trio: Piece[] | undefined;
    for (const p of all) {
      if (p.stars >= 3) continue;
      const key = `${p.kind}:${p.stars}`;
      const group = groups.get(key) ?? [];
      group.push(p);
      groups.set(key, group);
      if (group.length >= 3) {
        trio = group;
        break;
      }
    }
    const [keep, a, b] = trio ?? [];
    if (!keep || !a || !b) return;
    const at = spotOf(run, keep.id);
    if (!at) return;
    const spilled: ItemId[] = [];
    for (const gone of [a, b]) {
      const from = spotOf(run, gone.id);
      if (from?.on === "board") run.board[from.at] = null;
      else if (from) run.bench[from.at] = null;
      else spare = null;
      for (const item of gone.items) if (!handOver(run, keep, item, notes)) spilled.push(item);
      keep.fed = Math.min(traitNumber(catalogOf(run), "greg", "most", 1), keep.fed + gone.fed);
      keep.fights = Math.max(keep.fights, gone.fights);
    }
    keep.stars = keep.stars === 1 ? 2 : 3;
    run.rack = withAll(run.rack, spilled);
    if (keep.stars === 3) remember(run.seen.threeStars, keep.kind);
    notes.push({
      t: "merged",
      kind: keep.kind,
      stars: keep.stars,
      piece: keep.id,
      at,
      gone: [a.id, b.id],
      items: keep.items.slice(),
      spilled,
    });
  }
}

export function buy(run: RunView, offerAt: number): Done {
  const stop = notPlanning(run);
  if (stop) return no(stop);
  const kind = run.stall[offerAt];
  if (!kind) return no("stall_empty");
  // What is on the stall is bought as it was drawn: an offer of a figure retired from normal mode stays after the run sells its last copy, as drawn stock stays across a change of era.
  const cost = priceOf(run, offerAt);
  if (run.acorns < cost) return no("not_enough_acorns");
  const slot = run.bench.indexOf(null);
  const twins = pieces(run).filter((p) => p.kind === kind && p.stars === 1).length;
  if (slot < 0 && twins < 2) return no("bench_full");
  run.acorns -= cost;
  run.stall[offerAt] = null;
  run.bought++;
  const piece = newPiece(run, kind);
  if (slot >= 0) run.bench[slot] = piece;
  const notes: Note[] = [
    { t: "bought", kind, piece: piece.id, offer: offerAt, cost, to: slot >= 0 ? { on: "bench", at: slot } : null },
  ];
  merge(run, slot >= 0 ? null : piece, notes);
  return yes(notes);
}
export function sell(run: RunView, from: Spot): Done {
  const stop = notPlanning(run);
  if (stop) return no(stop);
  const piece = pieceAt(run, from);
  if (!piece) return no("nobody_there");
  if (pieces(run).length <= 1) return no("last_figure");
  const acorns = sellValue(catalogOf(run), piece);
  run.acorns += acorns;
  run.rack = withAll(run.rack, piece.items);
  put(run, from, null);
  return yes([
    { t: "sold", kind: piece.kind, stars: piece.stars, piece: piece.id, from, acorns, items: piece.items.slice() },
  ]);
}
export function move(run: RunView, from: Spot, to: Spot): Done {
  const stop = notPlanning(run);
  if (stop) return no(stop);
  const piece = pieceAt(run, from);
  const there = pieceAt(run, to);
  if (piece === undefined || there === undefined) return no("no_such_place");
  if (!piece) return no("nobody_there");
  if (from.on === to.on && from.at === to.at) return no("already_there");
  if (to.on === "board" && closedNow(run).has(to.at)) return no("closed_hex");
  if (to.on === "board" && from.on === "bench" && overfills(run, piece, there)) {
    return no("field_full", fieldCap(run));
  }
  put(run, to, piece);
  put(run, from, there);
  return yes([{ t: "moved", piece: piece.id, from, to, swapped: there?.id ?? null }]);
}
export function toBench(run: RunView, seat: number): Done {
  const stop = notPlanning(run);
  if (stop) return no(stop);
  if (!run.board[seat]) return no("nobody_there");
  const slot = run.bench.indexOf(null);
  if (slot < 0) return no("bench_full");
  return move(run, { on: "board", at: seat }, { on: "bench", at: slot });
}
export function rustle(run: Run): Done {
  const stop = notPlanning(run);
  if (stop) return no(stop);
  const cost = rustleCost(run);
  if (run.acorns < cost) return no("not_enough_acorns");
  if (cost === 0) run.rustles--;
  run.acorns -= cost;
  run.held = false;
  restock(run);
  return yes([{ t: "rustled", cost, stall: run.stall.slice() }]);
}
export function hold(run: RunView, on: boolean = !run.held): Done {
  const stop = notPlanning(run);
  if (stop) return no(stop);
  run.held = on;
  return yes([{ t: "held", on }]);
}
// Takes hold at once: a component or tool still waiting to be picked goes, and the next room offers none.
export function stopItems(run: RunView, on: boolean): Done {
  if (run.stage.phase === "over") return no("raid_over");
  if (slotOf(run.way) !== "endless") return no("not_endless");
  run.noItems = on;
  if (on && run.stage.phase === "plan") run.stage.picks = run.stage.picks.filter((c) => c.kind !== "component");
  return yes([]);
}
export function gainXp(run: RunView, amount: number, notes: Note[]): void {
  if (run.level >= MAX_LEVEL) return;
  run.xp += amount;
  for (;;) {
    const need = ECONOMY.levelXp[run.level - 1];
    if (need === undefined || run.xp < need) break;
    run.xp -= need;
    run.level++;
    notes.push({ t: "level", level: run.level });
  }
  if (run.level >= MAX_LEVEL) run.xp = 0;
}
export function buyXp(run: RunView): Done {
  const stop = notPlanning(run);
  if (stop) return no(stop);
  if (run.level >= MAX_LEVEL) return no("top_level");
  if (run.acorns < ECONOMY.xpCost) return no("not_enough_acorns");
  run.acorns -= ECONOMY.xpCost;
  const notes: Note[] = [{ t: "xp", gained: ECONOMY.xpBought, cost: ECONOMY.xpCost }];
  gainXp(run, ECONOMY.xpBought, notes);
  return yes(notes);
}
export function giveItem(run: RunView, item: ItemId, to: Spot): Done {
  const stop = notPlanning(run);
  if (stop) return no(stop);
  if (countOn(run.rack, item) === 0) return no("no_such_item");
  const piece = pieceAt(run, to);
  if (!piece) return no("nobody_there");
  const got = holdItem(catalogOf(run), piece, item);
  if ("refused" in got) return no(got.refused);
  const made = takeMade(run, got.made);
  if (!made) return no("boon_held");
  piece.items = got.held;
  run.rack = counted(run.rack, item, -1);
  return yes([{ t: "gave", item, piece: piece.id, forged: got.forged, holds: piece.items.slice() }, ...made]);
}

export function beginFight(run: Run): Begun {
  const stop = notPlanning(run);
  if (stop) return no(stop);
  if (fielded(run) === 0) return no("board_empty");
  if (chairsOn(run) > fieldCap(run)) return no("too_many_fielded");
  for (const p of run.board) if (p) remember(run.seen.fielded, p.kind);
  for (const t of traitsNow(run)) if (t.step >= topStep(catalogOf(run), t.trait)) remember(run.seen.topped, t.trait);
  const sides: FightSetup["sides"] = [partyOf(run), structuredClone(run.foe)];
  const setup: FightSetup = { seed: draw32(run), era: run.era, sides, ...setupRules(roomOf(run)) };
  const outcome = resolveFight(setup);
  run.stage = { phase: "fight", fight: { setup, outcome } };
  return { ok: true, notes: [{ t: "fight", room: run.room, seed: setup.seed, setup, outcome }], setup };
}

export function takenTo(run: RunView, more?: boolean): number | null {
  const fight = foughtOf(run);
  if (!fight || run.room > lastRoom(run)) return null;
  const won = !more && fight.outcome.result === "win" && run.room >= lastRoom(run);
  if (won || run.resolve - resolveLost(run, fight.outcome) <= 0) return null;
  return Math.min(run.room + 1, lastRoom(run));
}

export function takeTakings(run: Run, met?: Met, more?: boolean): Taken {
  const { stage } = run;
  if (stage.phase !== "fight") return no(stage.phase === "over" ? "raid_over" : "no_fight");
  const { setup, outcome: fight } = stage.fight;
  if (run.room > lastRoom(run)) return no("no_such_room");
  const room = roomOf(run);
  const to = takenTo(run, more);
  const cost = resolveLost(run, fight);
  const won = fight.result === "win";
  const last = run.room >= lastRoom(run);
  const notes: Note[] = [{ t: "result", room: run.room, result: fight.result, standing: fight.standing }];
  keepRoom(run, { room: run.room, kind: room.kind, ...across(run.foe, fight) });
  run.streak = nextStreak(run.streak, fight.result);
  run.last = setup;

  if (!won) {
    run.resolve = Math.max(0, run.resolve - cost);
    notes.push({ t: "resolve", change: -cost, left: run.resolve });
  }
  if (to === null) {
    run.stage = { phase: "over", ending: won && last ? "won" : "lost" };
    notes.push({ t: "over", won: won && last });
    return { ok: true, notes, fight };
  }

  // Everything the fight earns is by the catalogue of the era it was locked in, never the clock's.
  const cat = catalogAt(setup.era);
  const paid: [AcornsWhy, number][] = [
    ["room", ECONOMY.roomAcorns],
    ["win", won ? ECONOMY.winAcorns : 0],
    ["streak", streakPay(run.streak)],
    ["interest", interestNow(run)],
  ];
  for (const [why, amount] of paid) {
    if (amount <= 0) continue;
    notes.push({ t: "acorns", why, amount });
    run.acorns += amount;
  }
  notes.push(...afterRoom(run, stage.fight, traitSteps(cat, partyOf(run))));
  const xp = boonOr(cat, run.boons, "quickstudy", "xp", ECONOMY.xpRoom);
  notes.push({ t: "xp", gained: xp, cost: 0 });
  gainXp(run, xp, notes);

  const rules = rulePicks(run, run.room);
  // Drawn with the switch on too, so the run's dice, and with them its foes and fights, are the same either way.
  const items = roomPicks(run, room, won, cat);
  const picks: Choice[] = [...rules, ...(run.noItems ? [] : items)];
  if (room.picks.boon) picks.push({ kind: "boon", options: boonOptions(run, [], cat), redraws: ECONOMY.boonRedraws });

  run.room = to;
  run.stage = { phase: "plan", picks };
  run.bought = 0;
  run.rustles = ECONOMY.freeRustles + boonOr(cat, run.boons, "regular", "rustles", 0);
  if (run.held) run.held = false;
  else restock(run);
  notes.push(...enterRoom(run, draw32(run), met));
  notes.push({ t: "room", room: run.room, kind: roomOf(run).kind, who: run.foe.who, title: run.foe.title });
  if (picks[0]) notes.push({ t: "choice", kind: picks[0].kind });
  return { ok: true, notes, fight };
}

export function abandon(run: RunView): Done {
  if (run.stage.phase === "over") return no("raid_over");
  run.stage = { phase: "over", ending: "left" };
  return yes([{ t: "over", won: false }]);
}

export interface RunSummary {
  trail: number;
  ending: Ending | null;
  cleared: number;
  reached: number;
  bosses: BossId[];
  fielded: FigureId[];
  threeStars: FigureId[];
  forged: FinishedId[];
  topped: TraitId[];
}
export function summariseRun(run: RunView): RunSummary {
  const { paysThrough } = courseOf(run.way);
  const rooms = totalsOf(run);
  return {
    trail: trailOf(run.way),
    ending: endingOf(run),
    cleared: rooms.cleared.length,
    reached: Math.min(paysThrough, Math.max(run.room + 1, rooms.furthest)),
    bosses: rooms.bosses.slice(),
    fielded: run.seen.fielded.slice(),
    threeStars: run.seen.threeStars.slice(),
    forged: run.seen.forged.slice(),
    topped: run.seen.topped.slice(),
  };
}
