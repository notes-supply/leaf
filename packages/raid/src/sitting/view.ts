// Never a stream, never a pick drawn and not yet offered, and of another seat's board only what it locked last.
import { isPredicted, plan } from "../command.ts";
import type { BoonId } from "../content/boons.ts";
import { catalogOf } from "../content/catalog.ts";
import type { Era } from "../content/releases.ts";
import type { RoomKind } from "../content/rooms.ts";
import type { FightSetup } from "../fight/types.ts";
import { runView } from "../game.ts";
import type { Party } from "../party.ts";
import type { Rack } from "../racks.ts";
import { foughtOf, type Note, type Piece, type RunView } from "../run.ts";
import { cannotTake, join } from "./carousel.ts";
import type { SittingCommand } from "./commands.ts";
import { facing, kindOf, marked, nameOf, notNow, notPlanning, type Sitting, type Stage, type Who } from "./sitting.ts";

export interface SeatTable {
  board: (Piece | null)[];
  bench: (Piece | null)[];
  rack: Rack;
  acorns: number;
  level: number;
  xp: number;
  boons: BoonId[];
}

export interface SeatView {
  who: Who;
  name: string;
  resolve: number;
  level: number;
  streak: number;
  place: number | null;
  faces: number | null;
  board: Party;
  fight: FightSetup | null;
  table: SeatTable;
}

export interface SittingView {
  era: Era;
  by: string;
  stage: Stage;
  room: number;
  kind: RoomKind;
  seats: SeatView[];
  you: number | null;
  run: RunView | null;
}

const tableOf = (run: Pick<RunView, "board" | "bench" | "rack" | "acorns" | "level" | "xp" | "boons">): SeatTable => ({
  board: run.board,
  bench: run.bench,
  rack: run.rack,
  acorns: run.acorns,
  level: run.level,
  xp: run.xp,
  boons: run.boons,
});

function withRun(view: SittingView, run: RunView): SittingView {
  const seats = view.seats.map((seat, i) =>
    i === view.you ? { ...seat, level: run.level, table: tableOf(run) } : seat,
  );
  return { ...view, seats, run };
}

export function sittingView(t: Sitting, viewer: string | null): SittingView {
  const you = t.seats.findIndex((seat) => seat.who.is === "member" && seat.who.id === viewer);
  const mine = t.seats[you];
  const fights = t.stage.at === "fight";
  const paired = (fights || t.stage.at === "plan") && kindOf(t.room) === "spar";
  return {
    era: t.era,
    by: t.by,
    stage: t.stage,
    room: t.room,
    kind: kindOf(t.room),
    seats: t.seats.map(({ who, run, place, shown }, i) => ({
      who,
      name: nameOf(catalogOf(t), who),
      resolve: run.resolve,
      level: run.level,
      streak: run.streak,
      place,
      faces: paired && place === null ? facing(t, i) : null,
      board: shown,
      fight: fights ? (foughtOf(run)?.setup ?? null) : null,
      table: tableOf(run),
    })),
    you: mine ? you : null,
    run: mine ? runView(mine.run) : null,
  };
}

type Predicted = { view: SittingView; notes: Note[] } | { refused: string };

type Own = Extract<SittingCommand, { do: "pick" | "ready" | "watched" }>;
const isOwn = (c: SittingCommand): c is Own => c.do === "pick" || c.do === "ready" || c.do === "watched";

function ownMove(view: SittingView, c: Own, you: number, run: RunView): Predicted | null {
  const { stage } = view;
  if (stage.at === "carousel" && c.do === "pick") {
    const cannot = cannotTake(stage, you, c.offer);
    const wanted = stage.ring[c.offer];
    if (cannot || !wanted) return { refused: cannot ?? "not_in_ring" };
    const after = structuredClone(run);
    const notes = join(after, wanted.kind, wanted.item);
    const ring = stage.ring.map((offer, i) => (i === c.offer ? { ...offer, by: you } : offer));
    return { view: withRun({ ...view, stage: { ...stage, ring } }, after), notes };
  }
  if (stage.at === "plan" && c.do === "ready")
    return { view: { ...view, stage: { ...stage, ready: marked(stage.ready, you, c.on) } }, notes: [] };
  if (stage.at === "fight")
    return { view: { ...view, stage: { ...stage, done: marked(stage.done, you, true) } }, notes: [] };
  return null;
}

function predictOwn(view: SittingView, c: SittingCommand): Predicted | null {
  if (!isOwn(c)) return null;
  const { stage, you, run } = view;
  const stop = notNow(stage.at, c.do);
  if (stop) return { refused: stop };
  if (c.do !== "pick" && c.room !== view.room) return { refused: "moved_on" };
  if (you === null || !run) return { refused: "not_seated" };
  if (view.seats[you]?.place !== null) return { refused: "out" };
  return ownMove(view, c, you, run);
}

export function predict(view: SittingView, c: SittingCommand): Predicted | null {
  const own = predictOwn(view, c);
  if (own) return own;
  if (!isPredicted(c)) return null;
  const stop = notPlanning(view.stage.at);
  if (stop) return { refused: stop };
  if (!view.run) return { refused: "not_seated" };
  const run = structuredClone(view.run);
  run.era = view.era;
  const done = plan(run, c);
  if (!done) return null;
  if (!done.ok) return { refused: done.code };
  return { view: withRun(view, run), notes: done.notes };
}
