/**
 * Pictures of the Clock section on the page's own cards (`review/clock.ts`: a small yard of the page's
 * own, told it may set clocks), with what it shows checked at each step, in Chromium and in Firefox:
 *
 *     bun apps/works/review/clock-shots.ts <out-dir> [chromium|firefox] [taps]
 *
 * It builds the page, serves it on this machine, and plays one plan at 360, 412, 1440 and 1920 pixels
 * wide: a mill's card and the clock's own, pressed for from it; a workshop's, a boiler's and a gatherer's; five mills marked; a change refused
 * for slots; under 100% locked; a drag held, a sum typed, a field typed in while the yard ticks,
 * copies; Match on a starved mill, a blocked gatherer and an area; and the yard as every player's is
 * today, with none of it. Chromium is driven by the kit's driver (`packages/kit/tools/drive.ts`),
 * Firefox over WebDriver BiDi here, headless. Pictures land in `<out-dir>/<browser>/ui-<width>-<name>.png`.
 *
 * With `taps`, no pictures: ten times at 360 wide, a drag of the slider let go and a field tapped
 * straight after, each a little later than the last, and whether the field took the keyboard (a tap
 * that once did not, in Firefox).
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

type Step = readonly unknown[];
type Checked = Step | readonly [Step, string];

const [outArg = "", only = "", mode = ""] = process.argv.slice(2);
if (outArg === "") throw new Error("Usage: bun apps/works/review/clock-shots.ts <out-dir> [chromium|firefox] [taps]");
const out = resolve(outArg);
const app = resolve(import.meta.dir, "..");
const repo = resolve(app, "..", "..");

// ---------- the plan ----------

const SAY: Step = ["eval", "clock.say()"];
const does = (js: string): Step => ["eval", `(${js}, 0)`];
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
/** Every clock at 100%, as the rules hold them: the four named pieces, then the five mills. */
const FULL = "clocks 1/1,1/1,1/1,1/1 five 1/1,1/1,1/1,1/1,1/1";

const WIDTHS = [
  [360, 800],
  [412, 915],
  [1440, 900],
  [1920, 1080],
] as const;

function planAt(w: number, h: number): Checked[] {
  const shot = (name: string): Step => ["shot", `ui-${w}-${name}`];
  // A phone's card is asked for by a finger, and is a sheet. At any width the piece's card names the clock on a button, pressed for the clock's own card.
  const touch = w < 660;
  const card = (name: string, label = name): Step[] => [
    // The mouse off the card first: resting on a button, it would show the button's tip.
    ["move", 2, 2],
    does(`clock.card("${name}", ${touch})`),
    ["wait", 250],
    shot(`${label}-card`),
    does("clock.open()"),
    ["wait", 250],
  ];
  /** Where a card stands: a phone's is a sheet; any other is beside what it is for, off it, and whole. */
  const stands = touch ? "sheet" : "in view, clear, whole";
  const marked: Step[] = [does(`clock.marked(${touch})`), ["wait", 250]];
  const stage = (to: Record<string, unknown>): Step[] => [does(`clock.stage(${JSON.stringify(to)})`), ["wait", 150]];
  return [
    ["size", w, h],
    ["wait", 400],
    // Each piece's own card, as it opens.
    ...stage({ slots: 6 }),
    ...card("mill"),
    [SAY, `100 | 50 | 50 ; 3 0 6 of 6 ; peg 100 ; pips free,free,free ; plain ; ${FULL}`],
    [["eval", "clock.named()"], "true"],
    [["eval", "clock.beside('mill')"], stands],
    shot("mill"),
    // Back is the piece's card again, and its button the clock's.
    [["eval", "clock.back()"], "Mill I"],
    [["eval", "clock.beside('mill')"], stands],
    does("clock.open()"),
    [["eval", "String(document.querySelectorAll('.k-info.pinned .clk').length)"], "1"],
    ...card("workshop"),
    [SAY, `100 | 20 | 40 | 20 | 20 ; 8 0 6 of 6 ; peg 100 ; pips free,free,free ; plain ; ${FULL}`],
    [["eval", "clock.beside('workshop')"], stands],
    shot("workshop"),
    ...card("boiler"),
    [SAY, `100 | 30 ; 30 0 6 of 6 ; peg 100 ; pips free,free,free ; plain ; ${FULL}`],
    shot("boiler"),
    ...card("gatherer"),
    [SAY, `100 | 40 ; 1 0 6 of 6 ; peg 100 ; pips free,free,free ; plain ; ${FULL}`],
    shot("gatherer"),
    // Five mills marked: their card, from the line's Clock button.
    ...marked,
    [["eval", "clock.line()"], "5 pieces, 100 Coins [Move Copy Remove Save Clock]"],
    [SAY, `100 | 250 | 250 ; 15 0 6 of 6 ; peg 100 ; pips free,shut,shut ; plain ; ${FULL}`],
    [["eval", "clock.beside('five')"], stands],
    shot("five"),
    // With 2 slots, 150% for all five is refused, in the rules' words.
    ...stage({ slots: 2 }),
    ...marked,
    ...typeIn(0, "150"),
    [SAY, `150! | 250 | 250 ; 15 5 2 of 2 ; peg 100 ; pips shut,shut,shut ; refused ; ${FULL}`],
    ["key", "Enter"],
    ["wait", 100],
    [["eval", "clock.line().split(' [')[0]"], "That uses 5 overclock slots. The yard has 2 free."],
    shot("five-refused"),
    ["key", "Escape"],
    [SAY, `100 | 250 | 250 ; 15 0 2 of 2 ; peg 100 ; pips shut,shut,shut ; plain ; ${FULL}`],
    [["eval", "String(clock.up())"], "true"],
    // The line over the dock keeps the refusal for 2.6 seconds: waited out, so the pictures after are of their own moment.
    ["wait", 2700],
    // Under 100% locked: the stretch is shut, and the row names what opens it.
    ...stage({ slots: 6, under: false }),
    ...card("mill", "under-locked"),
    [["eval", "clock.locked()"], "Under 100%A drawing board"],
    shot("under-locked"),
    // The row itself, the card's last, with the card scrolled to its end: whole, with no fade over it, and set as the rows over it are.
    [["eval", "clock.end()"], "whole, no fade"],
    // A phone's sheet is narrower than the side and the name together: there the name stands under, whole.
    [["eval", "clock.lockedRow()"], `alike, ends with the numbers, ${touch ? "name under" : "one line"}, name whole`],
    shot("under-locked-row"),
    ...dragTo(100, 60),
    [SAY, `100 | 50 | 50 ; 3 0 6 of 6 ; peg 100 ; pips free,free,free ; plain ; ${FULL}`],
    ["upAt", "clock.at(60)"],
    // A drag held: every number is the new clock's at once, and the yard is asked when it is let go.
    ...stage({ slots: 6 }),
    ...card("mill", "drag"),
    ...dragTo(100, 120, 137),
    [SAY, `137 | 68.5 | 68.5 ; 4.548 1 5 of 6 ; peg 137 ; pips used,free,free ; plain ; ${FULL}`],
    shot("drag"),
    ["upAt", "clock.at(137)"],
    ["wait", 150],
    [
      SAY,
      `137 | 68.5 | 68.5 ; 4.548 1 5 of 6 ; peg 137 ; pips used,free,free ; plain ; clocks 1/1,137/100,1/1,1/1 five 1/1,1/1,1/1,1/1,1/1`,
    ],
    // A sum typed where the planks are; while it is typed in the yard ticks on, and the field keeps what was typed.
    ...typeIn(2, "75/2"),
    ["wait", 1500],
    [
      [
        "eval",
        "String(document.activeElement === document.querySelectorAll('.clk-field')[2]) + ' ' + document.activeElement.value",
      ],
      "true 75/2",
    ],
    [
      SAY,
      `75 | 37.5 | 75/2 ; 2.05 0 6 of 6 ; peg 75 ; pips free,free,free ; plain ; clocks 1/1,137/100,1/1,1/1 five 1/1,1/1,1/1,1/1,1/1`,
    ],
    shot("sum"),
    ["key", "Enter"],
    ["wait", 150],
    [
      SAY,
      `75 | 37.5 | 37.5 ; 2.05 0 6 of 6 ; peg 75 ; pips free,free,free ; plain ; clocks 1/1,3/4,1/1,1/1 five 1/1,1/1,1/1,1/1,1/1`,
    ],
    // Undo undoes it, as any command.
    ["key", "Escape"],
    does("works.pick(null)"),
    // Copies keep the clock: Another, and a copy set down.
    does("clock.card('mill')"),
    [["eval", "clock.set('mill', 3, 2)"], "3/2"],
    [["eval", "clock.another()"], "stood at 3/2"],
    [["eval", "clock.pasted()"], "stood at 3/2"],
    ...card("mill", "copies"),
    [
      SAY,
      `150 | 75 | 75 ; 5.127 1 3 of 6 ; peg 150 ; pips used,free,free ; plain ; clocks 1/1,3/2,1/1,1/1 five 1/1,1/1,1/1,1/1,1/1`,
    ],
    shot("copies"),
    // Match. A mill asking 50 a minute of a gatherer that gathers 40 waits a fifth of its ticks: one press sets it to 80%.
    ...stage({ slots: 6 }),
    does("clock.run(300)"),
    ...card("mill", "match-starved"),
    does("clock.run(60)"),
    [["eval", "clock.match()"], "Match on"],
    [["eval", "clock.fields()"], "100 | 50 | 50"],
    shot("match-starved-before"),
    ["tapAt", "clock.middle('#clock-match')"],
    ["wait", 200],
    [["eval", "clock.fields() + ' ; ' + clock.clocks()"], "80 | 40 | 40 ; 1/1,4/5,1/1,1/1,1/1"],
    [["eval", "clock.match()"], "Match off: Still counting what arrives and what is taken"],
    shot("match-starved-after"),
    // A minute on it has not waited once: nothing to set, and pressed, it says so on the line.
    does("clock.run(620)"),
    [["eval", "clock.match()"], "Match off: It did not wait in the last minute"],
    ["tapAt", "clock.middle('#clock-match')"],
    ["wait", 150],
    [["eval", "clock.line().split(' [')[0]"], "It did not wait in the last minute."],
    // The line keeps what it said for 2.6 seconds: waited out, so the pictures after are of their own moment.
    ["wait", 2700],
    // One press is one Undo.
    [["eval", "clock.undo()"], "1/1,1/1,1/1,1/1,1/1"],
    // A gatherer whose mill takes 25 a minute of its 40 stands with its thing in hand: one press sets it to 62.5%.
    [["eval", "clock.set('mill', 1, 2)"], "1/2"],
    does("clock.run(300)"),
    ...card("gatherer", "match-blocked"),
    does("clock.run(100)"),
    [["eval", "clock.match()"], "Match on"],
    [["eval", "clock.fields()"], "100 | 40"],
    shot("match-blocked-before"),
    ["tapAt", "clock.middle('#clock-match')"],
    ["wait", 200],
    [["eval", "clock.fields() + ' ; ' + clock.clocks()"], "62.5 | 25 ; 5/8,1/2,1/1,1/1,1/1"],
    shot("match-blocked-after"),
    // An area: each piece that waited to what it did, the rest left, in one command and so one Undo.
    ...stage({ slots: 6 }),
    does("clock.run(300)"),
    does(`clock.area(6, 6, 8, 14, ${touch})`),
    ["wait", 250],
    does("clock.run(100)"),
    [["eval", "clock.match()"], "Match on"],
    ["tapAt", "clock.middle('#clock-match')"],
    ["wait", 200],
    [["eval", "clock.clocks()"], "1/1,4/5,1/1,1/1,3/4"],
    shot("match-area-after"),
    [["eval", "clock.undo()"], "1/1,1/1,1/1,1/1,1/1"],
    // Five mills with nothing to saw: nothing arrived and nothing was taken.
    ...marked,
    does("clock.run(620)"),
    [["eval", "clock.match()"], "Match off: Nothing arrived and nothing was taken in the last minute"],
    // A field entered and not typed in since says the clock an Undo put back, not what was typed before it.
    ...stage({ slots: 6 }),
    ...card("mill", "undone"),
    ...typeIn(0, "75"),
    ["key", "Enter"],
    ["wait", 150],
    [["eval", "clock.clocks()"], "1/1,3/4,1/1,1/1,1/1"],
    [["eval", "clock.undo()"], "1/1,1/1,1/1,1/1,1/1"],
    [["eval", "document.getElementById('clock-percent').value"], "100"],
    ["key", "Escape"],
    // The yard as every player's is today: no section on a card, and no Clock on the line.
    ...stage({ dark: true }),
    ...card("mill", "dark-mill"),
    [["eval", "String(document.querySelector('.clk') === null) + ' ' + String(clock.up())"], "true true"],
    shot("dark-mill"),
    ...marked,
    [["eval", "clock.line() + ' ' + String(clock.up())"], "5 pieces, 100 Coins [Move Copy Remove Save] false"],
    does("works.pick(null)"),
  ];
}

/** The page's handles are there once its yard is drawn: waited for, 20 seconds at most. */
const READY: Step = [
  "eval",
  `new Promise((ready, never) => { const began = Date.now(); const t = setInterval(() => { if (window.clock && window.works) { clearInterval(t); ready(0); } else if (window.clockFault || Date.now() - began > 20000) { clearInterval(t); never(new Error("the review page did not open: " + (window.clockFault ?? "nothing said"))); } }, 50); })`,
];
/** Ten times on a phone: the slider dragged and let go, and the planks' field tapped so many milliseconds after; what has the keyboard then. */
function tapsPlan(): Checked[] {
  const focused =
    "(() => { const a = document.activeElement; return a === document.querySelectorAll('.clk-field')[2] ? 'the field' : (a?.tagName ?? 'nothing') + '.' + (a?.className ?? ''); })()";
  return [
    ["size", 360, 800],
    ["wait", 400],
    ...Array.from({ length: 10 }, (_, k): Checked[] => [
      does("clock.stage({ slots: 6 })"),
      ["wait", 150],
      ["move", 2, 2],
      does('clock.card("mill", true)'),
      ["wait", 250],
      does("clock.open()"),
      ["wait", 250],
      ...dragTo(100, 120, 137),
      ["upAt", "clock.at(137)"],
      ["wait", 20 * k],
      ["tapAt", "clock.field(2)"],
      ["wait", 80],
      [["eval", focused], "the field"],
    ]).flat(),
  ];
}

const plan: Checked[] = [READY, ...(mode === "taps" ? tapsPlan() : WIDTHS.flatMap(([w, h]) => planAt(w, h)))];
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
await server.stop(true);
rmSync(site, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
