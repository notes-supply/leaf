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
 *   in kiosk mode, a CSS pixel to a screen pixel), driven over WebDriver BiDi. Both go when it ends.
 * - **The scenes.**
 *   - `stand`: you stand among the capital's home sites.
 *   - `drive-home`: you stand there, call the trap, get up and press Home: Guild Town's gate with no yard
 *     here. The recording starts as Home is pressed.
 *   The home site is the one nearest the capital's square (`worksOut.sitesNear`).
 * - **What it gives.** The frames for `seconds` (2 unless given), each its length, its work by part
 *   (`works.record`), the picture's size, the view's scale and the floor's chunks still to paint, in
 *   `<out-dir>/frames.json`. A screenshot at the end, `<out-dir>/end.png`. A table of the long frames
 *   (over 20 ms) and the frame times' spread, printed.
 */
/* oxlint-disable no-await-in-loop -- the browser starts, and its readiness is waited on, one step at a time */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

/** A WebDriver BiDi connection: commands by id, answered in turn. */
class Bidi {
  readonly #ws: WebSocket;
  #id = 0;
  readonly #waiting = new Map<number, (m: Record<string, unknown>) => void>();
  private constructor(ws: WebSocket) {
    this.#ws = ws;
    ws.addEventListener("message", (e) => {
      const m: unknown = JSON.parse(String(e.data));
      if (typeof m !== "object" || m === null || !("id" in m) || typeof m.id !== "number") return;
      const answer: Record<string, unknown> = { ...m };
      this.#waiting.get(m.id)?.(answer);
      this.#waiting.delete(m.id);
    });
  }
  static open(url: string): Promise<Bidi> {
    return new Promise((ok, bad) => {
      const ws = new WebSocket(url);
      ws.addEventListener("open", () => ok(new Bidi(ws)));
      ws.addEventListener("error", () => bad(new Error(`no BiDi at ${url}`)));
    });
  }
  send(method: string, params: object): Promise<Record<string, unknown>> {
    const id = ++this.#id;
    return new Promise((ok, bad) => {
      this.#waiting.set(id, (m) => (m.type === "error" ? bad(new Error(`${method}: ${String(m.message)}`)) : ok(m)));
      this.#ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close(): void {
    this.#ws.close();
  }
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
  writeFileSync(
    join(dir, "sway.cfg"),
    [
      `output HEADLESS-1 mode ${w}x${h} position 0 0 scale 1`,
      "default_border none",
      `exec env -u DISPLAY -u MOZ_HEADLESS MOZ_ENABLE_WAYLAND=1 firefox --kiosk --no-remote --profile ${profile} --remote-debugging-port=${port} about:blank`,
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
    sway.kill();
    await sway.exited;
    rmSync(dir, { recursive: true, force: true });
  };
  for (let k = 0; k < 120; k++) {
    const bidi = await Bidi.open(`ws://127.0.0.1:${port}/session`).catch(() => null);
    if (bidi !== null) {
      await bidi.send("session.new", { capabilities: {} });
      const tree = await bidi.send("browsingContext.getTree", {});
      const contexts = Reflect.get(Reflect.get(tree, "result") ?? {}, "contexts");
      const first: unknown = Array.isArray(contexts) ? contexts[0] : undefined;
      const context = typeof first === "object" && first !== null ? Reflect.get(first, "context") : undefined;
      if (typeof context !== "string") break;
      return { bidi, context, stop };
    }
    await Bun.sleep(250);
  }
  await stop();
  throw new Error("Firefox did not start in sway: is sway installed, and the render node right (RENDER)?");
}

const browser = await startBrowser();
const { bidi, context } = browser;
/** A page expression's value, as JSON. */
async function ev<T>(expr: string): Promise<T> {
  const r = await bidi.send("script.evaluate", {
    expression: `Promise.resolve(${expr}).then((v) => JSON.stringify(v))`,
    target: { context },
    awaitPromise: true,
  });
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
  if (scene === "stand") return;
  await ev("window.worksOut.call()");
  if (!(await until("window.worksOut.where().phase === 'riding'", 15))) throw new Error("The trap never came");
  await Bun.sleep(1000);
  await ev(
    `[...document.querySelectorAll("#abroad button")].find((b) => /Home|Guild Town/.test(b.textContent ?? ""))?.click()`,
  );
}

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
  const rows = await ev<Row[]>(`window.works.record(${seconds * 1000})`);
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
  bidi.close();
  await browser.stop();
}
