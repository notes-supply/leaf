/**
 * A scene of the Works in a real Firefox on the graphics card, as a player has it, and its frames:
 *
 *     bun apps/works/review/real-firefox.ts <base> <scene> [WxH] [seconds] [out-dir]
 *
 * `<base>` is a play server with the country open (`apps/api/test/play.ts <port> <site> --country
 * <parts>`, its plan parts baked under the code's mark) serving the tour page (`works-tour/tour.html`,
 * `review/tour.ts`). Headless browsers are not what players have: headless Chromium never ran a drive
 * short where a real Firefox did, one second in.
 *
 * - **The browser.** A sway of its own with wlroots' headless backend draws on the machine's graphics
 *   card (`RENDER`, a render node: `/dev/dri/renderD128` unless given), nothing on the desktop's screens,
 *   at `WxH` (2560x1440 unless given). In it a Firefox with a profile of its own (`MOZ_HEADLESS` unset,
 *   in kiosk mode, a CSS pixel to a screen pixel), driven over WebDriver BiDi in a tab of its own,
 *   which has the window's focus: a page without it rests at 20 frames a second (`pace.ts`), and the
 *   rig refuses to record one. Both go when it ends, however it ends: a command unanswered in its
 *   time, a Firefox that dies, or an interrupt.
 * - **The scenes.**
 *   - `stand`: you stand among the capital's home sites.
 *   - `drive-home`: you stand there, call the trap, get up and press Home: Guild Town's gate with no yard
 *     here. The recording is armed and the trap called in one evaluation, after the focus is checked,
 *     and Home is pressed in the frame you are up: the recording holds the trap coming, getting up, the
 *     view easing out to the step the trap is driven at, and the drive.
 *   The home site is the one nearest the capital's square (`worksOut.sitesNear`).
 * - **What it gives.** The page's own frames for `seconds` (2 unless given), each its length (to the
 *   next frame: the wait its work caused) beside its work by part (`works.record`), the picture's size,
 *   the view's scale and the floor's chunks still to paint. A frame's parts are the page's frame's own
 *   work: work in an input's handler (a press of Home planning the trap's way) makes a frame long
 *   without being in its parts. `PROFILE=<file>` has Firefox's own profiler write a profile there
 *   as Firefox is closed at the end (load it in profiler.firefox.com), for what a long frame was. In
 *   `<out-dir>/frames.json`. A screenshot at the end, `<out-dir>/end.png`. A table of the long frames
 *   (over 20 ms) and the frame times' spread, printed.
 */
/* oxlint-disable no-await-in-loop -- the browser starts, and its readiness is waited on, one step at a time */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [base = "", scene = "drive-home", size = "2560x1440", secondsText = "2", outDir = ""] = process.argv.slice(2);
const SCENES = ["stand", "drive-home"] as const;
type Scene = (typeof SCENES)[number];
const isScene = (s: string): s is Scene => SCENES.some((n) => n === s);
if (base === "" || !isScene(scene))
  throw new Error(`Usage: real-firefox.ts <base> <${SCENES.join("|")}> [WxH] [seconds] [out-dir]`);
const [w, h] = size.split("x").map(Number);
if (w === undefined || h === undefined || !(w > 0 && h > 0)) throw new Error(`No size in ${size}`);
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
  #id = 0;
  #closed: string | null = null;
  readonly #waiting = new Map<number, { ok: (m: Record<string, unknown>) => void; bad: (e: Error) => void }>();
  private constructor(ws: WebSocket) {
    this.#ws = ws;
    ws.addEventListener("message", (e) => {
      const m: unknown = JSON.parse(String(e.data));
      if (typeof m !== "object" || m === null || !("id" in m) || typeof m.id !== "number") return;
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

/** The processes whose command line names `path` (Firefox and its children, on the rig's profile), by `/proc`. */
function using(path: string): number[] {
  return readdirSync("/proc").flatMap((pid) => {
    if (!/^\d+$/.test(pid)) return [];
    try {
      return readFileSync(`/proc/${pid}/cmdline`, "utf8").includes(path) ? [Number(pid)] : [];
    } catch {
      return [];
    }
  });
}

/** Waits for every process on `path` to end, five seconds at most, then ends what is left. */
async function ended(path: string): Promise<void> {
  for (let k = 0; k < 50 && using(path).length > 0; k++) await Bun.sleep(100);
  for (const pid of using(path)) process.kill(pid, "SIGKILL");
  for (let k = 0; k < 20 && using(path).length > 0; k++) await Bun.sleep(100);
}

/** Sway on the graphics card, at the size, with a Firefox in it on a profile of its own; BiDi on a port of its own. */
async function startBrowser(): Promise<{ bidi: Bidi; context: string; stop: () => Promise<void> }> {
  const dir = mkdtempSync(join(tmpdir(), "real-firefox-run-"));
  const profile = join(dir, "profile");
  mkdirSync(profile);
  // A CSS pixel to a screen pixel, and no first-run pages.
  writeFileSync(
    join(profile, "user.js"),
    ['user_pref("layout.css.devPixelsPerPx", "1.0");', 'user_pref("browser.shell.checkDefaultBrowser", false);'].join(
      "\n",
    ),
  );
  const port = 9400 + Math.floor(Math.random() * 400);
  const profiled = process.env.PROFILE;
  writeFileSync(
    join(dir, "firefox.sh"),
    [
      "unset DISPLAY MOZ_HEADLESS",
      "export MOZ_ENABLE_WAYLAND=1",
      ...(profiled === undefined
        ? []
        : [
            "export MOZ_PROFILER_STARTUP=1 MOZ_PROFILER_STARTUP_ENTRIES=16777216 MOZ_PROFILER_STARTUP_INTERVAL=1",
            "export MOZ_PROFILER_STARTUP_FEATURES=js,stackwalk,cpu MOZ_PROFILER_STARTUP_FILTERS=GeckoMain,Compositor,Renderer,CanvasRenderer",
            `export MOZ_PROFILER_SHUTDOWN=${profiled}`,
          ]),
      `exec firefox --kiosk --no-remote --profile ${profile} --remote-debugging-port=${port} about:blank`,
    ].join("\n"),
  );
  writeFileSync(
    join(dir, "sway.cfg"),
    [
      `output HEADLESS-1 mode ${w}x${h} position 0 0 scale 1`,
      "default_border none",
      // Through a script: sway splits a command at its commas, and the profiler's settings have them.
      `exec sh ${join(dir, "firefox.sh")}`,
    ].join("\n"),
  );
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env))
    if (v !== undefined && k !== "WAYLAND_DISPLAY" && k !== "DISPLAY") env[k] = v;
  Object.assign(env, {
    WLR_BACKENDS: "headless",
    WLR_RENDERER: "gles2",
    WLR_RENDER_DRM_DEVICE: process.env.RENDER ?? "/dev/dri/renderD128",
    WLR_LIBINPUT_NO_DEVICES: "1",
  });
  const sway = Bun.spawn(["sway", "--unsupported-gpu", "-c", join(dir, "sway.cfg")], {
    env,
    stdout: "ignore",
    stderr: "ignore",
  });
  const stop = async (): Promise<void> => {
    stopping.now = null;
    sway.kill();
    await sway.exited;
    // Firefox outlives sway by a moment, and writes its profile as it goes: it is waited for (or ended) before the folder goes.
    await ended(profile);
    rmSync(dir, { recursive: true, force: true });
  };
  stopping.now = stop;
  try {
    for (let k = 0; k < 120; k++) {
      const bidi = await Bidi.open(`ws://127.0.0.1:${port}/session`).catch(() => null);
      if (bidi !== null) {
        await bidi.send("session.new", { capabilities: {} });
        // A tab of its own: the window's first never takes the focus in sway, and a page without it rests.
        const made = await bidi.send("browsingContext.create", { type: "tab" });
        const context = Reflect.get(Reflect.get(made, "result") ?? {}, "context");
        if (typeof context !== "string") break;
        return { bidi, context, stop };
      }
      await Bun.sleep(250);
    }
  } catch (e) {
    await stop();
    throw e;
  }
  await stop();
  throw new Error("Firefox did not start in sway: is sway installed, and the render node right (RENDER)?");
}

/** What stops sway and lets its folder go, while it runs: also on an interrupt, so no compositor is ever left running. */
const stopping: { now: (() => Promise<void>) | null } = { now: null };
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
  process.on(signal, () => {
    void (stopping.now?.() ?? Promise.resolve()).finally(() => process.exit(130));
  });

const browser = await startBrowser();
const { bidi, context } = browser;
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

/** The scene up to its moment: you among the capital's home sites, and for a drive, up in the trap with Home pressed. */
async function play(): Promise<void> {
  await bidi.send("browsingContext.navigate", {
    context,
    url: `${base}/sign-in?return_to=${encodeURIComponent(`${base}/play/works-tour/tour.html?at=square`)}`,
    wait: "complete",
  });
  if (!(await until("window.worksOut?.where()?.roomState?.at === 'in'", 60)))
    throw new Error("The page never came into the country's room");
  // The home site nearest the square, once the capital's part has come: you stand just outside its gate.
  if (!(await until("window.worksOut.sitesNear(1200).some((s) => s.gate !== null)", 60)))
    throw new Error("No home site came");
  const gate = await ev<{ x: number; y: number }>("window.worksOut.sitesNear(1200).find((s) => s.gate !== null).gate");
  await ev(
    `(() => { const at = window.worksOut.page(${gate.x * 16 + 8}, ${gate.y * 16 + 40}); window.worksOut.put(at.x, at.y); return true; })()`,
  );
  await Bun.sleep(3000);
}

/**
 * What the scene does as the recording starts, in the page, in the same evaluation: for a drive, the
 * trap called, and Home pressed in the frame you are up in it, so the recording holds the whole of it
 * (the trap coming, getting up, the view easing out to the step it is driven at, and the drive).
 */
const ACT: Readonly<Record<Scene, string>> = {
  stand: "",
  "drive-home": `window.worksOut.call();
    const home = () => [...document.querySelectorAll("#abroad button")].find((b) => /Home|Guild Town/.test(b.textContent ?? ""));
    const press = () => (window.worksOut.where().phase === "riding" ? home()?.click() : requestAnimationFrame(press));
    requestAnimationFrame(press);`,
};

interface Row {
  readonly t: number;
  readonly dt: number;
  readonly parts: Record<string, number>;
  readonly picture: readonly [number, number];
  readonly z: number;
  readonly rung: string | null;
  readonly waiting: number | null;
}

try {
  await play();
  // A page whose window does not have the focus rests (`pace.ts`): 20 frames a second, nothing like what a player at it sees.
  if (!(await ev<boolean>("document.hasFocus()")))
    throw new Error(
      "The page does not have the focus, so it rests at 20 frames a second: nothing recorded would be a player's",
    );
  // Armed and acted on in one evaluation: the first row is the frame the press was made in, the drive's first draw among them.
  const rows = await ev<Row[]>(
    `(() => { const recording = window.works.record(${seconds * 1000}); ${ACT[scene]} return recording; })()`,
    seconds * 1000 + COMMAND_MS,
  );
  writeFileSync(join(out, "frames.json"), JSON.stringify(rows, null, 1));
  const shot = await bidi.send("browsingContext.captureScreenshot", { context });
  const data = Reflect.get(Reflect.get(shot, "result") ?? {}, "data");
  if (typeof data === "string") writeFileSync(join(out, "end.png"), Buffer.from(data, "base64"));
  const dts = rows.map((r) => r.dt).toSorted((a, b) => a - b);
  const q = (p: number): number => dts[Math.min(dts.length - 1, Math.floor(p * dts.length))] ?? 0;
  const start = rows[0]?.t ?? 0;
  console.log(
    `${scene} at ${w}x${h}: ${rows.length} frames in ${seconds} s; dt p50 ${q(0.5).toFixed(1)} p95 ${q(0.95).toFixed(1)} max ${q(1).toFixed(1)} ms`,
  );
  for (const r of rows.filter((x) => x.dt > 20)) {
    const parts = Object.entries(r.parts)
      .toSorted((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${v.toFixed(1)}`)
      .join(", ");
    console.log(
      `  +${(r.t - start).toFixed(0)} ms: ${r.dt.toFixed(1)} ms, z ${r.z}, picture ${r.picture.join("x")}, floor waiting ${r.waiting ?? "-"}: ${parts}`,
    );
  }
  console.log(`frames and the end's picture in ${out}`);
} finally {
  // Closed by itself, Firefox writes its profiler's profile as it goes (`PROFILE`).
  if (process.env.PROFILE !== undefined) {
    await bidi.send("browser.close", {}, 20_000).catch(() => null);
    await ended(join(tmpdir(), "real-firefox-run-"));
  }
  bidi.close();
  await browser.stop();
}
process.exit(0);
