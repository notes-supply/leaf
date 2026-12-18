/* oxlint-disable no-await-in-loop -- the browser starts, and its readiness is waited on, one step at a time */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { radeon610m, testBrowser } from "../../../packages/kit/tools/browser.ts";
import { startup } from "../../../packages/kit/tools/journey-start.ts";
import { type Input, Journey, starting, townUrl } from "../../../packages/kit/tools/journey.ts";
import { type Asked, framesNotAsPlayers, notAsPlayers, type PlayerFacts, stateOf } from "./as-players.ts";
import type { Recording } from "./record.ts";

const [base = "", scene = "yard", size = "2560x1440", secondsText = "2", outDir = ""] = process.argv.slice(2);
const SCENES = ["yard", "walk", "court"] as const;
type Scene = (typeof SCENES)[number];
const isScene = (s: string): s is Scene => SCENES.some((n) => n === s);
if (base === "" || (scene !== "cost" && !isScene(scene)))
  throw new Error(`Usage: real-firefox.ts <base> <cost|${SCENES.join("|")}> [WxH] [seconds] [out-dir]`);
const [w = 0, h = 0] = size.split("x").map(Number);
if (!(Number.isInteger(w) && w > 0 && Number.isInteger(h) && h > 0)) throw new Error(`No size in ${size}`);
const dpr = scene === "cost" ? Number(process.env.COST_DPR ?? 1) : 1;
if (dpr !== 1 && dpr !== 2) throw new Error("COST_DPR must be 1 or 2");
if (scene === "cost" && outDir === "") throw new Error("cost needs an out-dir with init.js and steps.json");
const seconds = Number(secondsText);
const out = outDir === "" ? mkdtempSync(join(tmpdir(), "real-firefox-")) : outDir;
mkdirSync(out, { recursive: true });

/** The longest any command is waited on, in milliseconds, unless it says longer. */
const COMMAND_MS = 30_000;

/**
 * A WebDriver BiDi connection: commands by id, answered in turn. A command not answered within its
 * bound is refused, and every outstanding command is refused once the connection closes (a Firefox
 * that died): nothing waits for ever.
 */
class Bidi {
  readonly #ws: WebSocket;
  readonly errors: string[] = [];
  #id = 0;
  #closed: string | null = null;
  readonly #waiting = new Map<number, { ok: (m: Record<string, unknown>) => void; bad: (e: Error) => void }>();
  private constructor(ws: WebSocket) {
    this.#ws = ws;
    ws.addEventListener("message", (e) => {
      const m: unknown = JSON.parse(String(e.data));
      if (typeof m !== "object" || m === null) return;
      if (startup && "method" in m && "params" in m) startup.event(m.method, m.params);
      if ("method" in m && m.method === "browsingContext.userPromptOpened")
        this.errors.push("Unexpected browser dialog");
      if ("method" in m && m.method === "log.entryAdded") {
        const entry = Reflect.get(m, "params");
        if (entry.type === "javascript" && entry.level === "error") this.errors.push(String(entry.text));
        if (process.env.LEAF_JOURNEY && entry.type === "console" && entry.level === "error")
          this.errors.push("console.error");
      }
      if (!("id" in m) || typeof m.id !== "number") return;
      const answer: Record<string, unknown> = { ...m };
      this.#waiting.get(m.id)?.ok(answer);
      this.#waiting.delete(m.id);
    });
    const refuse = (why: string): void => {
      this.#closed ??= why;
      for (const asked of this.#waiting.values()) asked.bad(new Error(`Firefox's connection ${why}`));
      this.#waiting.clear();
    };
    ws.addEventListener("close", () => refuse("closed"));
    ws.addEventListener("error", () => refuse("failed"));
  }
  static open(url: string): Promise<Bidi> {
    return new Promise((ok, bad) => {
      const ws = new WebSocket(url);
      ws.addEventListener("open", () => ok(new Bidi(ws)));
      ws.addEventListener("error", () => bad(new Error(`no BiDi at ${url}`)));
    });
  }
  send(method: string, params: object, ms = COMMAND_MS): Promise<Record<string, unknown>> {
    if (this.#closed !== null) return Promise.reject(new Error(`${method}: Firefox's connection ${this.#closed}`));
    const id = ++this.#id;
    return new Promise((ok, bad) => {
      const timer = setTimeout(() => {
        this.#waiting.delete(id);
        bad(new Error(`${method}: no answer in ${ms} ms`));
      }, ms);
      this.#waiting.set(id, {
        ok: (m) => {
          clearTimeout(timer);
          if (m.type === "error") bad(new Error(`${method}: ${String(m.message)}`));
          else ok(m);
        },
        bad: (e) => {
          clearTimeout(timer);
          bad(e);
        },
      });
      this.#ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close(): void {
    this.#ws.close();
  }
}

/**
 * A process the rig started, or a child of one: its pid and the moment it started (its `stat`'s 22nd
 * field), so that a pid the system has since given to another process is never touched.
 */
interface Ours {
  readonly pid: number;
  readonly since: string;
}

/** Process `pid`'s parent and start, by `/proc`, or null for none (or a zombie, which is ended already). */
function stat(pid: number): { parent: number; since: string } | null {
  try {
    const text = readFileSync(`/proc/${pid}/stat`, "utf8");
    // After the command's name in brackets (which may hold spaces): state, parent, ..., start time 20th.
    const fields = text.slice(text.lastIndexOf(")") + 2).split(" ");
    const since = fields[19];
    return fields[0] === "Z" || since === undefined ? null : { parent: Number(fields[1]), since };
  } catch {
    return null;
  }
}

/** Process `root` and every process now descended from it, by parent pid: never one matched by its name or path. */
function family(root: number): Ours[] {
  const children = new Map<number, number[]>();
  for (const name of readdirSync("/proc")) {
    const of = /^\d+$/.test(name) ? stat(Number(name)) : null;
    if (of !== null) children.set(of.parent, [...(children.get(of.parent) ?? []), Number(name)]);
  }
  const pids = [root];
  for (let i = 0; i < pids.length; i++) pids.push(...(children.get(pids[i] ?? 0) ?? []));
  return pids.flatMap((pid) => {
    const since = stat(pid)?.since;
    return since === undefined ? [] : [{ pid, since }];
  });
}

/** Those of `ps` still running: the same pid, started at the same moment. */
const living = (ps: readonly Ours[]): Ours[] => ps.filter((p) => stat(p.pid)?.since === p.since);

/** Sends `signal` to each of `ps` still running, by its pid; one that ended in between is let be. */
function signalEach(ps: readonly Ours[], signal: NodeJS.Signals): void {
  for (const p of living(ps))
    try {
      process.kill(p.pid, signal);
    } catch {
      // Ended since it was looked at.
    }
}

/**
 * Ends a process the rig started and its children: asks the first (`root`) to end, waits for the
 * family five seconds at most, then kills whatever of it is left. Only these, by pid: another
 * builder's rig on the same machine is never touched.
 */
async function end(root: number): Promise<void> {
  const ps = family(root);
  signalEach(ps.slice(0, 1), "SIGTERM");
  for (let k = 0; k < 50 && living(ps).length > 0; k++) await Bun.sleep(100);
  signalEach(ps, "SIGKILL");
  for (let k = 0; k < 20 && living(ps).length > 0; k++) await Bun.sleep(100);
}

/** The environment without the desktop's display and a headless Firefox's switch, with `more`. */
function envWith(more: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env))
    if (v !== undefined && k !== "WAYLAND_DISPLAY" && k !== "DISPLAY" && k !== "MOZ_HEADLESS") env[k] = v;
  return Object.assign(env, more);
}

/** The Wayland socket a compositor opened in its runtime folder `run`, waited for while it lives; null if none came. */
async function socketIn(run: string, alive: () => boolean): Promise<string | null> {
  for (let k = 0; k < 100 && alive(); k++) {
    const socket = readdirSync(run).find((f) => /^wayland-\d+$/.test(f));
    if (socket !== undefined) return join(run, socket);
    await Bun.sleep(100);
  }
  return null;
}

/** The settings that have Firefox's profiler record from its start and write the profile to `file` as it is closed. */
const profilerEnv = (file: string): Record<string, string> => ({
  MOZ_PROFILER_STARTUP: "1",
  MOZ_PROFILER_STARTUP_ENTRIES: "16777216",
  MOZ_PROFILER_STARTUP_INTERVAL: "1",
  MOZ_PROFILER_STARTUP_FEATURES: scene === "cost" ? "js" : "js,stackwalk,cpu",
  MOZ_PROFILER_STARTUP_FILTERS:
    scene === "cost" ? "GeckoMain,DOM Worker" : "GeckoMain,Compositor,Renderer,CanvasRenderer",
  MOZ_PROFILER_SHUTDOWN: file,
});

/**
 * Sway on the graphics card, at the size, in a runtime folder of its own; a Firefox in it on a
 * profile of its own, started by the rig (no shell line: every path and setting is an argument or in
 * the environment, so a space in one is only a space), BiDi on a port of its own. The rig keeps both
 * pids, and ends those and their children only.
 */
async function startBrowser(): Promise<{
  bidi: Bidi;
  context: string;
  closed: Promise<unknown>;
  stop: () => Promise<void>;
}> {
  const dir = mkdtempSync(join(tmpdir(), "real-firefox-run-"));
  const run = join(dir, "run");
  mkdirSync(run, { mode: 0o700 });
  writeFileSync(
    join(dir, "sway.cfg"),
    [
      `output HEADLESS-1 mode ${w * dpr}x${h * dpr}${process.env.REFRESH ? `@${process.env.REFRESH}Hz` : ""} position 0 0 scale 1`,
      "default_border none",
    ].join("\n"),
  );
  const software = process.env.LEAF_JOURNEY && process.env.DRIVE_ANGLE === "swiftshader";
  const sway = Bun.spawn(["sway", "--unsupported-gpu", "-c", join(dir, "sway.cfg")], {
    env: envWith({
      XDG_RUNTIME_DIR: run,
      WLR_BACKENDS: "headless",
      ...(software
        ? { WLR_RENDERER: "pixman" }
        : {
            WLR_RENDERER: "gles2",
            WLR_RENDER_DRM_DEVICE: radeon610m() ?? process.env.RENDER ?? "/dev/dri/renderD128",
          }),
      WLR_LIBINPUT_NO_DEVICES: "1",
    }),
    stdout: "ignore",
    stderr: "ignore",
  });
  let firefox: ReturnType<typeof Bun.spawn> | null = null;
  const stop = async (): Promise<void> => {
    stopping.now = null;
    // Firefox (and its children) first, then sway: these by their pids, and nothing else on the machine.
    if (firefox !== null) await end(firefox.pid);
    await end(sway.pid);
    rmSync(dir, { recursive: true, force: true });
  };
  stopping.now = stop;
  try {
    starting("opening the Wayland display");
    const socket = await socketIn(run, () => sway.exitCode === null);
    if (socket === null)
      throw new Error("Sway never opened its display: is sway installed, and the render node right (RENDER)?");
    const profiled = process.env.PROFILE;
    const launched = testBrowser({
      engine: "firefox",
      kiosk: true,
      root: dir,
      port: 0,
      prefs: {
        "layout.css.devPixelsPerPx": `${dpr}.0`,
        ...(software && { "webgl.force-enabled": true }),
        ...((process.env.LEAF_JOURNEY || steps.some(([step]) => step === "phone")) && {
          "dom.w3c_touch_events.enabled": 1,
        }),
      },
      args: ["about:blank"],
      // The display by its socket's whole path: a client takes one as it is.
      env: envWith({
        WAYLAND_DISPLAY: socket,
        MOZ_ENABLE_WAYLAND: "1",
        ...(software && { LIBGL_ALWAYS_SOFTWARE: "1" }),
        ...(profiled === undefined ? {} : profilerEnv(profiled)),
      }),
    });
    firefox = launched.browser;
    // Let Firefox bind a free port and read it from this profile only.
    starting("waiting for Firefox’s control port");
    const server = Bun.file(join(launched.profile, "WebDriverBiDiServer.json"));
    while (firefox.exitCode === null && performance.now() < launched.startupDeadline) {
      const info: unknown = await server.json().catch(() => null);
      const port = typeof info === "object" && info !== null && "ws_port" in info ? info.ws_port : null;
      const bidi =
        typeof port === "number" ? await Bidi.open(`ws://127.0.0.1:${port}/session`).catch(() => null) : null;
      if (bidi !== null) {
        starting("opening the Firefox session");
        await bidi.send("session.new", { capabilities: {} });
        starting("opening the Firefox tab");
        // A tab of its own: the window's first never takes the focus in sway, and a page without it rests.
        const made = await bidi.send("browsingContext.create", { type: "tab" });
        const context = Reflect.get(Reflect.get(made, "result") ?? {}, "context");
        if (typeof context !== "string") throw new Error("Firefox started but returned no tab for the visit");
        return { bidi, context, closed: firefox.exited, stop };
      }
      await Bun.sleep(250);
    }
    throw new Error(
      firefox.exitCode === null
        ? "Firefox did not open its control port in 30 seconds"
        : `Firefox exited with status ${firefox.exitCode} before opening its control port`,
    );
  } catch (e) {
    await stop();
    throw e;
  }
}

/** What stops sway and lets its folder go, while it runs: also on an interrupt, so no compositor is ever left running. */
const stopping: { now: (() => Promise<void>) | null } = { now: null };
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
  process.on(signal, () => {
    void (stopping.now?.() ?? Promise.resolve()).finally(() => process.exit(130));
  });

type MouseStep = "tapAt" | "hoverAt" | "downAt" | "moveAt" | "upAt";
type CostStep =
  | ["size", number, number, number]
  | ["phone", number, number]
  | ["eval" | "shot" | MouseStep | "click" | "key", string]
  | ["wait", number]
  | ["keyDown" | "keyUp", "d", "KeyD"];

function isCostStep(step: unknown): step is CostStep {
  if (!Array.isArray(step)) return false;
  const [kind, arg, code] = step;
  if (kind === "phone") return step.length === 3 && step.slice(1).every((n) => Number.isInteger(n) && n > 0);
  if (kind === "size") return step.length === 4 && step.slice(1).every((n) => Number.isInteger(n) && n > 0);
  if (kind === "keyDown" || kind === "keyUp") return step.length === 3 && arg === "d" && code === "KeyD";
  if (step.length !== 2) return false;
  if (kind === "wait") return typeof arg === "number" && Number.isFinite(arg) && arg >= 0;
  return (
    typeof arg === "string" &&
    arg.trim() !== "" &&
    (kind === "eval" ||
      isMouseStep(kind) ||
      kind === "click" ||
      kind === "key" ||
      (kind === "shot" && !arg.includes("/")))
  );
}

function costSteps(): CostStep[] {
  const parsed: unknown = JSON.parse(readFileSync(join(out, "steps.json"), "utf8"));
  if (!Array.isArray(parsed) || !parsed.every(isCostStep)) throw new Error("Invalid cost steps in steps.json");
  return parsed;
}

const steps = scene === "cost" ? costSteps() : [];
const init = scene === "cost" ? readFileSync(join(out, "init.js"), "utf8") : "";
const browser = await startBrowser();
const { bidi, context } = browser;
/** D pressed or let go: a real key from the browser's own input (a walk east). */
const keyD = (type: "keyDown" | "keyUp") =>
  bidi.send("input.performActions", { context, actions: [{ type: "key", id: "kb", actions: [{ type, value: "d" }] }] });
/** A page expression's value, as JSON, waited on at most `ms` milliseconds. */
async function ev<T>(expr: string, ms = COMMAND_MS): Promise<T> {
  const r = await bidi.send(
    "script.evaluate",
    { expression: `Promise.resolve(${expr}).then((v) => JSON.stringify(v))`, target: { context }, awaitPromise: true },
    ms,
  );
  const result = Reflect.get(r, "result");
  const value: unknown = Reflect.get(Reflect.get(result ?? {}, "result") ?? {}, "value");
  if (Reflect.get(result ?? {}, "type") === "exception") throw new Error(`${expr}: ${JSON.stringify(result)}`);
  return JSON.parse(typeof value === "string" ? value : "null");
}
/** Waits until a page expression holds, at most `most` seconds; says whether it did. */
async function until(expr: string, most: number): Promise<boolean> {
  for (let k = 0; k < most * 4; k++) {
    if (await ev<boolean>(`!!(${expr})`).catch(() => false)) return true;
    await Bun.sleep(250);
  }
  return false;
}

let phone = Boolean(process.env.LEAF_JOURNEY_PHONE);

/** A plan presses a key by name or taps the point found on the page. */
const KEYS: Readonly<Record<string, string>> = {
  ArrowLeft: "\uE012",
  ArrowRight: "\uE014",
  ArrowDown: "\uE015",
  Escape: "\uE00C",
  Enter: "\uE007",
};

function isMouseStep(kind: unknown): kind is MouseStep {
  return kind === "tapAt" || kind === "hoverAt" || kind === "downAt" || kind === "moveAt" || kind === "upAt";
}

async function tap(at: string, kind: MouseStep = "tapAt", ms = 30): Promise<void> {
  const p = await ev<unknown>(at);
  if (!p || typeof p !== "object" || !("x" in p) || !("y" in p) || typeof p.x !== "number" || typeof p.y !== "number")
    throw new Error("Nothing to tap");
  const pointer: object[] = [{ type: "pointerMove", x: Math.round(p.x), y: Math.round(p.y) }];
  if (kind === "downAt" || kind === "tapAt") pointer.push({ type: "pointerDown", button: 0 });
  if (kind === "tapAt") pointer.push({ type: "pause", duration: ms });
  if (kind === "upAt" || kind === "tapAt") pointer.push({ type: "pointerUp", button: 0 });
  await movePointer(pointer);
}

async function movePointer(pointer: object[]): Promise<void> {
  await bidi.send("input.performActions", {
    context,
    actions: [
      {
        type: "pointer",
        id: phone ? "touch" : "mouse",
        parameters: { pointerType: phone ? "touch" : "mouse" },
        actions: pointer,
      },
    ],
  });
}

const perform = (type: string, actions: object[]) =>
  bidi.send("input.performActions", {
    context,
    actions: [
      type === "pointer" && phone
        ? { type, id: "touch", parameters: { pointerType: "touch" }, actions }
        : { type, id: type, actions },
    ],
  });

async function journeyInput(step: Input): Promise<void> {
  const [kind, x, y] = step;
  if (kind === "shot") return picture(x);
  if (kind === "away") {
    const made = await bidi.send("browsingContext.create", { type: "tab" });
    const blank = Reflect.get(Reflect.get(made, "result") ?? {}, "context");
    if (typeof blank !== "string") throw Error("No background tab");
    try {
      await bidi.send("browsingContext.activate", { context: blank });
      await Bun.sleep(x);
    } finally {
      await bidi.send("browsingContext.close", { context: blank });
      await bidi.send("browsingContext.activate", { context });
    }
    return;
  }
  if (kind === "size" || kind === "phone") {
    phone = kind === "phone";
    await bidi.send("browsingContext.setViewport", { context, viewport: { width: x, height: y }, devicePixelRatio: 1 });
    return;
  }
  if (kind === "glide") return movePointer([{ type: "pointerMove", x: step[3], y: step[4], duration: 120 }]);
  if (kind === "pinch") {
    const [, , , from, to] = step;
    await bidi.send("input.performActions", {
      context,
      actions: [-1, 1].map((side) => ({
        type: "pointer",
        id: "finger" + side,
        parameters: { pointerType: "touch" },
        actions: [
          { type: "pointerMove", x: x + (side * from) / 2, y, duration: 0 },
          { type: "pointerDown", button: 0 },
          { type: "pointerMove", x: x + (side * to) / 2, y, duration: 160 },
          { type: "pointerUp", button: 0 },
        ],
      })),
    });
    return;
  }
  if (kind === "hoverAt") return tap(x, kind);
  if (kind === "tap") return tap(`({x:${x},y:${y}})`, "tapAt", step[3]);
  if (kind === "key" || kind === "keyDown" || kind === "keyUp") {
    const value = KEYS[x] ?? x;
    await perform(
      "key",
      (kind === "key" ? ["keyDown", "keyUp"] : [kind]).map((type) => ({ type, value })),
    );
  } else if (kind === "wheel") {
    await perform("wheel", [{ type: "scroll", x, y, deltaX: 0, deltaY: step[3], duration: 0 }]);
  } else {
    const actions: object[] = [{ type: "pointerMove", x, y, duration: 0 }];
    if (kind !== "move") actions.push({ type: kind === "down" ? "pointerDown" : "pointerUp", button: 0 });
    await perform("pointer", actions);
  }
}

async function journey(): Promise<void> {
  starting("setting up the Firefox viewport");
  const preload = process.env.DRIVE_INIT;
  if (preload)
    await bidi.send("script.addPreloadScript", { functionDeclaration: `() => {\n${readFileSync(preload, "utf8")}\n}` });
  await bidi.send("session.subscribe", {
    events: [
      "log.entryAdded",
      "browsingContext.userPromptOpened",
      ...(startup ? ["network.beforeRequestSent", "network.responseCompleted", "network.fetchError"] : []),
    ],
    contexts: [context],
  });
  await bidi.send("browsingContext.setViewport", {
    context,
    viewport: { width: w, height: h },
    devicePixelRatio: process.env.LEAF_JOURNEY_PART === "frames" ? Number(process.env.DRIVE_DPR ?? 1) : 1,
  });
  startup?.watch(ev, async () => {
    const shot = await bidi.send("browsingContext.captureScreenshot", { context });
    return Reflect.get(Reflect.get(shot, "result") ?? {}, "data");
  });
  const url = await townUrl(base);
  await bidi.send("browsingContext.navigate", { context, url, wait: "complete" });
  const { visit } = await import("./works.journey.ts");
  // When this visit takes the writer down, Firefox reports the refused socket as a JS error.
  const unavailable =
    "Firefox can’t establish a connection to the server at ws://" + new URL(url).host + "/v1/game/live?";
  const j = new Journey(ev, journeyInput, () =>
    bidi.errors.find((message) => !process.env.LEAF_JOURNEY_ROLL || !message.startsWith(unavailable)),
  );
  await visit(j);
  j.finish();
}

async function picture(name: string): Promise<void> {
  const shot = await bidi.send("browsingContext.captureScreenshot", { context });
  const data = Reflect.get(Reflect.get(shot, "result") ?? {}, "data");
  if (typeof data !== "string") throw new Error(`No screenshot for ${name}`);
  writeFileSync(join(out, `${name}.png`), Buffer.from(data, "base64"));
}

/** A timing run uses the caller's page and probes, including in its frames. */
async function cost(): Promise<void> {
  // Firefox reports exceptions in a preload as page errors, after addPreloadScript has succeeded.
  await bidi.send("session.subscribe", { events: ["log.entryAdded"], contexts: [context] });
  await bidi.send("script.addPreloadScript", { functionDeclaration: `() => {\n${init}\n}` });
  // A phone is narrower than Firefox's minimum window. Size the tab before navigation,
  // then change it between pictures without restarting the GPU or reconnecting the yard.
  const resize = (width: number, height: number, devicePixelRatio: number) =>
    bidi.send("browsingContext.setViewport", { context, viewport: { width, height }, devicePixelRatio });
  const first = steps[0];
  const sized = first?.[0] === "size" || first?.[0] === "phone";
  const [width, height, ratio] = sized ? [first[1], first[2], first[3] ?? 2] : [w, h, dpr];
  if (sized) await resize(width, height, ratio);
  await bidi.send("browsingContext.navigate", { context, url: base, wait: "complete" });
  if (
    !(await until(
      `document.hasFocus() && innerWidth === ${width} && innerHeight === ${height} && devicePixelRatio === ${ratio}`,
      5,
    ))
  )
    throw new Error(`Expected a focused ${width}x${height}@${ratio} tab`);
  if (bidi.errors.length) throw new Error(bidi.errors.join("\n"));
  for (const [kind, arg, y, scale] of steps) {
    if (kind === "size" || kind === "phone") {
      phone = kind === "phone";
      await resize(arg, y, scale ?? 2);
    } else if (kind === "key") {
      const value = KEYS[arg] ?? arg;
      await bidi.send("input.performActions", {
        context,
        actions: [
          {
            type: "key",
            id: "keys",
            actions: [
              { type: "keyDown", value },
              { type: "keyUp", value },
            ],
          },
        ],
      });
    } else if (kind === "wait") await Bun.sleep(arg);
    else if (isMouseStep(kind)) await tap(arg, kind);
    else if (kind === "click")
      await tap(
        `(() => { const r = document.querySelector(${JSON.stringify(arg)})?.getBoundingClientRect(); return r ? {x:r.x+r.width/2,y:r.y+r.height/2} : null; })()`,
      );
    else if (kind === "eval") console.log(JSON.stringify(await ev<unknown>(arg, seconds * 1000 + COMMAND_MS)));
    else if (kind === "shot") await picture(arg);
    else await keyD(kind);
    if (bidi.errors.length) throw new Error(bidi.errors.join("\n"));
  }
}

async function play(): Promise<void> {
  if (scene === "court") return court();
  await bidi.send("browsingContext.navigate", {
    context,
    url: `${base}/sign-in?return_to=${encodeURIComponent(`${base}/play/works-tour/tour.html`)}`,
    wait: "complete",
  });
  if (!(await until("window.works", 60))) throw new Error("The yard never opened");
  await Bun.sleep(3000);
}

/**
 * `court`: the Map over the home's court (`COURT`, a world point; Owl Rise's lane by Fair Lane unless
 * given), a picture at each zoom asked (`ZOOMS`, 1, 2 and 3 unless given) once its yards have come, in
 * `<out-dir>/court-z<zoom>.png`; the recording after is of the last.
 */
async function court(): Promise<void> {
  await bidi.send("browsingContext.navigate", {
    context,
    url: `${base}/sign-in?return_to=${encodeURIComponent(`${base}/play/works-tour/tour.html`)}`,
    wait: "complete",
  });
  if (
    !(await until(
      `typeof window.worksCountryAt === "function" && [...document.querySelectorAll("button")].some((b) => b.textContent?.trim() === "Map")`,
      60,
    ))
  )
    throw new Error("The country never opened");
  await ev(`([...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Map")?.click(), true)`);
  await Bun.sleep(1500);
  const [x = 2482, y = 1740] = (process.env.COURT ?? "2482,1740").split(",").map(Number);
  for (const z of (process.env.ZOOMS ?? "1,2,3").split(",").map(Number)) {
    await ev(
      `(() => { for (let i = 0; i < 16 && works.state().z < ${z}; i++) works.zoom(1); for (let i = 0; i < 16 && works.state().z > ${z}; i++) works.zoom(-1); worksCountryAt(${x}, ${y}); return true; })()`,
    );
    await Bun.sleep(5000);
    const shot = await bidi.send("browsingContext.captureScreenshot", { context });
    const data = Reflect.get(Reflect.get(shot, "result") ?? {}, "data");
    if (typeof data === "string") writeFileSync(join(out, `court-z${z}.png`), Buffer.from(data, "base64"));
  }
}

async function clips(frames: number): Promise<void> {
  const hz = Number(process.env.REFRESH ?? 60);
  await ev("window.works.noLowering()");
  await ev("window.works.hold(true)");
  const scale = await ev<number>("window.works.player().then((f) => f.resolution.scale)");
  const dir = join(out, `clip-${scale}`);
  mkdirSync(dir, { recursive: true });
  await keyD("keyDown");
  for (let k = 0; k < frames; k++) {
    await ev(`window.works.frame(${1 / hz})`);
    const shot = await bidi.send("browsingContext.captureScreenshot", { context });
    const data = Reflect.get(Reflect.get(shot, "result") ?? {}, "data");
    if (typeof data === "string")
      writeFileSync(join(dir, `${String(k).padStart(4, "0")}.png`), Buffer.from(data, "base64"));
  }
  await keyD("keyUp");
  console.log(`clip at ${scale} to an art pixel: ${frames} frames in ${dir}`);
}

const run = async (): Promise<void> => {
  if (process.env.LEAF_JOURNEY) return journey();
  if (scene === "cost") return cost();
  await play();
  // What the review sets on the page first: the pixel cap lifted, or no lowering.
  if (process.env.BEFORE) console.log(`before: ${JSON.stringify(await ev<unknown>(process.env.BEFORE))}`);
  // Measured only as a player's page is: refused, with what is not, else (`as-players.ts`).
  // `NO_WORKERS=1` with `TOUR_QUERY=&workers=0`: a page given no land workers, measured as such.
  const asked: Asked = {
    screen: { w, h, dpr: 1 },
    ...(process.env.NO_WORKERS ? { workers: false } : {}),
  };
  const facts = await ev<PlayerFacts>("window.works.player()");
  const wrong = notAsPlayers(facts, asked);
  if (wrong.length > 0)
    throw new Error(`The page is not as a player's: ${wrong.join("; ")}. Nothing recorded would be a player's.`);
  // Every table says the state of the page it is of.
  console.log(`The page: ${stateOf(facts)}.`);
  // A clip instead of a recording; either way the browser is ended below, as every run's is.
  if (process.env.CLIP) await clips(Number(process.env.CLIP));
  else {
    const recording = ev<Recording>(`window.works.record(${seconds * 1000})`, seconds * 1000 + COMMAND_MS);
    // A walk is D held, a real key from the browser's own input, for the whole recording.
    if (scene === "walk") await keyD("keyDown");
    const { clock, rows } = await recording;
    if (scene === "walk") await keyD("keyUp");
    // What the review reads of the page once it has recorded (`AFTER=<expression>`): the floor's counts, say.
    if (process.env.AFTER) {
      const read = await ev<unknown>(process.env.AFTER).catch((e: unknown) => `not read (${String(e).slice(0, 80)})`);
      console.log(`after: ${JSON.stringify(read)}`);
    }
    const late = framesNotAsPlayers(rows, asked);
    // A refused recording kept for what it shows of a page not as a player's, under a name that says so.
    if (late.length > 0 && process.env.KEEP)
      writeFileSync(join(out, "refused-frames.json"), JSON.stringify({ clock, rows }, null, 1));
    if (late.length > 0) throw new Error(`The recording is not of a player's page: ${late.join("; ")}.`);
    writeFileSync(join(out, "frames.json"), JSON.stringify({ clock, rows }, null, 1));
    const shot = await bidi.send("browsingContext.captureScreenshot", { context });
    const data = Reflect.get(Reflect.get(shot, "result") ?? {}, "data");
    if (typeof data === "string") writeFileSync(join(out, "end.png"), Buffer.from(data, "base64"));
    const dts = rows.map((r) => r.dt).toSorted((a, b) => a - b);
    const q = (p: number): number => dts[Math.min(dts.length - 1, Math.floor(p * dts.length))] ?? 0;
    const start = rows[0]?.t ?? 0;
    console.log(
      `${scene} at ${w}x${h}: ${rows.length} frames in ${seconds} s of the ${clock} clock; dt p50 ${q(0.5).toFixed(1)} p95 ${q(0.95).toFixed(1)} max ${q(1).toFixed(1)} ms`,
    );
    for (const r of rows.filter((x) => x.dt > 20)) {
      const parts = Object.entries(r.parts)
        .toSorted((a, b) => b[1] - a[1])
        .map(([k, v]) => `${k} ${v.toFixed(1)}`)
        .join(", ");
      console.log(
        `  +${(r.t - start).toFixed(0)} ms: ${r.dt.toFixed(1)} ms, z ${r.z}, picture ${r.picture.join("x")} at ${r.scale} to an art pixel, card ${r.behind === null ? "-" : r.behind ? "behind" : "done"}, floor waiting ${r.waiting ?? "-"}: ${parts}`,
      );
    }
    // Each step back or coming back, and the frames in the half second after it: from the frame it
    // happened in (a row's `dt` runs from its frame's start to the next's, so a step made by the frame's
    // own work, as a crossing's is, is in the row that began before it), then each after.
    console.log(`frames and the end's picture in ${out}`);
    // A row's `t` is on the page's clock; a profile's times are from the epoch.
    if (process.env.PROFILE !== undefined)
      console.log(`the page's clock began at ${await ev<number>("performance.timeOrigin")} ms from the epoch`);
  }
};

try {
  await run();
} finally {
  // Closed by itself, Firefox writes its profiler's profile as it goes (`PROFILE`): the rig's own Firefox is waited for.
  if (process.env.PROFILE !== undefined) {
    await bidi.send("browser.close", {}, 20_000).catch(() => null);
    await Promise.race([browser.closed, Bun.sleep(20_000)]);
  }
  bidi.close();
  await browser.stop();
}
process.exit(0);
