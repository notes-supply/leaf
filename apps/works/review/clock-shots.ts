/**
 * Pictures of the Clock section on its review page (`review/clock.ts`), with what it shows checked
 * at each step, in Chromium and in Firefox:
 *
 *     bun apps/works/review/clock-shots.ts <out-dir> [chromium|firefox]
 *
 * It builds the page, serves it on this machine, and plays one plan at 360, 412 and 1440 pixels
 * wide: each made-up piece, a drag held, a sum typed, a sum that is none, a clock past the yard's
 * slots, a selection. Chromium is driven by the kit's driver (`packages/kit/tools/drive.ts`),
 * Firefox over WebDriver BiDi here, headless. Pictures land in `<out-dir>/<browser>/<width>-<name>.png`.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

type Step = readonly unknown[];
type Checked = Step | readonly [Step, string];

const [outArg = "", only = ""] = process.argv.slice(2);
if (outArg === "") throw new Error("Usage: bun apps/works/review/clock-shots.ts <out-dir> [chromium|firefox]");
const out = resolve(outArg);
const app = resolve(import.meta.dir, "..");
const repo = resolve(app, "..", "..");

// ---------- the plan ----------

const SAY: Step = ["eval", "clock.say()"];
const stage = (to: Record<string, unknown>): Step[] => [
  ["eval", `(clock.stage(${JSON.stringify(to)}), 0)`],
  ["wait", 150],
];
const type = (text: string): Step[] => text.split("").map((key): Step => ["key", key]);
/** A field pressed, which selects what it holds, and typed over. */
const typeIn = (field: number, text: string): Step[] => [
  ["tapAt", `clock.field(${field})`],
  ["wait", 80],
  ...type(text),
];
const dragTo = (from: number, ...to: number[]): Step[] => [
  ["downAt", `clock.at(${from})`],
  ...to.flatMap((p): Step[] => [
    ["wait", 30],
    ["moveAt", `clock.at(${p})`],
  ]),
  ["wait", 60],
];
/** A key of the slider's with Shift, which the drivers' own key steps do not hold. */
const shifted = (key: string): Step => [
  "eval",
  `(["keydown", "keyup"].forEach((t) => document.querySelector(".clk-slide").dispatchEvent(new KeyboardEvent(t, { key: "${key}", shiftKey: true, bubbles: true }))), 0)`,
];

const WIDTHS = [
  [360, 800],
  [412, 915],
  [1440, 900],
] as const;

function planAt(w: number, h: number): Checked[] {
  const shot = (name: string): Step => ["shot", `ui-${w}-${name}`];
  return [
    ["size", w, h],
    ["wait", 300],
    // Each made-up piece, as its card opens.
    ...stage({ piece: "mill", free: 2 }),
    [SAY, "100 | 40 | 20 ; 4 0 2 of 6 100% ; peg 100 ; pips free,free,shut ; plain ; sent none"],
    shot("mill"),
    ...stage({ piece: "workshop", free: 6 }),
    [SAY, "100 | 45 | 30 | 7.5 | 15 | 3.3333… ; 12 0 6 of 6 87% ; peg 100 ; pips free,free,free ; plain ; sent none"],
    shot("workshop"),
    ...stage({ piece: "gatherer", free: 0 }),
    [SAY, "100 | 30 ; 2 0 0 of 6 100% ; peg 100 ; pips shut,shut,shut ; plain ; sent none"],
    shot("gatherer"),
    ...stage({ piece: "boiler", free: 2, under: true }),
    [SAY, "100 | 6 ; 20 0 2 of 6 100% ; peg 100 ; pips free,free,shut ; plain ; sent none"],
    shot("boiler-under-locked"),
    ...stage({ piece: "workshop", free: 2, match: true }),
    shot("match-seat"),
    // A drag held: every number is the new clock's at once, and the yard is asked only when it is let go.
    ...stage({ piece: "mill", free: 6 }),
    ...dragTo(100, 120, 137),
    [SAY, "137 | 54.8 | 27.4 ; 6.1 1 5 of 6 100% ; peg 137 ; pips used,free,free ; plain ; sent none"],
    shot("drag"),
    ["upAt", "clock.at(137)"],
    [SAY, "137 | 54.8 | 27.4 ; 6.1 1 5 of 6 100% ; peg 137 ; pips used,free,free ; plain ; sent 137/1"],
    // It holds at a mark: 4 pixels short of 200 is 200.
    ["downAt", "(({ x, y }) => ({ x: x - 4, y }))(clock.at(200))"],
    ["wait", 60],
    ["upAt", "(({ x, y }) => ({ x: x - 4, y }))(clock.at(200))"],
    [SAY, "200 | 80 | 40 ; 10 2 4 of 6 100% ; peg 200 ; pips used,used,free ; plain ; sent 137/1,200/1"],
    // The arrows step by 1, with Shift by 10; a double click is 100.
    ["key", "ArrowRight"],
    [SAY, "201 | 80.4 | 40.2 ; 10 3 3 of 6 100% ; peg 201 ; pips used,used,used ; plain ; sent 137/1,200/1,201/1"],
    shifted("ArrowLeft"),
    [
      SAY,
      "191 | 76.4 | 38.2 ; 9.4 2 4 of 6 100% ; peg 191 ; pips used,used,free ; plain ; sent 137/1,200/1,201/1,191/1",
    ],
    ["eval", `(document.querySelector(".clk-slide").dispatchEvent(new MouseEvent("dblclick", { bubbles: true })), 0)`],
    [
      SAY,
      "100 | 40 | 20 ; 4 0 6 of 6 100% ; peg 100 ; pips free,free,free ; plain ; sent 137/1,200/1,201/1,191/1,100/1",
    ],
    // A sum typed where the planks are: everything else is its clock at once, exactly.
    ...stage({ piece: "mill", free: 2 }),
    ...typeIn(2, "45/2"),
    [SAY, "112.5 | 45 | 45/2 ; 4.7 1 1 of 6 100% ; peg 113 ; pips used,free,shut ; plain ; sent none"],
    shot("sum"),
    ["key", "Enter"],
    [SAY, "112.5 | 45 | 22.5 ; 4.7 1 1 of 6 100% ; peg 113 ; pips used,free,shut ; plain ; sent 225/2"],
    // A third of its pace holds for good, and is shown as going on.
    ...typeIn(0, "100/3"),
    ["key", "Enter"],
    ["key", "Tab"],
    [
      SAY,
      "33.3333… | 13.3333… | 6.6666… ; 0.9 0 2 of 6 100% ; peg 33 ; pips free,free,shut ; plain ; sent 225/2,100/3",
    ],
    shot("repeating"),
    // What is no sum changes nothing: the field says so, and Enter is refused.
    ...typeIn(1, "45/(2x"),
    ["key", "Enter"],
    [SAY, "33.3333… | 45/(2x! | 6.6666… ; 0.9 0 2 of 6 100% ; peg 33 ; pips free,free,shut ; plain ; sent 225/2,100/3"],
    shot("bad-sum"),
    ["key", "Escape"],
    [
      SAY,
      "33.3333… | 13.3333… | 6.6666… ; 0.9 0 2 of 6 100% ; peg 33 ; pips free,free,shut ; plain ; sent 225/2,100/3",
    ],
    [["eval", "String(clock.up())"], "true"],
    // Past what the yard's slots allow: the peg stops at 200, and the slots say what 250 would need.
    ...stage({ piece: "mill", free: 2 }),
    ...dragTo(100, 180, 240),
    [SAY, "200 | 80 | 40 ; 10 3 2 of 6 100% ; peg 200 ; pips used,used,shut ; refused ; sent none"],
    shot("past-the-slots"),
    ["upAt", "clock.at(240)"],
    [SAY, "200 | 80 | 40 ; 10 2 0 of 6 100% ; peg 200 ; pips used,used,shut ; plain ; sent 200/1"],
    ...stage({ piece: "mill", free: 2 }),
    ...typeIn(0, "250"),
    [SAY, "250! | 40 | 20 ; 4 3 2 of 6 100% ; peg 100 ; pips free,free,shut ; refused ; sent none"],
    shot("past-the-slots-typed"),
    ["key", "Escape"],
    // A selection: one mark where its pieces differ, and the whole change counted against the yard's slots.
    ...stage({ piece: "five", free: 5 }),
    [SAY, "Mixed | 173.3333… | 86.6666… ; 17 1 5 of 6 62–100% ; peg 100 ; pips free,shut,shut ; mixed ; sent none"],
    shot("five"),
    ...typeIn(0, "200"),
    [
      SAY,
      "200! | 173.3333… | 86.6666… ; 17 10 6 of 6 62–100% ; peg 100 ; pips free,shut,shut ; refused,mixed ; sent none",
    ],
    shot("five-refused"),
    ["key", "Escape"],
    ...stage({ piece: "alike", free: 6 }),
    ...typeIn(2, "150"),
    ["key", "Enter"],
    ["key", "Tab"],
    [SAY, "150 | 300 | 150 ; 34 5 1 of 6 100% ; peg 150 ; pips used,shut,shut ; plain ; sent 150/1"],
    shot("five-set"),
    // A touch screen's field: the signs a number pad lacks stand where the slider was.
    ...(w > 659
      ? []
      : ([
          ...stage({ piece: "workshop", free: 2 }),
          [
            "eval",
            `(document.querySelector(".clk-field").dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true })), document.querySelectorAll(".clk-field")[3].focus(), 0)`,
          ],
          ["wait", 80],
          ["click", ".clk-keys > :nth-child(3)"],
          [
            SAY,
            "100 | 45 | 30 | - | 15 | 3.3333… ; 12 0 2 of 6 87% ; peg 100 ; pips free,free,shut ; typing ; sent none",
          ],
          shot("keys"),
          ["key", "Escape"],
        ] satisfies Checked[])),
  ];
}

/** The page's handles are there once its art is made: waited for, 15 seconds at most. */
const READY: Step = [
  "eval",
  `new Promise((ready, never) => { const began = Date.now(); const t = setInterval(() => { if (window.clock) { clearInterval(t); ready(0); } else if (window.clockFault || Date.now() - began > 15000) { clearInterval(t); never(new Error("the review page did not open: " + (window.clockFault ?? "nothing said"))); } }, 50); })`,
];
const plan: Checked[] = [READY, ...WIDTHS.flatMap(([w, h]) => planAt(w, h))];
const isChecked = (p: Checked): p is readonly [Step, string] => typeof p[1] === "string" && Array.isArray(p[0]);
const steps = plan.map((p) => (isChecked(p) ? p[0] : p));
const expected = plan.flatMap((p) => (isChecked(p) ? [p[1]] : []));

// ---------- the page, built and served ----------

const site = join(out, "site");
rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
const entry = join(app, "clock.html");
writeFileSync(entry, (await Bun.file(join(app, "index.html")).text()).replace("./src/main.ts", "./review/clock.ts"));
try {
  const built = Bun.spawnSync([process.execPath, "build", "clock.html", "--outdir", site], {
    cwd: app,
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
const url = `http://127.0.0.1:${server.port}/clock.html`;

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
      } else if (kind === "downAt" || kind === "moveAt" || kind === "upAt" || kind === "tapAt" || kind === "click") {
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
await server.stop(true);
rmSync(site, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
