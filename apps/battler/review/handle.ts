import { PEOPLE } from "@sequoia-leaf/figures/people.ts";
import { ask as askLeaf } from "@sequoia-leaf/kit/net.ts";
import { balance } from "@sequoia-leaf/kit/purse.ts";
import {
  catalogAt,
  countOn,
  type EndlessWay,
  HZ,
  isBossId,
  isItemId,
  isRackItem,
  kindsOn,
  LAST_ERA,
  type Looks,
  MEASURES,
  onTrail,
  picksOf,
  pieceAt,
  pieces,
  planCommands,
  type RaidCommand,
  roomAt,
  ROOMS,
  type RunView,
  SENSIBLE,
  type TableView,
  wayOn,
} from "@sequoia-leaf/raid";
import { isUnitKind, specOf } from "@sequoia-leaf/raid/content/figures.ts";
import { COLS } from "@sequoia-leaf/raid/hex.ts";

import { fightEvents, fightState, startFight } from "../src/screen/fightview.ts";
import { carryOn, doSpeed, enterRun, lookBack, setOut, sitDown, startOn, toFront } from "../src/screen/flow.ts";
import { grab, hover, overStall, tapPawn, unpick } from "../src/screen/hand.ts";
import { NUDGES } from "../src/screen/logic.ts";
import { pawns, spotOfPawn, syncPawns } from "../src/screen/pawns.ts";
import { heldOver } from "../src/screen/plates.ts";
import { arrive } from "../src/screen/scene.ts";
import { type Ended, endedIn } from "../src/screen/screen.ts";
import * as stage from "../src/screen/stage.ts";
import {
  again,
  ask,
  changed,
  type Did,
  doNow,
  go,
  leafView,
  playSlot,
  prefsChanged,
  S,
  type Slot,
  tableNow,
  waitingForLeaf,
} from "../src/screen/state.ts";
import { sheetUp } from "../src/screen/ui/fightsheet.ts";
import { type PageId, renderPages, showPage } from "../src/screen/ui/pages.ts";
import { type Box, foldReport, tableBoxes } from "../src/screen/ui/rackfold.ts";
import { redrawTallies, TV } from "../src/screen/ui/tally.ts";

type Jump = "front" | "boon" | "component" | "spar" | "boss" | "lastboss" | "end";

export interface Handle {
  start(seed: number, trail?: number, own?: boolean): Promise<string>;
  endless(way: EndlessWay, room?: number, acorns?: number, own?: boolean): Promise<string>;
  woods(...ops: unknown[]): Promise<void>;
  sit(slot: Slot): string;
  rule(id: string, pick?: boolean): Promise<string>;
  pulled(copies: Record<string, number>): Promise<void>;
  member(n: number | null): Promise<void>;
  fresh(): Promise<void>;
  bot(rooms?: number): Promise<string>;
  plan(): Promise<string>;
  to(where: Jump): Promise<string>;
  arrive(): void;
  fight(): Promise<string>;
  tick(steps: number): string;
  busy(most?: number): string;
  casts(kind: string, most?: number): string;
  watch(ours: string[], theirs: string[], stars?: 1 | 2 | 3, seed?: number): string;
  when(kind: string): number;
  until(step: number): string;
  speed(s: 1 | 2 | 4): void;
  taught(): void;
  hold(on: boolean): void;
  skip(seconds: number): void;
  bench(): number;
  state(): unknown;
  party(): { id: number; kind: string; stars: number; on: string; at: number }[];
  grab(id: number | null, x?: number, y?: number): void;
  tap(id: number): void;
  at(id: number): { x: number; y: number } | null;
  heldAt(id: number, i: number): { x: number; y: number } | null;
  rack(): string[];
  held(): Record<number, string[]>;
  strip(): Promise<void>;
  hover(item: string, id: number): void;
  pair(item: string, other: string): void;
  melting(item: string): void;
  hand(item: string, id: number): string;
  drop(): void;
  page(id: PageId | null): void;
  carry(): string;
  last(): string;
  tally(measure: string, side?: number): string;
  acorns(n: number): Promise<void>;
  give(kind: string, stars?: number): Promise<number>;
  offer(at: number, kind: string): Promise<void>;
  item(id: string): Promise<void>;
  items(counts: Record<string, number>): Promise<void>;
  copy(): RunView | null;
  tableBoxes(): Box[];
  foldReport(): string[];
  redraw(): void;
  dress(looks: Partial<Looks>): void;
  leaf(): TableView | null;
  waiting(): boolean;
  settled(): Promise<string>;
  send(command: RaidCommand): Promise<Did | null>;
}

declare global {
  interface Window {
    raid?: Handle;
  }
}

async function staged(...ops: unknown[]): Promise<number[]> {
  const aimed = ops.map((op) => (typeof op === "object" && op !== null ? Object.assign({ slot: S.slot }, op) : op));
  const answer = await askLeaf("/test/play/raid", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stage: aimed }),
  });
  await again();
  const body = answer.body;
  return typeof body === "object" && body !== null && "made" in body && Array.isArray(body.made)
    ? body.made.filter((n): n is number => typeof n === "number")
    : [];
}

async function settled(tries = 400): Promise<void> {
  if (tries === 0 || !waitingForLeaf()) return;
  await new Promise((resolve) => setTimeout(resolve, 5));
  await settled(tries - 1);
}

async function send(c: RaidCommand): Promise<Did | null> {
  const now = doNow(c);
  if (now) {
    await settled();
    return now;
  }
  return ask(c);
}

async function plan(rounds = 30): Promise<void> {
  const view = leafView();
  if (rounds === 0 || !view) return;
  const commands = planCommands(view, SENSIBLE, S.slot);
  if (commands.length === 0) return;
  for (const c of commands) {
    // oxlint-disable-next-line no-await-in-loop -- in order, each after the one before
    await send(c);
  }
  await plan(rounds - 1);
}

let botEnded: Ended | null = null;
async function take(): Promise<boolean> {
  const did = await ask({ do: "take" });
  if (did?.ok) botEnded = endedIn(did.notes) ?? botEnded;
  return did?.ok === true;
}

async function botRoom(): Promise<boolean> {
  await settled();
  if (S.run?.stage.phase === "fight" && !(await take())) return false;
  if (S.run?.stage.phase !== "plan") return false;
  await plan();
  const begun = await ask({ do: "fight" });
  if (!begun?.ok) return false;
  return take();
}

function settle(): string {
  const ended = botEnded;
  botEnded = null;
  if (ended && !tableNow().run) {
    go({ e: "ended", ended });
    return S.screen.at;
  }
  enterRun();
  const run = S.run;
  if (!run || S.screen.at === "front") return S.screen.at;
  return `room ${run.room + 1}, ${roomAt(run.room)?.kind ?? ""}, ${picksOf(run)[0]?.kind ?? "planning"}`;
}

const there = (run: RunView, where: Jump): boolean =>
  where === "lastboss"
    ? run.room === ROOMS.length - 1
    : where === "boss" || where === "spar"
      ? roomAt(run.room)?.kind === where
      : false;

async function playTo(where: Jump, guard = 60): Promise<void> {
  await settled();
  const run = S.run;
  if (guard === 0 || !run || run.stage.phase === "over") return;
  if (where === "boon" || where === "component") {
    if (picksOf(run)[0]?.kind === where) return;
    if (picksOf(run).some((c) => c.kind === where)) {
      await ask({ do: "choose", option: 0 });
      return playTo(where, guard - 1);
    }
  } else if (where !== "end" && there(run, where)) {
    if (picksOf(run).length > 0) await plan();
    return;
  }
  if (!(await botRoom())) return;
  return playTo(where, guard - 1);
}

async function bot(rooms: number): Promise<void> {
  if (rooms <= 0 || !S.run || S.run.stage.phase === "over") return;
  if (!(await botRoom())) return;
  return bot(rooms - 1);
}

export function openHandle(): void {
  window.raid = {
    async start(seed, trail = 0, own = false) {
      playSlot("main");
      const staging = await staged({ start: { seed, trail, own } });
      if (staging.length === 0) await startOn(onTrail(trail, own ? S.roster : null));
      return settle();
    },
    async endless(way, room = 0, acorns = 60, own = false) {
      playSlot("endless");
      const staging = await staged({ venture: { way, seed: 5, room, acorns, own } });
      if (staging.length === 0) await startOn(wayOn({ id: way }, own ? S.roster : null));
      return settle();
    },
    async woods(...ops) {
      await staged(...ops);
    },
    sit(slot) {
      sitDown(slot);
      return S.screen.at;
    },
    async rule(id, pick = true) {
      await staged({ rule: id });
      if (pick) await ask({ do: "choose", option: 0 }, null);
      return settle();
    },
    async pulled(copies) {
      await staged({ pulled: copies });
      renderPages(true);
    },
    async member(n) {
      await askLeaf("/test/play/pulls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: [{ headliner: n }] }),
      });
      await PEOPLE.again();
    },
    async fresh() {
      await staged({ fresh: true });
      S.prefs.taught = [];
      prefsChanged();
      go({ e: "sit", ...tableNow() });
    },
    async bot(rooms = 1) {
      await bot(rooms);
      return settle();
    },
    async plan() {
      const run = S.run;
      if (!run || run.stage.phase !== "plan") return "not planning";
      await plan();
      return settle();
    },
    async to(where) {
      if (where === "front") {
        toFront();
        return S.screen.at;
      }
      await playTo(where);
      return settle();
    },
    arrive() {
      if (S.run && S.screen.at === "plan") arrive(S.run);
    },
    async fight() {
      await setOut();
      return S.screen.at;
    },
    tick(steps) {
      stage.skip(steps / (HZ * S.prefs.speed));
      const f = fightState();
      return `${f.stage} ${f.tick}`;
    },
    busy(most = 400) {
      for (let i = 0; i < most; i++) {
        stage.skip(1 / (HZ * S.prefs.speed));
        const f = fightState();
        if (f.over || (f.lit >= 5 && f.thrown >= 1)) break;
      }
      stage.skip(2 / (HZ * S.prefs.speed));
      const f = fightState();
      return `${f.stage} ${f.tick}: ${f.lit} lit, ${f.thrown} thrown`;
    },
    casts(kind, most = 900) {
      const cast = (): boolean => fightEvents().some((ev) => ev.t === "cast" && ev.kind === kind);
      for (let i = 0; i < most && !cast() && !fightState().over; i++) stage.skip(1 / (HZ * S.prefs.speed));
      stage.skip(3 / (HZ * S.prefs.speed));
      return `${fightState().tick}: ${cast() ? "cast" : "no cast"}`;
    },
    watch(ours, theirs, stars = 1, seed = 1) {
      if (S.screen.at !== "plan") return "not planning";
      const seated = (kinds: string[]) => {
        const used = new Map<number, number>();
        return kinds.filter(isUnitKind).map((kind) => {
          const range = specOf(catalogAt(LAST_ERA), kind).range;
          const row = range <= 1 ? 0 : range === 2 ? 1 : 3;
          const col = used.get(row) ?? 0;
          used.set(row, col + 1);
          return { kind, stars, seat: row * COLS + ([3, 2, 4, 1, 5, 0, 6][col % COLS] ?? 0), items: [], fed: 0 };
        });
      };
      const party = (kinds: string[]) => ({ who: "watched", title: "", figures: seated(kinds), boons: [], might: 100 });
      startFight(
        { seed, era: LAST_ERA, sides: [party(ours), party(theirs)] },
        S.prefs.speed,
        S.looks.bases,
        () => undefined,
      );
      return "watching";
    },
    when(kind) {
      const cast = (): boolean => fightEvents().some((ev) => ev.t === kind || (ev.t === "cast" && ev.kind === kind));
      for (let i = 0; i < 20_000 && !cast() && !fightState().over; i++) stage.skip(1 / 60);
      return cast() ? Math.floor(fightState().clock) : -1;
    },
    until(step) {
      for (let i = 0; i < 20_000 && fightState().clock < step && !fightState().over; i++) stage.skip(1 / 60);
      return `${fightState().stage} ${fightState().clock.toFixed(1)}`;
    },
    speed: doSpeed,
    taught() {
      for (const id of NUDGES) if (!S.prefs.taught.includes(id)) S.prefs.taught.push(id);
      prefsChanged();
    },
    hold: stage.hold,
    skip: stage.skip,
    bench: stage.bench,
    state() {
      const run = S.run;
      return {
        mode: S.screen.at,
        slot: S.slot,
        room: run ? run.room + 1 : 0,
        kind: run ? roomAt(run.room)?.kind : "",
        phase: run?.stage.phase,
        acorns: run?.acorns,
        level: run?.level,
        resolve: run?.resolve,
        choice: (run && picksOf(run)[0]?.kind) ?? null,
        boss: run?.foe.figures.some((p) => isBossId(p.kind)) ?? false,
        coins: balance().coins,
        fight: fightState(),
        view: { z: stage.V.z, w: stage.V.w, h: stage.V.h, bx: stage.V.bx, by: stage.V.by },
      };
    },
    party() {
      return [...pawns.values()].map((p) => ({
        id: p.id,
        kind: p.kind,
        stars: p.stars,
        on: spotOfPawn(p)?.on ?? "",
        at: spotOfPawn(p)?.at ?? -1,
      }));
    },
    grab(id, x, y) {
      grab(id, x !== undefined && y !== undefined ? { x, y } : undefined);
    },
    tap: tapPawn,
    at(id) {
      const p = pawns.get(id);
      return p ? stage.boardToPage(p.x, p.y - 8) : null;
    },
    heldAt(id, i) {
      const p = pawns.get(id);
      const spot = spotOfPawn(p);
      const piece = S.run && spot ? pieceAt(S.run, spot) : null;
      const at = p && piece && spot ? heldOver(piece, spot.on !== "board", p.x, p.y, p.phase)[i] : undefined;
      return at ? stage.boardToPage(at.x + at.w / 2, at.y + at.h / 2) : null;
    },
    rack() {
      const rack = S.run?.rack ?? {};
      return kindsOn(rack).flatMap((kind) => Array.from({ length: countOn(rack, kind) }, () => kind));
    },
    held() {
      const out: Record<number, string[]> = {};
      for (const p of S.run ? pieces(S.run) : []) out[p.id] = [...p.items];
      return out;
    },
    async strip() {
      await staged({ strip: true });
      syncPawns(S.run, true);
      changed();
    },
    hover(item, id) {
      if (isRackItem(item)) hover(item, { piece: id });
    },
    pair(item, other) {
      if (isRackItem(item) && isRackItem(other)) hover(item, { rack: other });
    },
    melting(item) {
      if (isRackItem(item)) overStall(item);
    },
    hand(item, id) {
      const spot = spotOfPawn(pawns.get(id));
      if (!spot) throw new Error(`no figure ${id}`);
      if (!isItemId(item)) throw new Error(`no item called ${item}`);
      const done = doNow({ do: "give", item, to: spot });
      if (!done?.ok) throw new Error(`${item} not handed to ${id}: ${done?.why ?? "held off while Leaf answers"}`);
      return item;
    },
    drop: unpick,
    page: showPage,
    carry() {
      carryOn();
      return S.screen.at;
    },
    last() {
      lookBack();
      return sheetUp() ?? "none";
    },
    tally(measure, side) {
      const m = MEASURES.find((x) => x === measure);
      if (m) TV.measure = m;
      if (side === 0 || side === 1) TV.side = side;
      redrawTallies();
      return `${TV.measure} ${TV.side}`;
    },
    async acorns(n) {
      await staged({ acorns: n });
      changed();
    },
    async give(kind, stars = 1) {
      const [id] = await staged({ give: { kind, stars } });
      syncPawns(S.run);
      changed();
      return id ?? -1;
    },
    async offer(at, kind) {
      await staged({ offer: { at, kind } });
      changed();
    },
    async item(id) {
      await staged({ item: id });
      changed();
    },
    async items(counts) {
      await staged({ items: counts });
      changed();
    },
    copy: () => S.run,
    redraw() {
      syncPawns(S.run, true);
      changed();
    },
    dress(looks) {
      S.looks = { ...S.looks, ...looks };
      stage.render();
    },
    tableBoxes,
    foldReport,
    leaf: leafView,
    waiting: waitingForLeaf,
    async settled() {
      await settled();
      await new Promise((resolve) => setTimeout(resolve, 20));
      return waitingForLeaf() ? "still waiting" : "answered";
    },
    send,
  };
}
