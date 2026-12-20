import { mkdirSync, rmSync } from "node:fs";
import { resolve as fullPath } from "node:path";

import { audit } from "./audit.ts";
import { testBrowser } from "./browser.ts";
import { gcStart } from "./gc.ts";
import { startup } from "./journey-start.ts";
import { Journey, starting, townUrl } from "./journey.ts";

type Step =
  | ["away", number]
  | ["size" | "tap", number, number, number?]
  | ["wait", number]
  | ["phone", number, number]
  | ["tapAt" | "tapIf" | "hoverAt" | "navigate", string]
  | ["down" | "move" | "up", number, number]
  | ["downAt" | "moveAt" | "upAt", string]
  | ["finger", "down" | "move" | "up", string]
  | ["wheel", number, number, number]
  | ["wheelAt", string, number]
  | ["pinch" | "glide", number, number, number, number]
  | ["look", string, number]
  | ["panTo", string]
  | ["click", string]
  | ["key" | "keyDown" | "keyUp", string, string?]
  | ["hold", string, number, string?]
  | ["shot", string]
  | ["record", string, number]
  | ["profile", string, number]
  | ["audit", string?]
  | ["media", string, string]
  | ["eval", string];

function keyDown(key: string, at?: string): { type: string; key: string; code: string; text: string } {
  const text = key === "Enter" ? "\r" : key.length === 1 ? key : "";
  const code =
    at ??
    (key === " " ? "Space" : /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key);
  return { type: text ? "keyDown" : "rawKeyDown", key, code, text };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function isStep(v: unknown): v is Step {
  if (!Array.isArray(v)) return false;
  const [kind, a, b, c, d] = v as unknown[];
  if (kind === "wheel") return [a, b, c].every((n) => typeof n === "number");
  if (kind === "wheelAt") return typeof a === "string" && typeof b === "number";
  if (kind === "pinch" || kind === "glide") return [a, b, c, d].every((n) => typeof n === "number");
  if (kind === "look" || kind === "record" || kind === "profile") return typeof a === "string" && typeof b === "number";
  if (kind === "panTo") return typeof a === "string";
  if (kind === "size" || kind === "tap")
    return typeof a === "number" && typeof b === "number" && (c === undefined || typeof c === "number");
  if (kind === "phone" || kind === "down" || kind === "move" || kind === "up")
    return typeof a === "number" && typeof b === "number";
  if (kind === "wait") return typeof a === "number";
  if (kind === "hold")
    return typeof a === "string" && typeof b === "number" && (c === undefined || typeof c === "string");
  if (kind === "key" || kind === "keyDown" || kind === "keyUp")
    return typeof a === "string" && (b === undefined || typeof b === "string");
  if (kind === "finger") return (a === "down" || a === "move" || a === "up") && typeof b === "string";
  if (kind === "audit") return a === undefined || typeof a === "string";
  if (kind === "media") return typeof a === "string" && typeof b === "string";
  return (
    (kind === "key" ||
      kind === "shot" ||
      kind === "eval" ||
      kind === "tapAt" ||
      kind === "tapIf" ||
      kind === "navigate" ||
      kind === "hoverAt" ||
      kind === "click" ||
      kind === "downAt" ||
      kind === "moveAt" ||
      kind === "upAt") &&
    typeof a === "string"
  );
}

const [url, outDir, stepsPath, siteDir] = process.argv.slice(2);
if (!url || !outDir || !stepsPath) throw new Error("usage: drive.ts <url> <out-dir> <steps.json> [<site-dir>]");
const playing = stepsPath.endsWith(".play.ts");
const visiting = playing || stepsPath.endsWith(".journey.ts");
if (playing && (process.env.DRIVE_INIT || startup)) throw Error("A playthrough must run on the unmodified page");
const parsed: unknown = visiting ? [] : await Bun.file(stepsPath).json();
if (!Array.isArray(parsed) || !parsed.every(isStep)) throw new Error("steps must be a list of steps");
const steps: Step[] = parsed;
mkdirSync(outDir, { recursive: true });

const paced = process.env["DRIVE_PACED"] === "1";
const quiet = paced || Boolean(process.env["DRIVE_INIT"]);
// On Linux, ANGLE's GL backend opens the default X display even in headless mode. Vulkan needs no X server.
const angle = process.env["DRIVE_ANGLE"] ?? (process.platform === "linux" ? "vulkan" : "gl");
const fixedPort = Number(process.env["DRIVE_PORT"]) || 0;
const {
  browser,
  home,
  profile: profileDir,
  startupDeadline,
} = testBrowser({
  engine: "chromium",
  port: fixedPort,
  pipeErrors: true,
  args: [
    "--hide-scrollbars",
    // `DRIVE_ANGLE=swiftshader` draws on the CPU, as a slow phone's card is timed here; the machine's card otherwise.
    `--use-angle=${angle}`,
    ...(angle === "vulkan" ? ["--enable-features=Vulkan"] : []),
    ...(angle === "swiftshader" ? ["--enable-unsafe-swiftshader"] : []),
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--disable-background-timer-throttling",
    // `DRIVE_PACED=1` keeps frames at the screen's 60 a second, as a player's are, with no extension's tab before the
    // page's (one opens in every new profile here, and the page is then not the first tab); uncapped otherwise.
    ...(quiet ? ["--disable-extensions", "--disable-background-networking"] : []),
    ...(paced ? [] : ["--disable-gpu-vsync", "--disable-frame-rate-limit"]),
    "about:blank",
  ],
});
const said = new Response(browser.stderr).text();
process.on("exit", () => {
  browser.kill();
});

async function target(): Promise<{ address: string; port: number }> {
  try {
    // Let Chrome bind its own port and announce it in this launch's private
    // profile. Until then there is no listener to ask for a tab.
    const port = fixedPort || Number.parseInt(await Bun.file(fullPath(profileDir, "DevToolsActivePort")).text(), 10);
    if (!port) throw new Error("waiting for Chromium's port");
    // Paced, the browser's own first tab: headless Chromium gives a tab opened after it a frame a second.
    const res = quiet
      ? await fetch(`http://127.0.0.1:${port}/json/list`)
      : await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
    const got: unknown = await res.json();
    const info = Array.isArray(got) ? got.find((t) => isRecord(t) && t.type === "page") : got;
    if (isRecord(info) && typeof info.webSocketDebuggerUrl === "string")
      return { address: info.webSocketDebuggerUrl, port };
    throw new Error("no socket address");
  } catch (e) {
    if (browser.exitCode !== null || performance.now() >= startupDeadline) {
      browser.kill();
      console.error((await said).slice(-2000));
      throw e;
    }
    await Bun.sleep(100);
    return target();
  }
}

if (visiting) starting("waiting for Chromium’s control port");
const { address, port: debugPort } = await target();
if (visiting) starting("opening the Chromium session and setting its viewport");
const ws = new WebSocket(address);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map<number, (v: unknown) => void>();
let journey: Journey | undefined;
let fault: string | undefined;
/** Where the screencast's frames go during startup or a `record` step. */
const screencast: { frame: ((frame: Record<string, unknown>) => void) | null } = { frame: null };

let loaded: (() => void) | undefined;
ws.addEventListener("message", (e) => {
  const msg: unknown = JSON.parse(String(e.data));
  if (!isRecord(msg)) return;
  startup?.event(msg.method, msg.params);
  if (
    visiting &&
    ["Page.javascriptDialogOpening", "Runtime.exceptionThrown", "Inspector.targetCrashed"].includes(String(msg.method))
  )
    fault = String(msg.method);
  if (visiting && msg.method === "Runtime.consoleAPICalled" && isRecord(msg.params) && msg.params.type === "error")
    fault = "console.error";
  if (msg.method === "Page.loadEventFired") loaded?.();
  if (typeof msg.id === "number") {
    pending.get(msg.id)?.(msg.result);
    pending.delete(msg.id);
  } else if (msg.method === "Fetch.requestPaused" && isRecord(msg.params)) void answer(msg.params);
  else if (msg.method === "Page.screencastFrame" && isRecord(msg.params)) screencast.frame?.(msg.params);
});
const send = (method: string, params: Record<string, unknown> = {}): Promise<unknown> =>
  new Promise((resolve) => {
    const n = ++id;
    pending.set(n, resolve);
    ws.send(JSON.stringify({ id: n, method, params }));
  });

async function answer(paused: Record<string, unknown>): Promise<void> {
  const request = isRecord(paused.request) ? paused.request : {};
  const path = decodeURIComponent(new URL(String(request.url)).pathname);
  const file = Bun.file(`${siteDir}${path === "/" ? "/index.html" : path}`);
  const found = !path.includes("..") && (await file.exists());
  await send("Fetch.fulfillRequest", {
    requestId: paused.requestId,
    responseCode: found ? 200 : 404,
    responseHeaders: [{ name: "Content-Type", value: found ? file.type : "text/plain" }],
    body: found ? Buffer.from(await file.arrayBuffer()).toString("base64") : "",
  });
}

let phone = visiting ? Boolean(process.env.LEAF_JOURNEY_PHONE) : process.env.DRIVE_TOUCH === "1";
const metrics = (w: number, h: number, ratio = 1): Promise<unknown> =>
  send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: ratio, mobile: phone });

await send("Page.enable");
if (visiting) {
  journey = new Journey(
    async (expression) => {
      const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (!isRecord(result) || !isRecord(result.result) || result.exceptionDetails)
        throw Error("Cannot read " + expression.slice(0, 200));
      return result.result.value;
    },
    run,
    () => fault,
  );
  await send("Runtime.enable");
}
await send("Page.bringToFront");
if (phone) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
await send("Emulation.setFocusEmulationEnabled", { enabled: true });
const init = process.env["DRIVE_INIT"];
if (init) await send("Page.addScriptToEvaluateOnNewDocument", { source: await Bun.file(init).text() });
const cores = Number(process.env["DRIVE_CORES"]);
if (cores > 0) await send("Emulation.setHardwareConcurrencyOverride", { hardwareConcurrency: cores });
const cpu = Number(process.env["DRIVE_CPU"] ?? 1);
if (cpu !== 1 && !isRecord(await send("Emulation.setCPUThrottlingRate", { rate: cpu })))
  throw new Error("Cannot throttle Chromium's CPU");
const [width = 1440, height = 900] = (process.env["DRIVE_SIZE"] ?? "1440x900").split("x").map(Number);
await metrics(width, height, Number(process.env["DRIVE_DPR"] ?? 1));
if (init) await send("Performance.enable");
if (siteDir) await send("Fetch.enable", { patterns: [{ urlPattern: `${new URL(url).origin}/*` }] });
if (visiting) {
  if (startup) {
    await send("Network.enable");
    // A CDP screenshot can straddle navigation or resize the emulated phone
    // mid-tap. Keep frames the compositor already sends, without awaiting one.
    screencast.frame = (frame) => {
      void send("Page.screencastFrameAck", { sessionId: frame.sessionId });
      startup?.frame(frame.data);
    };
    startup.onStop = () => {
      void send("Page.stopScreencast");
      screencast.frame = null;
    };
    void send("Page.startScreencast", { format: "png", maxWidth: 960, maxHeight: 960 });
    startup.watch(async (expression) => {
      const result = await send("Runtime.evaluate", { expression, returnByValue: true });
      return isRecord(result) && isRecord(result.result) ? result.result.value : null;
    });
  }
  await navigate(await townUrl(url));
} else if (steps[0]?.[0] !== "navigate") {
  await send("Page.navigate", { url });
  await Bun.sleep(1500);
}

async function navigate(destination: string) {
  const ready = new Promise<void>((resolve) => {
    loaded = resolve;
  });
  await send("Page.navigate", { url: destination });
  await ready;
}

async function tap(x: number, y: number, ms = phone ? 75 : 30): Promise<void> {
  if (phone) {
    // A busy renderer can acknowledge touchStart after the long-press threshold.
    // Time the lift from dispatch and wait for both replies before the next input.
    await Promise.all([mouse("down", x, y), Bun.sleep(ms).then(() => mouse("up", x, y))]);
    return;
  }
  const at = { x: Math.round(x), y: Math.round(y), button: "left", clickCount: 1 };
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...at });
  await Bun.sleep(ms);
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at });
}

const MOUSE = { down: "mousePressed", move: "mouseMoved", up: "mouseReleased" } as const;
const TOUCH = { down: "touchStart", move: "touchMove", up: "touchEnd" } as const;

async function mouse(part: keyof typeof MOUSE, x: number, y: number): Promise<void> {
  if (phone) {
    await send("Input.dispatchTouchEvent", {
      type: TOUCH[part],
      touchPoints: part === "up" ? [] : [{ x, y, id: 1, radiusX: 9, radiusY: 9 }],
    });
    return;
  }
  const at = { x: Math.round(x), y: Math.round(y), button: "left", buttons: part === "up" ? 0 : 1, clickCount: 1 };
  if (part === "down") await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at, buttons: 0 });
  await send("Input.dispatchMouseEvent", { type: MOUSE[part], ...at });
}

async function where(expression: string): Promise<{ x: number; y: number }> {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true });
  const value = isRecord(res) && isRecord(res.result) ? res.result.value : null;
  if (!isRecord(value) || typeof value.x !== "number" || typeof value.y !== "number")
    throw new Error(`no point for ${expression}`);
  return { x: value.x, y: value.y };
}

async function wheel(x: number, y: number, deltaY: number): Promise<void> {
  const at = { x: Math.round(x), y: Math.round(y) };
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
  await send("Input.dispatchMouseEvent", { type: "mouseWheel", ...at, deltaX: 0, deltaY });
}

/** Two fingers about (`cx`, `cy`), level, `from` apart, moved `to` apart in eight moves, then lifted. */
async function pinch(cx: number, cy: number, from: number, to: number): Promise<void> {
  const fingers = (d: number): { x: number; y: number; id: number }[] => [
    { x: Math.round(cx - d / 2), y: Math.round(cy), id: 1 },
    { x: Math.round(cx + d / 2), y: Math.round(cy), id: 2 },
  ];
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(from) });
  for (let i = 1; i <= 8; i++) {
    // oxlint-disable-next-line no-await-in-loop -- one move after another, as fingers make them
    await Bun.sleep(16);
    // oxlint-disable-next-line no-await-in-loop -- one move after another, as fingers make them
    await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(from + ((to - from) * i) / 8) });
  }
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** Where a page expression looked, and its scale there. */
async function looked(expression: string): Promise<{ x: number; y: number; scale: number }> {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true });
  const value = isRecord(res) && isRecord(res.result) ? res.result.value : null;
  if (!isRecord(value) || typeof value.x !== "number" || typeof value.y !== "number" || typeof value.scale !== "number")
    throw new Error(`no {x, y, scale} for ${expression}`);
  return { x: value.x, y: value.y, scale: value.scale };
}

/** How far a scale is from the one asked, as steps are spaced: by ratio (0 asks for the furthest out). */
const off = (scale: number, want: number): number => (want > 0 ? Math.abs(Math.log(scale / want)) : scale);

/** The wheel turned over the place a step at a time, to the step nearest `want` (`["look", …]`). */
async function lookTo(expression: string, want: number): Promise<void> {
  // A step eases in over a moment; the next is only taken, and the scale only read, after it.
  // Each step read once it has landed: the scale moved off the one before, then the same over two reads 250 ms apart
  // (3 s at most). A fixed read 400 ms after the wheel stopped short of the step asked on a page slow to draw.
  const turn = async (x: number, y: number, dy: number): Promise<{ x: number; y: number; scale: number }> => {
    const before = await looked(expression);
    await wheel(x, y, dy);
    const until = Date.now() + 3000;
    let last = before;
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- read again until the step has landed
      await Bun.sleep(250);
      // oxlint-disable-next-line no-await-in-loop -- read again until the step has landed
      const now = await looked(expression);
      const held = now.scale === last.scale && now.x === last.x && now.y === last.y;
      if ((now.scale !== before.scale && held) || Date.now() > until) return now;
      last = now;
    }
  };
  let at = await looked(expression);
  for (let n = 0; n < 64 && off(at.scale, want) > 1e-3; n++) {
    const dy = want > at.scale ? -100 : 100;
    // oxlint-disable-next-line no-await-in-loop -- a step at a time, each read before the next
    const next = await turn(at.x, at.y, dy);
    if (next.scale === at.scale) break;
    if ((next.scale - want) * (at.scale - want) < 0) {
      // Past it: keep whichever of the two steps is nearer.
      // oxlint-disable-next-line no-await-in-loop -- the step back is the last
      at = off(next.scale, want) < off(at.scale, want) ? next : await turn(next.x, next.y, -dy);
      break;
    }
    at = next;
  }
  console.log(JSON.stringify(at));
}

/**
 * The page as it plays for `ms` (`["record", name, ms]`): its frames as JPEGs in `<out>/<name>/`, and
 * `frames.txt`, each frame and how long it showed, for `ffmpeg -f concat -i frames.txt <name>.mp4`.
 */
async function record(name: string, during: number | (() => Promise<void>)): Promise<void> {
  const dir = `${outDir}/${name}`;
  mkdirSync(dir, { recursive: true });
  const shown: { file: string; at: number }[] = [];
  const writes: Promise<number>[] = [];
  screencast.frame = (f) => {
    void send("Page.screencastFrameAck", { sessionId: f.sessionId });
    const at = isRecord(f.metadata) && typeof f.metadata.timestamp === "number" ? f.metadata.timestamp : 0;
    if (typeof f.data !== "string") return;
    const file = `${String(shown.length).padStart(5, "0")}.jpg`;
    shown.push({ file, at });
    writes.push(Bun.write(`${dir}/${file}`, Buffer.from(f.data, "base64")));
  };
  const opts = typeof during === "number" ? { quality: 70, maxWidth: 960, maxHeight: 960 } : { quality: 94 };
  await send("Page.startScreencast", { format: "jpeg", ...opts, everyNthFrame: 2 });
  try {
    if (typeof during === "number") await Bun.sleep(during);
    else await during();
  } finally {
    await send("Page.stopScreencast");
    screencast.frame = null;
    await Promise.all(writes);
    const list = shown.map(
      (s, i) =>
        `file '${s.file}'\noption framerate 1000\nduration ${Math.max(0.001, (shown[i + 1]?.at ?? s.at + 0.05) - s.at).toFixed(6)}`,
    );
    await Bun.write(`${dir}/frames.txt`, `${list.join("\n")}\n`);
    console.log(`${dir}: ${shown.length} frames`);
  }
}

/** `d`, no further from 0 than `m`. */
const within = (d: number, m: number): number => Math.max(-m, Math.min(m, d));

/**
 * The mouse dragged over the page, nothing in hand, until the point a page expression says (CSS pixels, read again
 * after each drag) is at the middle of the window (`["panTo", …]`): each drag from the middle, clear of the bars round
 * the edges, at most a third of the window across and a sixth down (the bars over the top and foot stay clear), in eight
 * moves, as a hand drags; none once there.
 */
async function panTo(expression: string): Promise<void> {
  const size = await where("({ x: innerWidth, y: innerHeight })");
  const mid = { x: size.x / 2, y: size.y / 2 };
  const most = { x: size.x / 3, y: size.y / 6 };
  for (let n = 0; n < 80; n++) {
    // oxlint-disable-next-line no-await-in-loop -- a drag at a time, the point read again after each
    const p = await where(expression);
    if (Math.hypot(p.x - mid.x, p.y - mid.y) < 3) break;
    const to = { x: mid.x + within(mid.x - p.x, most.x), y: mid.y + within(mid.y - p.y, most.y) };
    // oxlint-disable-next-line no-await-in-loop -- one move after another, as a hand makes them
    await mouse("down", mid.x, mid.y);
    for (let i = 1; i <= 8; i++) {
      // oxlint-disable-next-line no-await-in-loop -- one move after another, as a hand makes them
      await Bun.sleep(16);
      // oxlint-disable-next-line no-await-in-loop -- one move after another, as a hand makes them
      await mouse("move", mid.x + ((to.x - mid.x) * i) / 8, mid.y + ((to.y - mid.y) * i) / 8);
    }
    // oxlint-disable-next-line no-await-in-loop -- one move after another, as a hand makes them
    await mouse("up", to.x, to.y);
    // oxlint-disable-next-line no-await-in-loop -- the view settles before the point is read again
    await Bun.sleep(250);
  }
}

/** Total time on the renderer's main thread, including a same-origin frame and the town outside it. */
async function tasks(): Promise<number> {
  const got = await send("Performance.getMetrics");
  const task =
    isRecord(got) && Array.isArray(got.metrics)
      ? got.metrics.find((m: unknown) => isRecord(m) && m.name === "TaskDuration")
      : null;
  if (!isRecord(task) || typeof task.value !== "number") throw new Error("Missing TaskDuration");
  return task.value;
}

async function evaluate(expression: string) {
  const res = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  const threw = isRecord(res) && isRecord(res.exceptionDetails) ? res.exceptionDetails : null;
  if (threw) {
    const description = isRecord(threw.exception) ? threw.exception.description : null;
    throw new Error(
      `eval ${expression.slice(0, 80)}: ${typeof description === "string" ? description : String(threw.text)}`,
    );
  }
  return isRecord(res) && isRecord(res.result) ? res.result.value : res;
}

async function run(step: Step): Promise<void> {
  switch (step[0]) {
    case "away": {
      // Focus emulation keeps an occluded document visible to the game.
      await send("Emulation.setFocusEmulationEnabled", { enabled: false });
      const blank = await send("Target.createTarget", { url: "about:blank" });
      if (!isRecord(blank) || typeof blank.targetId !== "string") throw Error("No background tab");
      try {
        await send("Target.activateTarget", { targetId: blank.targetId });
        const hidden = await send("Runtime.evaluate", { expression: "document.hidden", returnByValue: true });
        if (!isRecord(hidden) || !isRecord(hidden.result) || !hidden.result.value)
          throw Error("Game tab still visible");
        await Bun.sleep(step[1]);
      } finally {
        await send("Target.closeTarget", { targetId: blank.targetId });
        await send("Page.bringToFront");
        await send("Emulation.setFocusEmulationEnabled", { enabled: true });
      }
      return;
    }
    case "down":
    case "move":
    case "up":
      return mouse(step[0], step[1], step[2]);
    case "glide": {
      // Keep moving even when the previous event is waiting on a slow paint.
      const [, x, y, toX, toY] = step;
      await Promise.all(
        Array.from({ length: 6 }, async (_, i) => {
          await Bun.sleep(20 * (i + 1));
          await send("Input.dispatchMouseEvent", {
            type: "mouseMoved",
            buttons: 0,
            x: Math.round(x + ((toX - x) * (i + 1)) / 6),
            y: Math.round(y + ((toY - y) * (i + 1)) / 6),
          });
        }),
      );
      return;
    }
    case "hoverAt": {
      const { x, y } = await where(step[1]);
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: Math.round(x), y: Math.round(y), buttons: 0 });
      return;
    }
    case "downAt":
    case "moveAt":
    case "upAt": {
      const at = await where(step[1]);
      return mouse(step[0] === "downAt" ? "down" : step[0] === "moveAt" ? "move" : "up", at.x, at.y);
    }
    case "finger": {
      const at = await where(step[2]);
      const point = { x: Math.round(at.x), y: Math.round(at.y), id: 1 };
      await send("Input.dispatchTouchEvent", { type: TOUCH[step[1]], touchPoints: step[1] === "up" ? [] : [point] });
      return;
    }
    case "wheel":
      return wheel(step[1], step[2], step[3]);
    case "wheelAt": {
      const at = await where(step[1]);
      return wheel(at.x, at.y, step[2]);
    }
    case "pinch":
      return pinch(step[1], step[2], step[3], step[4]);
    case "look":
      return lookTo(step[1], step[2]);
    case "panTo":
      return panTo(step[1]);
    case "phone":
    case "size":
      if (phone !== (step[0] === "phone")) {
        phone = step[0] === "phone";
        await send("Emulation.setTouchEmulationEnabled", { enabled: phone, maxTouchPoints: 5 });
      }
      await metrics(step[1], step[2], phone ? 2 : step[3]);
      if (!visiting) await Bun.sleep(300);
      return;
    case "wait":
      await Bun.sleep(step[1]);
      return;
    case "tap":
      return tap(step[1], step[2], step[3]);
    case "navigate":
      return navigate(step[1]);
    case "tapIf":
    case "tapAt":
    case "click": {
      const expression =
        step[0] === "click"
          ? `(() => { const r = document.querySelector(${JSON.stringify(step[1])})?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`
          : step[1];
      const value = await evaluate(expression);
      if (step[0] === "tapIf" && value === null) return;
      if (!isRecord(value) || typeof value.x !== "number" || typeof value.y !== "number")
        throw new Error(`nothing to tap for ${step[1]}`);
      return tap(value.x, value.y);
    }
    case "keyDown":
    case "keyUp":
    case "key": {
      const down = keyDown(step[1], step[2]);
      if (step[0] !== "keyUp") await send("Input.dispatchKeyEvent", down);
      if (step[0] !== "keyDown")
        await send("Input.dispatchKeyEvent", { type: "keyUp", key: down.key, code: down.code });
      return;
    }
    case "hold": {
      const [, key, ms, at] = step;
      const down = keyDown(key, at);
      const { code } = down;
      await send("Input.dispatchKeyEvent", down);
      for (let held = 33; held < ms; held += 33) {
        // oxlint-disable-next-line no-await-in-loop -- one repeat after another, as a held key makes them
        await Bun.sleep(33);
        // oxlint-disable-next-line no-await-in-loop -- one repeat after another, as a held key makes them
        await send("Input.dispatchKeyEvent", { ...down, autoRepeat: true });
      }
      await send("Input.dispatchKeyEvent", { type: "keyUp", key, code });
      return;
    }
    case "media":
      await send("Emulation.setEmulatedMedia", { features: [{ name: step[1], value: step[2] }] });
      return;
    case "audit": {
      const lines = await audit(send);
      console.log(lines.join("\n"));
      if (step[1]) await Bun.write(`${outDir}/${step[1]}.txt`, `${lines.join("\n")}\n`);
      return;
    }
    case "eval": {
      const before = init ? await tasks() : null;
      const value = await evaluate(step[1]);
      if (before !== null && isRecord(value) && "frames" in value) value.taskMs = ((await tasks()) - before) * 1000;
      console.log(JSON.stringify(value));
      return;
    }
    case "record":
      return record(step[1], step[2]);
    case "profile":
      return profile(step[1], step[2]);
    case "shot": {
      // A page that draws with WebGL hands over a finished frame itself; a screenshot taken from outside can land in the middle of one.
      const own = await send("Runtime.evaluate", {
        expression: step[1].startsWith("ui-")
          ? "null"
          : step[1].startsWith("yard-")
            ? "window.works && window.works.shot ? window.works.shot() : null"
            : "window.grove && window.grove.snap ? window.grove.snap() : null",
        awaitPromise: true,
        returnByValue: true,
      });
      const png = isRecord(own) && isRecord(own.result) ? own.result.value : null;
      if (typeof png === "string" && png.startsWith("data:image/png;base64,")) {
        await Bun.write(`${outDir}/${step[1]}.png`, Buffer.from(png.slice(22), "base64"));
        console.log(`${outDir}/${step[1]}.png`);
        return;
      }
      const shot = await send("Page.captureScreenshot", { format: "png" });
      if (!isRecord(shot) || typeof shot.data !== "string") throw new Error("no screenshot");
      await Bun.write(`${outDir}/${step[1]}.png`, Buffer.from(shot.data, "base64"));
      console.log(`${outDir}/${step[1]}.png`);
    }
  }
}

/** A sampled CPU profile node, as the browser's profiler gives it. */
interface ProfileNode {
  readonly id: number;
  readonly callFrame: { readonly functionName: string; readonly url: string; readonly lineNumber: number };
}
const isProfile = (v: unknown): v is { nodes: ProfileNode[]; samples: number[]; timeDeltas: number[] } =>
  isRecord(v) && Array.isArray(v.nodes) && Array.isArray(v.samples) && Array.isArray(v.timeDeltas);

/**
 * The page's main thread sampled by the browser's own profiler for `ms` (every 100 µs), into `<name>.cpuprofile` (open it
 * in the browser's DevTools), with the 30 functions that spent the most time themselves said and kept in `<name>.txt`.
 */
async function profile(name: string, during: number | (() => Promise<void>)): Promise<void> {
  await send("Profiler.enable");
  await send("Profiler.setSamplingInterval", { interval: 100 });
  await send("Profiler.start");
  if (typeof during === "number") await Bun.sleep(during);
  else await during();
  const res = await send("Profiler.stop");
  const got = isRecord(res) ? res.profile : null;
  if (!isProfile(got)) throw new Error("the profiler gave no profile");
  await Bun.write(`${outDir}/${name}.cpuprofile`, JSON.stringify(got));
  const own = new Map<number, number>();
  got.samples.forEach((n, k) => own.set(n, (own.get(n) ?? 0) + (got.timeDeltas[k] ?? 0)));
  const byFn = new Map<string, number>();
  for (const node of got.nodes) {
    const { functionName, url: source, lineNumber } = node.callFrame;
    const key = `${functionName || "(anonymous)"} ${source.split("/").at(-1) ?? ""}:${lineNumber + 1}`;
    byFn.set(key, (byFn.get(key) ?? 0) + (own.get(node.id) ?? 0));
  }
  const lines = [...byFn]
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, 30)
    .map(([key, us]) => `${(us / 1000).toFixed(1).padStart(8)} ms  ${key}`);
  await Bun.write(`${outDir}/${name}.txt`, `${lines.join("\n")}\n`);
  console.log(JSON.stringify({ profile: name, top: lines.slice(0, 12) }));
}

/** A hardware proof needs the renderer Chromium actually gave this tab. */
async function requireCard(): Promise<void> {
  const result = await send("Runtime.evaluate", {
    expression: `(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      if (!gl) return "no WebGL 2";
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      const name = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return name;
    })()`,
    returnByValue: true,
  });
  const name = isRecord(result) && isRecord(result.result) ? result.result.value : null;
  if (process.env.LEAF_GPU === "610m" && (typeof name !== "string" || !/0x0*13c0\b|Radeon 610M/i.test(name)))
    throw new Error(`Expected the Radeon 610M, got ${String(name)}`);
  if (
    typeof name !== "string" ||
    !name ||
    /no WebGL 2|SwiftShader|llvmpipe|softpipe|lavapipe|Basic Render|software/i.test(name)
  )
    throw new Error(`Expected hardware WebGL 2, got ${typeof name === "string" && name ? name : "no renderer name"}`);
}

let failed: unknown = null;
try {
  if (angle !== "swiftshader") await requireCard();
  const gc = process.env["DRIVE_GC"];
  const finish = gc ? await gcStart(debugPort) : null;
  if (journey) {
    const plan: unknown = await import(fullPath(stepsPath));
    if (playing) {
      // Only dispatch real inputs. No injected witness, synthetic page actions or page capture hooks.
      if (!isRecord(plan) || typeof plan.play !== "function") throw Error("Expected a playthrough with play()");
      const play = plan.play;
      const trip = async () => {
        await play(journey, run);
      };
      if (process.env.DRIVE_MOVIE) await record("film", trip);
      else await trip();
    } else {
      if (!isRecord(plan) || typeof plan.visit !== "function") throw Error("Expected a journey with visit()");
      await plan.visit(journey);
      journey.finish();
    }
  }
  const execute = () => steps.reduce<Promise<void>>((prev, step) => prev.then(() => run(step)), Promise.resolve());
  const trace = process.env["DRIVE_PROFILE"];
  if (trace) await profile(trace, execute);
  else await execute();
  if (gc && finish) await Bun.write(gc, JSON.stringify(await finish()));
} catch (e) {
  failed = e;
}
ws.close();
browser.kill();
await browser.exited;
await Bun.sleep(250);
rmSync(home, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
if (failed !== null) throw failed;
