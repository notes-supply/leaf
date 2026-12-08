/**
 * Handles on `window.works` for working the page from outside: the screenshot tours, the bench and
 * the gallery. They name kinds, plots and commands as the wire does: a command given to `act` is read
 * as Leaf reads one (`readCommand`). Only review pages install them (`tour.ts`, `bench.ts`,
 * `gallery.ts`); the page itself ships without them.
 */
import {
  check,
  decode,
  type Dir,
  encode,
  GOALS,
  kindName,
  kindNamed,
  MILLI,
  NONE,
  PIECE_PARTS,
  plotNamed,
  plotPrice,
  power,
  readCommand,
  stepTo,
  stops,
  STUDY,
} from "@sequoia-leaf/factory";
import { onFrameShortfall } from "@sequoia-leaf/kit/frame-report.ts";
import { balance } from "@sequoia-leaf/kit/purse.ts";
import { Scope } from "@sequoia-leaf/kit/scope.ts";
import { tipOff } from "@sequoia-leaf/kit/tip.ts";
import { makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../src/art/belts.ts";
import { paintAll } from "../src/art/country/paint.ts";
import { fitAgain, following, holdView, look, rungNow, zoom } from "../src/camera.ts";
import { countryside } from "../src/countryside.ts";
import { forget } from "../src/events.ts";
import { BLOCK as FEET_BLOCK } from "../src/figure/feet.ts";
import { reachPlots } from "../src/figure/reach.ts";
import { backToDoor, you } from "../src/figure/you.ts";
import { backInWaits, floorHelp } from "../src/floor-help.ts";
import { CHUNK, floorCounts, floorSource, floorWaiting } from "../src/floor.ts";
import { paint } from "../src/ground-source.ts";
import { fingerTap } from "../src/input.ts";
import { layout } from "../src/layout.ts";
import type { Page } from "../src/main.ts";
import { countryFar } from "../src/map/country.ts";
import { landWorkersMost } from "../src/map/pool.ts";
import { opening } from "../src/opened.ts";
import { toCountry } from "../src/origin.ts";
import { cardHolds, picture, settle, stage } from "../src/picture.ts";
import { buyLand } from "../src/plots.ts";
import { resolution } from "../src/resolution.ts";
import { lap, spent } from "../src/spent.ts";
import { builds, eyeX, eyeY, gradeInHand, S, type Tool, toPage } from "../src/state.ts";
import {
  aimAt,
  confirm,
  paintAt,
  place,
  runEnd,
  runOver,
  runStart,
  setGrade,
  setTool,
  takeAway,
} from "../src/tools.ts";
import { troubled } from "../src/trouble.ts";
import { closeCard, openCard, riderAt } from "../src/ui/card.ts";
import { refreshDock } from "../src/ui/dock.ts";
import { closeBanner } from "../src/ui/notes.ts";
import { closePanel, openPanel, type PanelId } from "../src/ui/panels.ts";
import { $ } from "../src/ui/parts.ts";
import { again, differences, doNow, screen, visitFollowing, yardReads } from "../src/yard.ts";
import { drivenRoad } from "../src/zoom.ts";
import type { PlayerFacts } from "./as-players.ts";
import { type Drawn, recordFrames, type Recording, stepClock } from "./record.ts";

/** Where you stand in your own yard, and how: your feet, the tile, whether you walk somewhere and the view goes with you, the plots in reach (their ids, or null for no limit), and where your feet are on the page. */
function yours(): Record<string, unknown> | null {
  const c = you();
  if (!c) return null;
  const { x, y, tile, going, running, speed, way, pose } = c;
  const near = reachPlots();
  return {
    x,
    y,
    tile,
    going,
    running,
    speed,
    way,
    pose,
    following: following(),
    reach: near && [...near].map((n) => S.world.land.plots[n]?.id ?? ""),
    page: toPage(x, y),
  };
}

/** A goal's id, as a script reads it; null for none. */
const goalId = (g: number): string | null => GOALS[g]?.id ?? null;

/** An answer that never comes: a stalled worker's (`stallFloorWorkers`). */
const never = (): Promise<never> => new Promise(() => undefined);
/** A tool as a script names it, as the page holds it; undefined for a name that is none. */
function toolNamed(name: Named): Tool | undefined {
  if (name === null || name === "remove" || name === "select" || name === "paint") return name;
  return kindNamed(name) ?? undefined;
}
/** A moment staged in the yard by the play server on a developer's machine (`apps/api/test/play.ts`), for the tours. */
type Staged =
  | { yard: "small" | "short" | "mid" | "hall" | "study" | "large" | "new" }
  | { text: string }
  | { away: number }
  | { fill: number }
  | { feed: true | { but: Record<string, number> } }
  /** The yard's home taken on a capital home site, as a member takes one (`stage-works.ts`, `stage-site.ts`). */
  | { place: { near: number } | { site: number } | { beside: number } };
/** A tool as a script names it: a kind of piece by its name, the spade, Select, the brush, or nothing. */
type Named = string | null;

declare global {
  interface Window {
    /** Handles for looking at the yard from outside: stage a moment on the test Leaf, open things, act as a player would. */
    works?: {
      stage: (...ops: Staged[]) => Promise<void>;
      /**
       * Stops the screen running the yard on, and shows it so far (`lead`, 0 to 1) into its next
       * tick; with `at`, the screen's own clock stands at that many seconds, so a picture can be
       * taken twice the same.
       */
      hold: (on: boolean, lead?: number, at?: number) => void;
      skip: (seconds: number) => void;
      /**
       * With the screen held (`hold`), a frame of `dt` seconds of the page's own work, then drawn: you
       * and the view move, the yard does not run on, and the page's clock (`performance.now`) goes on
       * by `dt`, so what eases by it (the view's move between rungs) moves with the frames. A clip is
       * then the same frames at any speed of screenshot. Gives back the screen's clock in seconds.
       */
      frame: (dt: number) => number;
      /**
       * Does so many frames' work one after another, as if the screen showed `hz` of them a second,
       * and says what one took: milliseconds by part, the picture's size in the yard's pixels, and
       * how many pieces are on it. The yard is run that far ahead of Leaf, and waits there for it.
       */
      bench: (frames: number, hz?: number) => { ms: Record<string, number>; picture: Pt; pieces: number };
      /**
       * A frame after each move, one after another as the screen would show them: a move puts the
       * middle of the view on a tile (`[x, y]`) or zooms a step (`1` in, `-1` out). Says each frame's
       * milliseconds by part, its whole, and the step it was drawn at.
       */
      sweep: (moves: readonly ([number, number] | number)[]) => { ms: Record<string, number>; z: number }[];
      pick: (tool: Named, dir?: Dir) => void;
      /** Chooses the grade the kind in hand is built at, as its button over the toolbar does. */
      grade: (grade: number) => void;
      finger: (on: boolean) => void;
      aim: (x: number, y: number) => void;
      tap: (x: number, y: number) => void;
      build: (kind: string, x: number, y: number, dir?: Dir) => boolean;
      remove: (x: number, y: number) => boolean;
      paint: (x: number, y: number, tint: number) => boolean;
      /** Does any command, as the wire has it, as the member would, and says why it is refused, or null when done. */
      act: (command: Record<string, unknown>) => string | null;
      /**
       * Does a command as `act` does, then the frame after it, on the yard itself: what a tap costs.
       * Says why it was refused, the milliseconds the command took (the rules, the interface told),
       * and the frame's by part, as `bench` gives them.
       */
      after: (command: Record<string, unknown>) => { why: string | null; act: number; ms: Record<string, number> };
      drag: (x0: number, y0: number, x1: number, y1: number) => void;
      drop: () => void;
      confirm: () => boolean;
      open: (panel: PanelId) => void;
      close: () => void;
      card: (x: number, y: number) => boolean;
      look: (x: number, y: number) => void;
      zoom: (by: number) => void;
      plot: (id: string) => boolean;
      taught: (ids: string[]) => void;
      page: (x: number, y: number) => Pt;
      /** What is riding a belt on a tile, as a card's reference, if anything. */
      rider: (x: number, y: number) => string | null;
      /** The tiles where a kind of thing stands. */
      where: (kind: string) => Pt[];
      /** The tiles of the pieces in trouble, as the yard's sheet counts them. */
      trouble: () => Pt[];
      state: () => Record<string, unknown>;
      /** Where the view is: its corner (the yard's pixels), its scale and size, and in the country the rung it stands at. */
      view: () => {
        z: number;
        x: number;
        y: number;
        w: number;
        h: number;
        rung: string | null;
        sheets: { whole: number; ahead: number } | null;
        made: boolean | null;
        shown: boolean | null;
        covered: boolean | null;
        workers: { workers: number; given: number; came: number; ms: number; viewMade: boolean } | null;
      };
      /** The most land workers the page starts, before it first goes far out: to see a phone's few on a large machine. */
      landWorkers: (most: number) => void;
      /** Draws a frame now and gives the yard's picture as a PNG's data address: the graphics card keeps a frame only until the page has shown it. */
      shot: () => string;
      /**
       * The page's own frames as the screen shows them, for `ms` milliseconds (`real-firefox.ts`): each
       * frame's time and length, the milliseconds of its work by part (`spent`, `scene.ts`), the
       * picture's size, the view's scale and rung, and the floor's chunks still to paint.
       */
      record: (ms: number) => Promise<Recording>;
      /** The pixel cap set (`resolution.ts`), the picture fitted again; gives its pixels to an art pixel. For measuring what the cap buys. */
      pixelCap: (n: number) => number;
      /**
       * The floor's chunks round the view with a yard's land over them (up to `n`): milliseconds a chunk
       * for the country's ground under it alone (what a worker could paint), its pixels with the yards'
       * own over them, and the whole painting with what stands of the yard laid over (as the page does).
       */
      yardChunkMs: (n: number) => { chunks: number; country: number; pixels: number; whole: number } | null;
      /** The floor's workers stall from now: what they are given never comes back (to see the way back in wait its longest). */
      stallFloorWorkers: () => boolean;
      /** Where the floor's chunks were painted (by the land's workers, on the page's thread, of those a yard's land lies over), and what came from the workers no longer wanted. */
      floorCounts: () => unknown;
      /** Paints `n` of the floor's chunks round the view, all cleared, off the screen: milliseconds a chunk. */
      chunkMs: (n: number) => number | null;
      /** No lowering from here on, whatever the frames: for measuring a resolution held. */
      noLowering: () => boolean;
      /** Roads driven at this step from here on (`zoom.ts`, `drivenRoad`; `ROAD_STEP`, the driving rung, unless set): null for the furthest near step. */
      roadStep: (step: number | null) => number | null;
      /** What says whether this page is as a player's, for the rig to judge (`as-players.ts`). */
      player: () => Promise<PlayerFacts>;
      /** What the graphics card holds for the picture: bytes by what they are for, the atlas's size and pictures, and what the last frame sent. */
      holds: () => Record<string, unknown> | null;
    };
  }
}

/** Puts the handles on `window.works`, working the page through `p`. */
export function installHandles(p: Page): void {
  /** Does a command as the wire has it, read as Leaf reads one, through `doNow`: why it was refused, or null. */
  function act(command: Record<string, unknown>): string | null {
    const read = readCommand({ ...command, tick: S.world.tick });
    if (!read) return "That is not a command";
    const done = doNow(read);
    p.refresh();
    return "refused" in done ? done.why : null;
  }

  window.works = {
    async stage(...ops) {
      await fetch("/test/play/works", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: ops }),
      });
      await again();
      p.advance(0, performance.now());
      forget();
      tipOff();
      $("feed").replaceChildren();
      closeBanner();
      closeCard();
      closePanel();
      setTool(null);
      S.clearing.clear();
      // A yard put in place of another starts its lessons as a new one does, or with them taken; a
      // step within the same yard (a time away, an order filled, a feed) leaves what has been taught.
      p.restaged(
        ops.some((op) => "yard" in op || "text" in op)
          ? ops.some((op) => "yard" in op && op.yard === "new")
            ? []
            : ["planks", "pylon", "bench", "board", "select", "short", "starved"]
          : null,
      );
      look(S.world.land.depot[0] * TILE + 8, S.world.land.depot[1] * TILE + 8, true);
      // You stand at the depot's door of the yard put in place, and the view comes back to you.
      backToDoor();
      holdView(true);
      p.refresh();
    },
    hold: (on, lead, at) => {
      p.hold(on, lead, at);
    },
    skip(seconds) {
      for (let k = 0; k < seconds * 30; k++) p.advance(1 / 30, null);
      p.refresh();
    },
    frame(dt) {
      stepClock(dt);
      p.advance(dt, null);
      p.draw(performance.now());
      return S.t;
    },
    bench(frames, hz = 60) {
      const was = spent.on;
      const kept = spent.ms;
      spent.on = true;
      spent.ms = {};
      // A copy of the yard with a clock of its own: every run begins alike, and the yard itself,
      // and its keeping time with Leaf, are as they were afterwards.
      const yard = S.world;
      const held = S.held;
      const lead = p.lead;
      S.world = decode(encode(yard), yard.land) ?? yard;
      for (let k = 0; k < frames; k++) {
        lap();
        const ticks = (k * 10) / hz;
        stepTo(S.world, yard.tick + Math.floor(ticks));
        p.hold(true, ticks % 1);
        p.advance(1 / hz, null);
        lap("page");
        p.draw(0);
        // The graphics card draws when it likes: waiting for it counts its work in the frame.
        settle();
        lap("flush");
      }
      const ms = Object.fromEntries(Object.entries(spent.ms).map(([part, sum]) => [part, sum / frames]));
      spent.on = was;
      spent.ms = kept;
      const { land, kind } = S.world;
      const x0 = S.cam.x / TILE;
      const y0 = S.cam.y / TILE;
      let pieces = 0;
      for (let i = 0; i < kind.length; i++) {
        const x = i % land.w;
        const y = Math.floor(i / land.w);
        if (kind[i] !== NONE && x + 1 > x0 && x < x0 + S.view.w / TILE && y + 1 > y0 && y < y0 + S.view.h / TILE)
          pieces++;
      }
      S.world = yard;
      p.hold(held, lead);
      return { ms, picture: { x: picture.canvas.width, y: picture.canvas.height }, pieces };
    },
    sweep(moves) {
      const was = spent.on;
      const kept = spent.ms;
      spent.on = true;
      const out = moves.map((move) => {
        if (typeof move === "number") zoom(move, window.innerWidth / 2, window.innerHeight / 2);
        else look(move[0] * TILE + 8, move[1] * TILE + 8, true);
        spent.ms = {};
        const began = performance.now();
        lap();
        p.advance(1 / 60, null);
        lap("page");
        p.draw(0);
        settle();
        lap("flush");
        return { ms: { ...spent.ms, whole: performance.now() - began }, z: S.view.z };
      });
      spent.on = was;
      spent.ms = kept;
      return out;
    },
    pick(name, dir) {
      if (dir !== undefined) S.dir = dir;
      const tool = toolNamed(name);
      if (tool !== undefined) setTool(tool);
    },
    grade: setGrade,
    finger(on) {
      S.finger = on;
      if (on) S.hover = null;
      refreshDock();
    },
    aim(x, y) {
      S.hover = S.finger ? null : { x, y };
      aimAt(x, y);
      refreshDock();
    },
    tap(x, y) {
      if (S.tool === null) openCard(x, y);
      else fingerTap(x, y);
      refreshDock();
    },
    build(name, x, y, dir = 0) {
      const tool = toolNamed(name);
      if (tool === undefined || tool === null) return false;
      S.dir = dir;
      setTool(tool);
      const ok = place(x, y);
      setTool(null);
      return ok;
    },
    remove: (x, y) => takeAway(x, y),
    paint(x, y, tint) {
      S.tint = tint;
      return paintAt(x, y);
    },
    act,
    after(command) {
      const was = spent.on;
      const kept = spent.ms;
      const begun = performance.now();
      const why = act(command);
      const acted = performance.now() - begun;
      spent.on = true;
      spent.ms = {};
      lap();
      p.advance(1 / 60, null);
      lap("page");
      p.draw(performance.now());
      settle();
      lap("flush");
      const ms = spent.ms;
      spent.on = was;
      spent.ms = kept;
      return { why, act: acted, ms };
    },
    drag(x0, y0, x1, y1) {
      runStart(x0, y0);
      runOver(x1, y1);
    },
    drop: runEnd,
    confirm,
    open: openPanel,
    close() {
      closePanel();
      closeCard();
    },
    card: openCard,
    look(x, y) {
      look(x * TILE + 8, y * TILE + 8, true);
    },
    zoom(by) {
      zoom(by, window.innerWidth / 2, window.innerHeight / 2);
    },
    plot(id) {
      const plot = plotNamed(S.world.land, id);
      return plot !== null && buyLand(plot, plotPrice(S.world, plot));
    },
    taught(ids) {
      p.restaged(ids);
    },
    rider: riderAt,
    page(x, y) {
      return toPage(x * TILE + 8, y * TILE + 8);
    },
    where(name) {
      const w = S.world;
      const k = kindNamed(name);
      const out: Pt[] = [];
      for (let i = 0; i < w.kind.length; i++)
        if (k !== null && w.kind[i] === k) out.push({ x: i % w.land.w, y: Math.floor(i / w.land.w) });
      return out;
    },
    trouble() {
      const w = S.world;
      const found = troubled(w);
      return Array.from(found.tiles.subarray(0, found.count), (i) => ({
        x: i % w.land.w,
        y: Math.floor(i / w.land.w),
      }));
    },
    shot() {
      p.draw(performance.now());
      return picture.canvas.toDataURL("image/png");
    },
    record: (ms) => recordFrames(ms, drawnNow),
    floorCounts: () => ({ floor: floorCounts(), waits: { ...backInWaits }, workers: countryFar.now?.workers ?? null }),
    yardChunkMs(n: number) {
      const land = countryside();
      if (land === null) return null;
      const [src, region] = [land.ground, land.region.region];
      const { g } = makeCanvas(CHUNK.w, CHUNK.h);
      const o = toCountry(0, 0);
      const sum = { chunks: 0, country: 0, pixels: 0, whole: 0 };
      for (let k = 0; k < 400 && sum.chunks < n; k++) {
        const box = {
          x: Math.floor(S.cam.x / CHUNK.w + (k % 20) - 5) * CHUNK.w,
          y: Math.floor(S.cam.y / CHUNK.h + Math.floor(k / 20) - 5) * CHUNK.h,
          ...CHUNK,
        };
        if (src.plain?.(box) !== null) continue;
        const px = new Uint32Array(CHUNK.w * CHUNK.h);
        const t0 = performance.now();
        paintAll(region, box.x + o.x, box.y + o.y, CHUNK.w, CHUNK.h, px);
        const t1 = performance.now();
        const steps = src.pixels(px, box, () => true);
        while (!steps.next().done);
        const t2 = performance.now();
        paint(src, g, box, () => true);
        const t3 = performance.now();
        Object.assign(sum, {
          chunks: sum.chunks + 1,
          country: sum.country + t1 - t0,
          pixels: sum.pixels + t2 - t1,
          whole: sum.whole + t3 - t2,
        });
      }
      const k = Math.max(1, sum.chunks);
      return { chunks: sum.chunks, country: sum.country / k, pixels: sum.pixels / k, whole: sum.whole / k };
    },
    stallFloorWorkers() {
      // Workers that take what they are given and never answer: the floor's chunks and what stands alike.
      floorHelp.now = () => ({ room: 8, workers: 4, takes: true, ground: never, stands: never });
      return true;
    },
    chunkMs(n: number) {
      const src = floorSource();
      if (src === null) return null;
      const { g } = makeCanvas(CHUNK.w, CHUNK.h);
      const began = performance.now();
      for (let k = 0; k < n; k++)
        paint(
          src,
          g,
          { x: S.cam.x + (k % 10) * CHUNK.w, y: S.cam.y + Math.floor(k / 10) * CHUNK.h, w: CHUNK.w, h: CHUNK.h },
          () => true,
        );
      return (performance.now() - began) / n;
    },
    roadStep(step: number | null) {
      drivenRoad.step = step;
      return drivenRoad.step;
    },
    noLowering() {
      onFrameShortfall(
        new Scope(),
        () => {},
        () => null,
      );
      return true;
    },
    pixelCap(n: number) {
      resolution.cap = n;
      fitAgain();
      return resolution.scale;
    },
    player,
    holds() {
      const card = cardHolds();
      return card && { memory: card.memory, atlas: card.atlas, sent: { ...card.sent } };
    },
    landWorkers(most) {
      landWorkersMost.now = most;
    },
    view: () => ({
      z: S.view.z,
      x: eyeX(),
      y: eyeY(),
      w: S.view.w,
      h: S.view.h,
      rung: rungNow(),
      sheets: countryFar.now === null ? null : { ...countryFar.now.sheets },
      made: countryFar.now?.made ?? null,
      shown: countryFar.now?.shown ?? null,
      covered: countryFar.now?.covered ?? null,
      workers: countryFar.now?.workers ?? null,
      opening: { ...opening },
    }),
    state() {
      const w = S.world;
      return {
        coins: balance().coins,
        leaf: balance().leaf,
        tick: w.tick,
        till: w.till / MILLI,
        board: w.board.map((o) => o.id),
        hand: goalId(w.hand),
        done: w.done.map(goalId),
        tier: w.open.tier,
        land: { id: w.land.id ?? null, w: w.land.w, h: w.land.h, depot: w.land.depot, plots: w.land.plots.length },
        built: layout(w).built,
        painted: w.kind.reduce((n, k, i) => n + (k !== NONE && (w.tint[i] ?? 0) > 0 ? 1 : 0), 0),
        nudge: S.nudge?.id ?? p.nudged(),
        nudgeAt: S.nudge?.part === undefined && S.nudge ? { x: S.nudge.x, y: S.nudge.y } : null,
        nudgePart: S.nudge?.part ?? null,
        taught: screen.taught,
        tool: typeof S.tool === "number" ? kindName(S.tool) : S.tool,
        grade: builds(S.tool) ? gradeInHand(S.tool) : null,
        line: w.line.map(goalId),
        studied:
          w.line[0] === undefined
            ? null
            : Object.fromEntries(Object.entries(w.got[w.line[0]] ?? {}).filter(([, n]) => n > 0)),
        studies: w.kind.reduce((n, k) => n + (k === STUDY ? 1 : 0), 0),
        stops: stops(w),
        aim: S.aim,
        run: S.run ? { legs: S.run.legs.length, cost: S.run.cost, why: S.run.why } : null,
        mark: S.mark ? { pieces: S.mark.pieces.length, cost: S.mark.cost } : null,
        group: S.group
          ? { as: S.group.as, turns: S.group.turns, bad: S.group.why.filter((r) => r !== null).length }
          : null,
        blueprints: w.blueprints.map((b) => (b ? b.pieces.length / PIECE_PARTS : 0)),
        panel: S.panel,
        picked: S.picked,
        power: power(w),
        z: S.view.z,
        differences: differences(),
        reads: yardReads(),
        check: check(w),
        visit: S.visiting ? visitFollowing() : null,
        you: yours(),
      };
    },
  };
}

/** What the page's frame was drawn with, for a recording's rows. */
function drawnNow(): Drawn {
  const c = picture.canvas;
  return {
    picture: [c.width, c.height],
    z: S.view.z,
    rung: rungNow(),
    waiting: floorWaiting(),
    scale: resolution.scale,
    resting: resolution.resting,
    lowered: resolution.lowered,
    behind: stage.on?.p.behind ?? null,
    uploaded: stage.on?.p.sent.uploaded ?? 0,
  };
}

/** The longest the land's workers are waited on to answer, in milliseconds. */
const WORKERS_MS = 15_000;

/**
 * What says whether this page is as a player's (`as-players.ts`): the focus, resting, the painter, the
 * picture's resolution, the window, the pages' guard (a page the image's build made), and the land's
 * workers, asked for a block of the walking solid's feet under the view and waited on to answer.
 */
async function player(): Promise<PlayerFacts> {
  const painter = stage.on?.p ?? null;
  const far = countryFar.now;
  const c = toCountry(eyeX(), eyeY());
  const [bx, by] = [Math.floor(c.x / 16 / FEET_BLOCK), Math.floor(c.y / 16 / FEET_BLOCK)];
  const answered =
    far === null
      ? null
      : await Promise.race([far.feet(bx, by).then((p) => p !== null), waited(WORKERS_MS).then(() => false)]);
  return {
    focus: document.hasFocus(),
    resting: resolution.resting,
    painter: painter === null ? null : { webgl: painter.webgl, renderer: painter.renderer, fine: resolution.fine },
    resolution: { lowered: resolution.lowered, scale: resolution.scale, z: resolution.zoom, below: resolution.below },
    screen: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 },
    guard: document.querySelector("script[data-guard]") !== null,
    workers: far === null || answered === null ? null : { live: far.workers?.workers ?? 0, answered },
  };
}

/** Waits `ms` milliseconds, on a scope of its own. */
const waited = (ms: number): Promise<void> => new Promise((done) => void new Scope().after(ms, done));
