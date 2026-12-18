/** Loaded before the tour by the two drivers. No instrumentation in the player build. */
/* oxlint-disable no-await-in-loop -- each scene waits for the page to finish opening or zooming */
import type { PlayerFacts } from "./as-players.ts";
import type { FrameRow } from "./record.ts";

export interface Sample {
  view: string;
  px: number;
  taskMs?: number;
  outside: number;
  behind: number;
  fences: number;
  gaps: number[];
  frames: number;
  ms: number;
  work: number[];
  parts: Record<string, number>;
  slow: number;
  worst: number;
  worstFrame?: FrameRow;
  visits?: unknown[];
  stalls?: unknown[];
  gpu: number[];
  bytes: number;
  messages: number;
  lowered: boolean;
  tiles?: typeof tiles;
}

// Include the town's connection too when it owns Live for a game inside a door.
const live: { bytes: number; messages: number } =
  window.parent === window ? { bytes: 0, messages: 0 } : Reflect.get(window.parent, "cost").live;
const encoder = new TextEncoder();
const count = (data: string | Blob | BufferSource): void => {
  live.messages++;
  live.bytes +=
    typeof data === "string" ? encoder.encode(data).length : data instanceof Blob ? data.size : data.byteLength;
};
class Counted extends WebSocket {
  readonly live: boolean;
  constructor(url: string | URL, protocols?: string | string[]) {
    super(url, protocols);
    this.live = new URL(this.url).pathname === "/v1/game/live";
    if (this.live) this.addEventListener("message", (e) => count(e.data));
  }
  override send(data: string | Blob | BufferSource): void {
    super.send(data);
    if (this.live) count(data);
  }
}
window.WebSocket = Counted;

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const yard = () => {
  if (!window.works) throw new Error("Works did not open");
  return window.works;
};

// This callback goes on the queue before the game's. The matching end goes on after the game is running.
// Poll only finished queries. Waiting for the card would measure an entirely different frame.
let begin: (() => void) | null = null;
let onGap: (() => void) | undefined;
let beforeFrame = requestAnimationFrame(before);
function before(): void {
  beforeFrame = requestAnimationFrame(before);
  onGap?.();
  begin?.();
}

function card(values: number[]): () => void {
  const gl = document.querySelector<HTMLCanvasElement>("canvas#view")?.getContext("webgl2");
  const timer = gl?.getExtension("EXT_disjoint_timer_query_webgl2");
  if (!gl || !timer) return () => {};
  const pending: WebGLQuery[] = [];
  let active: WebGLQuery | null = null;
  const drop = (): void => {
    for (const q of pending) gl.deleteQuery(q);
    pending.length = 0;
  };
  begin = () => {
    if (gl.getParameter(timer.GPU_DISJOINT_EXT)) drop();
    while (pending[0] && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = pending.shift();
      if (q) {
        values.push(Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) / 1e6);
        gl.deleteQuery(q);
      }
    }
    active = gl.createQuery();
    if (active) gl.beginQuery(timer.TIME_ELAPSED_EXT, active);
  };
  const end = (): void => {
    if (!active) return;
    gl.endQuery(timer.TIME_ELAPSED_EXT);
    pending.push(active);
    active = null;
  };
  let id = 0;
  const after = (): void => {
    end();
    id = requestAnimationFrame(after);
  };
  id = requestAnimationFrame(after);
  return () => {
    begin = null;
    cancelAnimationFrame(id);
    end();
    drop();
  };
}

function add(s: Sample, row: FrameRow): void {
  let total = 0;
  for (const [part, v] of Object.entries(row.parts)) {
    s.parts[part] = (s.parts[part] ?? 0) + v;
    total += v;
  }
  s.work.push(total);
  s.outside += row.dt - total;
  s.gaps.push(row.dt);
  if (row.behind !== null) {
    s.fences++;
    s.behind += Number(row.behind);
  }
  s.frames++;
  s.slow += Number(row.dt > 50);
  if (row.dt > s.worst) {
    s.worst = row.dt;
    s.worstFrame = row;
  }
  s.lowered ||= row.lowered;
}

const px = () => yard().view().z * 16;

const tiles = {
  worstWarm: 0,
  slowWarm: 0,
  lastSlow: 0,
  start: 0,
  firstMs: -1,
  kept: false,
  warm: 0,
  warmLive: 0,
  streak: 0,
  waitMs: 0,
  draws: 0,
  live: 0,
};
// The callback requested at preload can get lost in a new Firefox iframe. Arm the gap
// recorder on the actual zoom request, after the frame is visible.
function startZoom(): void {
  tiles.start = performance.now();
  let previous = tiles.start;
  const frame = () => {
    if (tiles.waitMs) return;
    const now = performance.now();
    const gap = now - previous;
    previous = now;
    tiles.worstWarm = Math.max(tiles.worstWarm, gap);
    if (gap > 50) {
      tiles.slowWarm++;
      tiles.lastSlow = now - tiles.start;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function tileDraw(baked: boolean | null): void {
  if (!tiles.start) return;
  if (tiles.waitMs) {
    tiles.draws++;
    if (!baked) tiles.live++;
    return;
  }
  tiles.kept = baked !== null;
  tiles.warm++;
  if (!baked) tiles.warmLive++;
  if (baked && tiles.firstMs < 0) tiles.firstMs = performance.now() - tiles.start;
  tiles.streak = baked ? tiles.streak + 1 : 0;
}

/** Drive the same motion for a frame recording and for the separate CPU profile. */
function pan(): () => void {
  const w = yard();
  const start = w.view();
  const x = (start.x + start.w / 2 - 8) / 16;
  const y = (start.y + start.h / 2 - 8) / 16;
  const first = performance.now();
  let moved = false;
  let id = 0;
  const move = (): void => {
    w.look(x + 8 * Math.sin((performance.now() - first) / 450), y);
    moved ||= w.view().x !== start.x;
    id = requestAnimationFrame(move);
  };
  id = requestAnimationFrame(move);
  return () => {
    cancelAnimationFrame(id);
    if (!moved) throw new Error("Camera did not pan");
  };
}

async function measure(view: string, ms: number): Promise<Sample> {
  const w = yard();
  const s: Sample = {
    view,
    px: px(),
    frames: 0,
    outside: 0,
    behind: 0,
    fences: 0,
    gaps: [],
    ms: 0,
    work: [],
    parts: {},
    slow: 0,
    worst: 0,
    gpu: [],
    bytes: 0,
    messages: 0,
    lowered: false,
  };
  const first = performance.now();
  if (tiles.start) tiles.waitMs = first - tiles.start;
  const traffic = { ...live };
  const stop = view === "rest" ? () => {} : card(s.gpu);
  const stopPan = view === "pan" ? pan() : null;
  const name = view + "/" + s.px;
  performance.mark(name + ":start");
  const diagnostic = (name: "worksFrameParts" | "worksVisit"): unknown => {
    const read: unknown = Reflect.get(window, name);
    return typeof read === "function" ? read() : undefined;
  };
  s.visits = [diagnostic("worksVisit")];
  const stalls: unknown[] = [];
  let previous = performance.now();
  onGap = () => {
    const time = performance.now();
    if (time - previous > 24 && stalls.length < 60)
      stalls.push({
        gap: time - previous,
        frame: diagnostic("worksFrameParts"),
        card: w.holds?.(),
        elapsed: time - first,
        walking: document.body.classList.contains("on-foot"),
        map: document.body.classList.contains("on-map"),
      });
    previous = time;
  };
  const rec = await w.record(ms);
  onGap = undefined;
  s.visits.push(diagnostic("worksVisit"));
  if (stalls.length) s.stalls = stalls;
  if (tiles.start) s.tiles = { ...tiles };
  performance.mark(name + ":end");
  stop();
  stopPan?.();
  s.ms = performance.now() - first;
  s.bytes = live.bytes - traffic.bytes;
  s.messages = live.messages - traffic.messages;
  if (rec.clock !== "page" || rec.rows.length === 0) throw new Error("No timed frames for " + view);
  for (const row of rec.rows) {
    if (row.resting !== (view === "rest"))
      throw new Error("Unexpected pacing in " + view + " at " + row.t + " focus " + document.hasFocus());
    add(s, row);
  }
  return s;
}

async function ready(settle: number): Promise<{ facts: PlayerFacts; opened: number; pieces: unknown }> {
  const until = performance.now() + 45000;
  while (!window.works?.view().opening.firstFrame) {
    if (performance.now() >= until) throw new Error("The yard never showed");
    await sleep(100);
  }
  const w = yard();
  const opened = w.view().opening.firstFrame ?? 0;
  w.close();
  // Let the first two seconds' floor report finish using spent.frames before taking it over.
  await sleep(Math.max(0, opened + settle - performance.now()));
  return { facts: await w.player(), opened, pieces: w.state().built };
}

let done = false;
let steps = 0;
async function out(only: number | null, diagnose = false, checkTiles = false, from = 0): Promise<boolean> {
  if (diagnose) {
    // Uncapped SwiftShader can queue seconds of frames in one burst. A knockout measures
    // throughput with a one-pixel readback per frame. Never sync production timing runs.
    const gl = document.querySelector<HTMLCanvasElement>("canvas#view")?.getContext("webgl2");
    if (!gl) throw Error("No GL context");
    const pixel = new Uint8Array(4);
    const drain = () => {
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      requestAnimationFrame(drain);
    };
    drain();
  }
  if (done) return false;
  for (let i = 0; i < 50; i++) {
    const was = px();
    if (from && was === from) await sleep(8000);
    yard().zoom(-1);
    if (checkTiles && only === px()) startZoom();
    if (!diagnose) await sleep(350);
    if (px() === was) break;
    steps++;
    if (only !== null && px() !== only) continue;
    if (checkTiles) {
      if (from && was !== from) throw Error("The preceding zoom was " + was + ", expected " + from);
      if (!tiles.start) throw Error("Zoom did not step immediately");
      while (performance.now() - tiles.start < 8000 || tiles.warm === 0 || (tiles.kept && tiles.streak < 12)) {
        if (performance.now() - tiles.start > 20000) throw Error("Map never settled " + JSON.stringify(tiles));
        await sleep(100);
      }
      if (!tiles.worstWarm) throw Error("No animation frames during zoom");
    } else if (px() >= 2 && px() <= 8) await sleep(1600);
    done = only !== null;
    return true;
  }
  if (only !== null) throw new Error("No zoom at " + only);
  done = true;
  return false;
}

/** The game remembers zoom across navigations. Visit, door and large all start close in. */
async function resetZoom(): Promise<number> {
  if (steps) yard().zoom(steps);
  await sleep(500);
  return px();
}

function rest(on: boolean): boolean {
  // The headless browser keeps drawing. Only the application's focus check changes, as beside another game.
  if (on) {
    cancelAnimationFrame(beforeFrame);
    Object.defineProperty(document, "hasFocus", { configurable: true, value: () => false });
  } else {
    beforeFrame = requestAnimationFrame(before);
    Reflect.deleteProperty(document, "hasFocus");
    window.dispatchEvent(new Event("focus"));
  }
  return on;
}

/** Finish the old stage before measuring the next one. Outside the recording only. */
async function omit(stage: string): Promise<boolean> {
  const gl = document.querySelector<HTMLCanvasElement>("canvas#view")?.getContext("webgl2");
  if (!gl || gl.isContextLost()) throw Error("Lost WebGL");
  window.focus();
  window.dispatchEvent(new Event("focus"));
  if (!document.hasFocus()) throw Error("No focus at " + stage);
  const skips = new Set(stage.split("+"));
  if (skips.has("land") || skips.has("all")) {
    skips.add("ground");
    skips.add("sites");
  }
  if (skips.has("all"))
    for (const layer of ["tiles", "neighbours", "own", "dusk", "marks", "labels", "traffic"]) skips.add(layer);
  Reflect.set(window, "withoutStages", skips);

  await sleep(600);
  return true;
}

Object.assign(window, { cost: { omit, ready, measure, pan, out, rest, live, resetZoom, tileDraw } });
