/**
 * A review page of the Works' own (a file of this folder in place of `src/main.ts`: `clock.ts`,
 * `shares.ts`), built, served on this machine and played through one plan of steps, in Chromium and in
 * Firefox, with what the page says checked at each step: what `clock-shots.ts` and `shares-shots.ts`
 * share. Chromium is driven by the kit's driver (`packages/kit/tools/drive.ts`), Firefox over
 * WebDriver BiDi here, headless. Pictures land in `<out>/<browser>/<name>.png`.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** A step of a plan, as the kit's driver takes them; with what its `eval` is to say, a check. */
export type Step = readonly unknown[];
export type Checked = Step | readonly [Step, string];

const app = resolve(import.meta.dir, "..");
const repo = resolve(app, "..", "..");

const isChecked = (p: Checked): p is readonly [Step, string] => typeof p[1] === "string" && Array.isArray(p[0]);

/** A step that does something on the page and says nothing. */
export const does = (js: string): Step => ["eval", `(${js}, 0)`];
/** Keys typed one after another. */
export const type = (text: string): Step[] => text.split("").map((key): Step => ["key", key]);
/** Waits for the page's handles (`window.<handles>` and `window.works`), or says what stopped it (`window.<handles>Fault`). */
export const ready = (handles: string): Step => [
  "eval",
  `new Promise((ready, never) => { const began = Date.now(); const t = setInterval(() => { if (window.${handles} && window.works) { clearInterval(t); ready(0); } else if (window.${handles}Fault || Date.now() - began > 20000) { clearInterval(t); never(new Error(String(window.${handles}Fault ?? "the page did not open"))); } }, 50); })`,
];

/** One build and one loopback server for all browsers and sizes of a standalone review page. */
export async function servePage(page: string, site: string, directory = app) {
  rmSync(site, { recursive: true, force: true });
  mkdirSync(site, { recursive: true });
  const entry = join(directory, `${page}.html`);
  writeFileSync(
    entry,
    (await Bun.file(join(directory, "index.html")).text()).replace("./src/main.ts", `./review/${page}.ts`),
  );
  try {
    const built = Bun.spawnSync([process.execPath, "build", `${page}.html`, "--outdir", site], {
      cwd: directory,
      stderr: "inherit",
    });
    if (built.exitCode !== 0) throw new Error("The page did not build");
  } finally {
    rmSync(entry, { force: true });
  }
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname);
      const file = Bun.file(join(site, path));
      return !path.includes("..") && (await file.exists()) ? new Response(file) : new Response("", { status: 404 });
    },
  });
  const url = `http://127.0.0.1:${server.port}/${page}.html`;

  return { url, stop: () => server.stop(true) };
}

/**
 * Builds the review page `page`, plays `plan` on it in each browser (or `only` one), and says how
 * many checks hold; true where any failed.
 */
export async function playShots(page: string, out: string, only: string, plan: readonly Checked[]): Promise<boolean> {
  const steps = plan.map((p) => (isChecked(p) ? p[0] : p));
  const expected = plan.flatMap((p) => (isChecked(p) ? [p[1]] : []));

  // ---------- the page, built and served ----------

  const site = join(out, "site");
  const { url, stop } = await servePage(page, site);

  // ---------- Chromium: the kit's driver ----------

  async function chromium(to: string): Promise<string[]> {
    const file = join(out, "steps.json");
    await Bun.write(file, JSON.stringify(steps));
    // Not `spawnSync`: the page is served from this process while the driver runs.
    const run = Bun.spawn([process.execPath, join(repo, "packages/kit/tools/drive.ts"), url, to, file], {
      cwd: repo,
      stderr: "inherit",
      stdout: "pipe",
    });
    const [said, code] = await Promise.all([new Response(run.stdout).text(), run.exited]);
    if (code !== 0) console.error("The driver stopped.");
    return said
      .split("\n")
      .filter((l) => l.startsWith('"'))
      .map((l): string => String(JSON.parse(l)));
  }

  // ---------- Firefox: WebDriver BiDi ----------

  const KEYS: Readonly<Record<string, string>> = {
    Enter: "",
    Escape: "",
    Tab: "",
    ArrowLeft: "",
    ArrowRight: "",
  };
  const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

  const middleOf = (selector: string): string =>
    `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`;

  async function firefox(to: string): Promise<string[]> {
    const port = 9500 + Math.floor(Math.random() * 300);
    const profile = join(out, "firefox-profile");
    rmSync(profile, { recursive: true, force: true });
    mkdirSync(profile, { recursive: true });
    // Focus as in a window a player has in front of them, and the page's own pixels whatever the desktop's text scale.
    const prefs = {
      "focusmanager.testmode": true,
      "ui.textScaleFactor": 100,
      "browser.shell.checkDefaultBrowser": false,
      // Silent: sound is made as ever and played at nothing, so a test browser is never heard on the desk it runs beside.
      "media.volume_scale": "0.0",
    };
    await Bun.write(
      join(profile, "user.js"),
      Object.entries(prefs)
        .map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`)
        .join("\n"),
    );
    const browser = Bun.spawn(
      ["firefox", "--headless", "--no-remote", "--profile", profile, `--remote-debugging-port=${port}`],
      { stdout: "ignore", stderr: "ignore" },
    );
    const said: string[] = [];
    try {
      const ws = await (async (): Promise<WebSocket> => {
        for (let tries = 0; tries < 150; tries++) {
          // oxlint-disable-next-line no-await-in-loop -- tried again until the browser listens
          await Bun.sleep(200);
          const socket = new WebSocket(`ws://127.0.0.1:${port}/session`);
          // oxlint-disable-next-line no-await-in-loop -- tried again until the browser listens
          const opened = await new Promise<boolean>((done) => {
            socket.addEventListener("open", () => done(true), { once: true });
            socket.addEventListener("error", () => done(false), { once: true });
          });
          if (opened) return socket;
        }
        throw new Error("Firefox did not start");
      })();
      let id = 0;
      const pending = new Map<number, (v: Record<string, unknown>) => void>();
      ws.addEventListener("message", (e) => {
        const msg: unknown = JSON.parse(String(e.data));
        if (isRecord(msg) && typeof msg["id"] === "number") pending.get(msg["id"])?.(msg);
      });
      const send = (method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> =>
        new Promise((done, failed) => {
          const n = ++id;
          pending.set(n, (msg) => {
            if (msg["type"] === "error") failed(new Error(`${method}: ${String(msg["message"])}`));
            else done(isRecord(msg["result"]) ? msg["result"] : {});
          });
          ws.send(JSON.stringify({ id: n, method, params }));
        });
      await send("session.new", { capabilities: {} });
      const made = await send("browsingContext.create", { type: "tab" });
      const context = String(made["context"]);
      await send("browsingContext.navigate", { context, url, wait: "complete" });
      const evaluate = async (expression: string): Promise<unknown> => {
        const got = await send("script.evaluate", {
          expression: `(async () => JSON.stringify(await (${expression})) ?? "null")()`,
          target: { context },
          awaitPromise: true,
        });
        const result = isRecord(got["result"]) ? got["result"] : {};
        if (got["type"] !== "success" || typeof result["value"] !== "string")
          throw new Error(`eval ${expression.slice(0, 80)}: ${JSON.stringify(got).slice(0, 400)}`);
        return JSON.parse(result["value"]);
      };
      const where = async (expression: string): Promise<{ x: number; y: number }> => {
        const p = await evaluate(expression);
        if (!isRecord(p) || typeof p["x"] !== "number" || typeof p["y"] !== "number")
          throw new Error(`no point for ${expression}`);
        return { x: Math.round(p["x"]), y: Math.round(p["y"]) };
      };
      const mouse = (actions: readonly Record<string, unknown>[]): Promise<unknown> =>
        send("input.performActions", {
          context,
          actions: [{ type: "pointer", id: "mouse", parameters: { pointerType: "mouse" }, actions }],
        });
      const DOWN = { type: "pointerDown", button: 0 };
      const UP = { type: "pointerUp", button: 0 };
      for (const step of steps) {
        const [kind, a, b] = step;
        // oxlint-disable no-await-in-loop -- one step after another, as a hand makes them
        if (kind === "size") {
          await send("browsingContext.setViewport", { context, viewport: { width: a, height: b } });
          await Bun.sleep(300);
        } else if (kind === "wait") await Bun.sleep(Number(a));
        else if (kind === "eval") {
          const value = await evaluate(String(a));
          if (typeof value === "string") said.push(value);
        } else if (kind === "shot") {
          const shot = await send("browsingContext.captureScreenshot", { context });
          await Bun.write(join(to, `${String(a)}.png`), Buffer.from(String(shot["data"]), "base64"));
        } else if (kind === "key") {
          const value = KEYS[String(a)] ?? String(a);
          await send("input.performActions", {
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
        } else if (kind === "move") await mouse([{ type: "pointerMove", x: Number(a), y: Number(b) }]);
        else if (kind === "downAt" || kind === "moveAt" || kind === "upAt" || kind === "tapAt" || kind === "click") {
          const p = await where(kind === "click" ? middleOf(String(a)) : String(a));
          const move = { type: "pointerMove", x: p.x, y: p.y };
          await mouse(
            kind === "moveAt"
              ? [move]
              : kind === "downAt"
                ? [move, DOWN]
                : kind === "upAt"
                  ? [move, UP]
                  : [move, DOWN, UP],
          );
        } else throw new Error(`Firefox is not driven through a ${String(kind)} step here`);
        // oxlint-enable no-await-in-loop
      }
      ws.close();
    } finally {
      browser.kill();
      await browser.exited;
      rmSync(profile, { recursive: true, force: true });
    }
    return said;
  }

  // ---------- run ----------

  let failed = false;
  for (const [name, drive] of [
    ["chromium", chromium],
    ["firefox", firefox],
  ] as const) {
    if (only !== "" && only !== name) continue;
    const to = join(out, name);
    mkdirSync(to, { recursive: true });
    // oxlint-disable-next-line no-await-in-loop -- one browser at a time
    const said = await drive(to);
    let wrong = 0;
    for (const [i, want] of expected.entries()) {
      if (said[i] === want) continue;
      wrong++;
      console.log(`FAIL ${name} #${i}\n  want: ${want}\n   got: ${String(said[i])}`);
    }
    console.log(`${name}: ${expected.length - wrong} of ${expected.length} checks hold. Pictures in ${to}`);
    failed ||= wrong > 0;
  }
  await stop();
  rmSync(site, { recursive: true, force: true });
  return failed;
}
