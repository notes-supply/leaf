/**
 * Pictures of outposts taken on the map, from the real built page on the play server with outposts switched on
 * (`WORLD_OUTPOSTS=1`, Leaf's `open`), in Chromium (the kit's driver, `packages/kit/tools/drive.ts`) and in Firefox
 * (`real-firefox.ts`'s cost scene on the graphics card at the desktop widths, whose window never comes as narrow as a
 * phone's; headless over WebDriver BiDi at the phones', its viewport set), at 360, 412, 1440 and 1920 pixels wide:
 *
 *     bun apps/works/review/outpost-shots.ts <out-dir> [chromium|firefox]
 *
 * Two stagings of Tester, each a play server of its own: at tier 7 with Coins (the map marked with the free gates, the
 * nearest gate's card with its take, a gate another member takes through Leaf while its card is up, and the next free
 * gate of its kind), and at tier 7 holding an outpost taken through Leaf (a gate refused for the tier, the outpost's
 * card with Build here, the page built on it with Home, and its house's give-up warning); and a third (`switch`) where
 * another member holds the gate beside Tester's outpost: built on with no page load, the neighbour's outpost drawn
 * beside, Tester's home drawn from the outpost, and Home again, the page never loaded afresh; and a fourth (`docks`) on
 * a yard of real size (the factory's large staged yard, tier 7's goals done): a gate taken, loading docks and an unpacker
 * built at the outpost and cart docks at home through the dock, a loading dock joined home by Send to, its route card,
 * the unpacker's card, the carts on the road between the two yards once they begin, and Home. Each browser's run holds
 * one heavy slot, its memory capped. Pictures land in `<out-dir>/<browser>/<width>-<name>.png`; `WIDTHS=1440,412`
 * shoots only those widths, in that order.
 */ /* oxlint-disable no-await-in-loop -- one site staged, one browser run in its slot, at a time */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { fits, yardNeeds } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";
import { crowdName } from "@sequoia-leaf/factory/test/crowd.ts";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld, type Site } from "@sequoia-leaf/world";

import { freeGates } from "../src/outposts/gates.ts";

type Step = readonly unknown[];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** The WebDriver key values of the keys a plan presses by name. */
const KEYS: Readonly<Record<string, string>> = { ArrowDown: "\uE015", Escape: "\uE00C", Enter: "\uE007" };

/**
 * Headless Firefox over WebDriver BiDi, its viewport set to a phone's (`width`, `height`, `ratio`): `url` opened, then
 * each step of `steps` (eval, wait, shot, and taps and keys as the mouse and keyboard give them; a size is the
 * viewport's already), pictures into `dir`. The phones' pictures
 * in Firefox, as the real-Firefox rig cannot make a window that narrow (leaf#841 did the same).
 */
async function headlessFirefox(
  url: string,
  steps: readonly Step[],
  dir: string,
  size: readonly number[],
): Promise<void> {
  const [width = 412, height = 915, ratio = 2] = size;
  const port = 9_500 + Math.floor(Math.random() * 300);
  const profile = join(dir, "firefox-profile");
  rmSync(profile, { recursive: true, force: true });
  mkdirSync(profile, { recursive: true });
  writeFileSync(
    join(profile, "user.js"),
    ['user_pref("focusmanager.testmode", true);', 'user_pref("ui.textScaleFactor", 100);'].join("\n"),
  );
  const browser = Bun.spawn(
    ["firefox", "--headless", "--no-remote", "--profile", profile, `--remote-debugging-port=${port}`],
    { stdout: "ignore", stderr: "ignore" },
  );
  try {
    let ws: WebSocket | null = null;
    for (let tries = 0; tries < 150 && ws === null; tries++) {
      await Bun.sleep(200);
      const socket = new WebSocket(`ws://127.0.0.1:${port}/session`);
      const opened = await new Promise<boolean>((done) => {
        socket.addEventListener("open", () => done(true), { once: true });
        socket.addEventListener("error", () => done(false), { once: true });
      });
      if (opened) ws = socket;
    }
    if (ws === null) throw new Error("Firefox did not start");
    const socket = ws;
    let id = 0;
    const pending = new Map<number, (v: Record<string, unknown>) => void>();
    socket.addEventListener("message", (e) => {
      const msg: unknown = JSON.parse(String(e.data));
      if (isRecord(msg) && typeof msg.id === "number") pending.get(msg.id)?.(msg);
    });
    const send = (method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> =>
      new Promise((done, failed) => {
        const n = ++id;
        pending.set(n, (msg) => {
          if (msg.type === "error") failed(new Error(`${method}: ${String(msg.message)}`));
          else done(isRecord(msg.result) ? msg.result : {});
        });
        socket.send(JSON.stringify({ id: n, method, params }));
      });
    await send("session.new", { capabilities: {} });
    const context = String((await send("browsingContext.create", { type: "tab" })).context);
    await send("browsingContext.setViewport", { context, viewport: { width, height }, devicePixelRatio: ratio });
    await send("browsingContext.navigate", { context, url, wait: "complete" });
    for (const [kind, a] of steps) {
      if (kind === "wait") await Bun.sleep(Number(a));
      else if (kind === "eval") {
        const got = await send("script.evaluate", {
          expression: `(async () => JSON.stringify(await (${String(a)})) ?? "null")()`,
          target: { context },
          awaitPromise: true,
        });
        const value = isRecord(got.result) ? got.result.value : null;
        console.log(typeof value === "string" ? value : JSON.stringify(got).slice(0, 300));
      } else if (kind === "tapAt" || kind === "click") {
        // A real tap, as Chromium's driver gives one: the point worked out on the page, the mouse pressed there.
        const at =
          kind === "click"
            ? `(() => { const r = document.querySelector(${JSON.stringify(a)})?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`
            : String(a);
        const got = await send("script.evaluate", {
          expression: `JSON.stringify(${at})`,
          target: { context },
          awaitPromise: true,
        });
        const value = isRecord(got.result) ? got.result.value : null;
        const p: unknown = typeof value === "string" ? JSON.parse(value) : null;
        if (!isRecord(p) || typeof p.x !== "number" || typeof p.y !== "number")
          throw new Error(`nothing to tap for ${String(a)}`);
        const pointer = [
          { type: "pointerMove", x: Math.round(p.x), y: Math.round(p.y) },
          { type: "pointerDown", button: 0 },
          { type: "pause", duration: 30 },
          { type: "pointerUp", button: 0 },
        ];
        await send("input.performActions", {
          context,
          actions: [{ type: "pointer", id: "mouse", parameters: { pointerType: "mouse" }, actions: pointer }],
        });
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
      } else if (kind === "shot") {
        const shot = await send("browsingContext.captureScreenshot", { context });
        await Bun.write(join(dir, `${String(a)}.png`), Buffer.from(String(shot.data), "base64"));
        console.log(join(dir, `${String(a)}.png`));
      }
    }
  } finally {
    browser.kill();
    await browser.exited;
    rmSync(profile, { recursive: true, force: true });
  }
}

// The runner's own sub-mode: one phone's pictures in headless Firefox, run in its heavy slot (`heavy`).
if (process.argv[2] === "--headless-firefox") {
  const [url = "", file = "", dir = "", w = "412", h = "915", r = "2"] = process.argv.slice(3);
  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(parsed)) throw new Error("steps are a list");
  await headlessFirefox(url, parsed.filter(Array.isArray), dir, [Number(w), Number(h), Number(r)]);
  process.exit(0);
}

const [outArg = "", only = ""] = process.argv.slice(2);
if (outArg === "") throw new Error("Usage: bun apps/works/review/outpost-shots.ts <out-dir> [chromium|firefox]");
const out = resolve(outArg);
const repo = resolve(import.meta.dir, "..", "..", "..");
const scratch = join(process.env.TMPDIR ?? tmpdir(), "outpost-shots");
const locks = join(process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid?.() ?? 1000}`, "sequoia-heavy");
const world = readWorld(await Bun.file(join(repo, "packages/world/data/world.json")).text());

const ALL_WIDTHS = [
  [360, 800, 2],
  [412, 915, 2],
  [1440, 900, 1],
  [1920, 1080, 1],
] as const;
/** The widths asked for (`WIDTHS=1440,412`), in the order asked; every width unless said. */
const widthsAsked = (process.env.WIDTHS ?? "").split(",").filter(Boolean).map(Number);
const WIDTHS =
  widthsAsked.length === 0 ? ALL_WIDTHS : widthsAsked.flatMap((w) => ALL_WIDTHS.filter(([width]) => width === w));
const PAGE = "/play/works/";
const READY =
  "new Promise((ok, bad) => { const t0 = Date.now(); const t = setInterval(() => { if (typeof worksFindOutpost === 'function') { clearInterval(t); ok('ready'); } else if (Date.now() - t0 > 60000) { clearInterval(t); bad(new Error('the world never opened')); } }, 200); })";
/** Presses the visible button whose first line begins with `text`: the last of them (a card's, over the page's own), saying how many there were. */
const press = (text: string): Step => [
  "eval",
  `(() => { const all = [...document.querySelectorAll("button")].filter((b) => b.innerText.trim().split("\\n")[0].startsWith(${JSON.stringify(text)}) && b.getBoundingClientRect().width > 0); const b = all.at(-1); b?.click(); return b ? "pressed " + ${JSON.stringify(text)} + " of " + all.length : "no " + ${JSON.stringify(text)}; })()`,
];
const wait = (ms: number): Step => ["wait", ms];
const does = (js: string): Step => ["eval", `(async () => { const r = await (${js}); return r ?? "done"; })()`];

/** The yard Tester is staged with: tier 7, so a first outpost may be taken and a second waits on tier 7's commission. */
const TESTER_YARD = F.create({ tier: 7, seed: 3 });
const TESTER = F.encode(TESTER_YARD);

/**
 * Other members of the play server's crowd: who take a gate while Tester's card on it is up. Their yard is
 * Tester's with Coins enough in its till, which the rules count with the purse (the play server stages Coins for Tester
 * alone).
 */
const OTHER_YARD = F.create({ tier: 7, seed: 4 });
OTHER_YARD.till = 60_000 * F.MILLI;
/** Members of the play server's crowd, one a run: each takes one gate (a tier 7 yard may take one). */
const OTHERS = Array.from({ length: 8 }, (_, n) => ({
  id: `7e570000-0000-4000-8000-${String(100 + n).padStart(12, "0")}`,
  name: crowdName(n),
}));
/** The first outpost's price. */
const FIRST = F.outpostPrice(0);

/** Stages on the play server at `base`: the game's ops, as Tester or as a member of the crowd named `as`. */
async function stage(base: string, game: string, ops: unknown[], as?: string): Promise<unknown> {
  const res = await fetch(`${base}/test/play/${game}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: base,
      ...(as === undefined ? {} : { cookie: `seq_session=as-${as.toLowerCase()}` }),
    },
    body: JSON.stringify({ stage: ops }),
  });
  if (!res.ok) throw new Error(`staging ${game}: ${res.status}`);
  const body: unknown = await res.json();
  return typeof body === "object" && body !== null && "made" in body ? body.made : null;
}

/** Tester's home taken (or the crowd member `as`'s): the first home site, town by town, whose box holds the yard, as `pair.ts` takes it. */
async function takeHome(base: string, as?: string, yard: F.Yard = TESTER_YARD): Promise<Site> {
  const need = yardNeeds(yard);
  const order = world.towns.flatMap((t) => world.sites.filter((s) => s.kind === "home" && s.town === t.id));
  let said: unknown = null;
  for (const site of order.filter((s) => fits(s, need)).slice(0, 40)) {
    said = await stage(base, "world", [{ home: site.id }], as);
    if (isRecord(said) && said.is === "held" && typeof said.site === "number") {
      const at = said.site;
      const taken = world.sites.find((s) => s.id === at);
      if (taken !== undefined) return taken;
    }
  }
  throw new Error(`no home taken: ${JSON.stringify(said)}`);
}

/** A play server on `site`'s pages; stopped by the returned function. */
async function serve(site: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const probe = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data: () => undefined } });
  const port = probe.port;
  probe.stop(true);
  const base = `http://127.0.0.1:${port}`;
  const server = Bun.spawn(["bun", "apps/api/test/play.ts", String(port), site, "--world", "14", "--crowd", "31"], {
    cwd: repo,
    env: { ...process.env, BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0", WORLD_OUTPOSTS: "1" },
    stdout: "ignore",
    stderr: "pipe",
  });
  const up = Date.now();
  while (
    !(await fetch(base + PAGE).then(
      (r) => r.ok,
      () => false,
    ))
  ) {
    if (server.exitCode !== null || Date.now() - up > 90_000)
      throw new Error(`the play server did not come up: ${(await new Response(server.stderr).text()).slice(-2000)}`);
    await Bun.sleep(300);
  }
  return { base, stop: async () => void (server.kill(), await server.exited) };
}

/** Runs `cmd` holding a heavy slot, its memory capped, once 6 GiB are free. */
async function heavy(cmd: string[], env: Record<string, string> = {}): Promise<void> {
  const free = (): number => {
    const m = /MemAvailable:\s+(\d+)/.exec(readFileSync("/proc/meminfo", "utf8"));
    return Number(m?.[1] ?? 0) / 1_048_576;
  };
  while (free() < 6) await Bun.sleep(5_000);
  const run = Bun.spawn(
    [
      "flock",
      "-w",
      "3300",
      join(locks, "slot-1.lock"),
      "systemd-run",
      "--user",
      "--scope",
      "-q",
      "-p",
      "MemoryMax=5G",
      "-p",
      "MemorySwapMax=2G",
      ...cmd,
    ],
    { cwd: repo, env: { ...process.env, ...env }, stdout: "pipe", stderr: "pipe" },
  );
  const [said, err, code] = await Promise.all([
    new Response(run.stdout).text(),
    new Response(run.stderr).text(),
    run.exited,
  ]);
  if (code !== 0) throw new Error(`${cmd.join(" ")} failed:\n${said}\n${err}`.slice(-3000));
  console.log(said.trim().split("\n").slice(-12).join("\n"));
}

/** What a staging shows at one width, its pictures named after the width. */
type Plan = (w: number, shot: (name: string) => Step) => Step[];

/**
 * Tester at tier 7 with Coins: the marked map, a free gate's card, a gate another member takes meanwhile, the next free
 * one. Each run (a width in a browser) has a gate of its own taken, still free as its picker opens.
 */
const free = (near: Site, gones: readonly Site[]): Plan => {
  let run = 0;
  return (_w, shot) => {
    const [gone, other] = [gones[run % gones.length], OTHERS[run % OTHERS.length]];
    run++;
    if (gone === undefined || other === undefined) throw new Error("no gate to take");
    return [
      does("worksFindOutpost()"),
      wait(4_000),
      shot("map"),
      does(`worksPickGate(${near.id})`),
      wait(1_500),
      shot("free"),
      does(`worksPickGate(${gone.id})`),
      wait(1_000),
      // The other member takes it through Leaf while Tester's card on it is up.
      does(
        `fetch("/test/play/world", { method: "POST", headers: { "content-type": "application/json" }, body: ${JSON.stringify(
          JSON.stringify({ stage: [{ outpost: gone.id, price: FIRST, by: other.id }] }),
        )} }).then((r) => r.text())`,
      ),
      wait(1_000),
      press("Take for"),
      wait(1_200),
      shot("taken"),
      press("Next free gate"),
      wait(1_500),
      shot("next"),
    ];
  };
};

/** Tester at tier 7 holding an outpost: a gate refused, the outpost's card with Build here, built on with Home, its house's give-up. */
const holding =
  (near: Site, outpost: Site): Plan =>
  (_w, shot) => [
    does("worksFindOutpost()"),
    wait(4_000),
    does(`worksPickGate(${near.id})`),
    wait(1_500),
    shot("refused"),
    press("Back"),
    wait(1_500),
    does(`worksSeeSite(${outpost.id})`),
    wait(3_000),
    shot("yours"),
    press("Build here"),
    wait(9_000),
    ["eval", READY],
    wait(3_000),
    does(`worksSeeSite(${outpost.id})`),
    wait(3_000),
    shot("building"),
    does("worksShowHouse()"),
    wait(3_000),
    shot("house"),
    press("Give up this outpost"),
    wait(800),
    shot("give-up"),
  ];

/**
 * Tester at tier 7 holding an outpost, another member the gate beside it: Build here with no page load (a mark left on
 * the page is still there after), the outpost with the neighbour's beside it, Tester's home seen from the outpost (drawn
 * from Tester's own state), and Home again.
 */
const switching =
  (outpost: Site, beside: Site, home: () => Site | undefined): Plan =>
  (_w, shot) => [
    does("(window.__notLoaded = 'kept')"),
    does(`worksSeeSite(${outpost.id})`),
    wait(3_000),
    press("Build here"),
    wait(4_000),
    does("window.__notLoaded ?? 'loaded afresh'"),
    shot("built"),
    does(`worksSeeSite(${beside.id})`),
    wait(4_000),
    shot("neighbour"),
    does(`worksSeeSite(${home()?.id ?? -1})`),
    wait(5_000),
    shot("home-beside"),
    does(`worksSeeSite(${outpost.id})`),
    wait(3_000),
    press("Home"),
    wait(4_000),
    does("window.__notLoaded ?? 'loaded afresh'"),
    shot("home"),
  ];

/** A yard of real size that may take an outpost: the factory's large staged yard, every goal of tier 7 done. */
function bigYard(): F.Yard {
  const y = staged("large");
  y.done = [...new Set([...y.done, ...F.create({ tier: 7 }).done])];
  F.reopen(y);
  return y;
}
const BIG_YARD = bigYard();

/** Presses the visible button whose first line is `text` exactly: the last of them. */
const pressExactly = (text: string): Step => [
  "eval",
  `(() => { const all = [...document.querySelectorAll("button")].filter((b) => b.innerText.trim().split("\\n")[0] === ${JSON.stringify(text)} && b.getBoundingClientRect().width > 0); all.at(-1)?.click(); return "pressed " + ${JSON.stringify(text)} + " of " + all.length; })()`,
];
/** A tile of the yard you build in kept by the page under `key` (`worksFreeTiles`), where it lies on the screen. */
const kept = (key: string, n: number): string =>
  `(() => { const t = JSON.parse(localStorage.getItem(${JSON.stringify(key)}) ?? "[]")[${n}]; return worksYardTileAt(t.x, t.y); })()`;
/** A kind's slot in the dock (`aria-label` its name), brought into view, where it lies on the screen. */
const slot = (name: string): string =>
  `(() => { const b = document.querySelector('#dock [aria-label="${name}"]'); b.scrollIntoView({ block: "nearest", inline: "center" }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`;
/** Builds a piece of the kind named `name` on the kept tile: its slot taken up, the tile pressed, the slot put down. */
const build = (name: string, key: string, n: number): Step[] => [
  ["tapAt", slot(name)],
  wait(700),
  ["tapAt", kept(key, n)],
  wait(1_500),
  ["tapAt", slot(name)],
  wait(600),
];
/** Puts away the card that is up, by its close button (Escape with no card up would open the settings). */
const CLOSE_CARD = does(
  "[...document.querySelectorAll('button[aria-label=\"Close\"]')].filter((b) => b.getBoundingClientRect().width > 0).at(-1)?.click()",
);
/** Your outpost's site, as Leaf says it, kept on the page as `window.__op`. */
const OUTPOST_SITE = does(
  "fetch('/v1/game/world').then((r) => r.json()).then((b) => (window.__op = b.my_outposts?.outposts?.[0]?.site ?? null))",
);

/**
 * Tester on a yard of real size: its first run takes a gate, builds on it (two loading docks and an unpacker), builds two
 * cart docks at home, joins a loading dock home by Send to, and shows its route card, the unpacker's card, the carts on
 * the map once they begin (`withCarts`) and Home; a later run shows the picker from the dock left free, and its cards.
 */
const docking = (withCarts: (w: number) => boolean): Plan => {
  let run = 0;
  return (w, shot) => {
    const first = run++ === 0;
    const onOutpost: Step[] = [
      OUTPOST_SITE,
      does("worksSeeSite(window.__op)"),
      wait(3_000),
      press("Build here"),
      wait(7_000),
    ];
    if (!first)
      return [
        ...onOutpost,
        ["tapAt", kept("proof-outpost", 1)],
        wait(2_000),
        shot("dock-card"),
        press("Send to"),
        wait(5_000),
        ["key", "ArrowDown"],
        wait(2_000),
        shot("send-home"),
        pressExactly("Back"),
        wait(2_000),
        ["tapAt", kept("proof-outpost", 2)],
        wait(2_000),
        shot("unpacker-card"),
      ];
    return [
      does("(window.__notLoaded = 'kept')"),
      does("worksFindOutpost()"),
      wait(5_000),
      ["key", "ArrowDown"],
      wait(2_000),
      shot("gate"),
      press("Take for"),
      wait(4_000),
      ...onOutpost,
      does(
        "(localStorage.setItem('proof-outpost', JSON.stringify(worksFreeTiles(3))), localStorage.getItem('proof-outpost'))",
      ),
      ...build("Loading dock", "proof-outpost", 0),
      ...build("Loading dock", "proof-outpost", 1),
      ...build("Unpacker", "proof-outpost", 2),
      shot("outpost-built"),
      does("worksSeeSite(window.__op)"),
      wait(3_000),
      pressExactly("Home"),
      wait(7_000),
      does(
        "(localStorage.setItem('proof-home', JSON.stringify(worksFreeTiles(2))), localStorage.getItem('proof-home'))",
      ),
      ...build("Cart dock", "proof-home", 0),
      ...build("Cart dock", "proof-home", 1),
      shot("home-docks"),
      ...onOutpost,
      ["tapAt", kept("proof-outpost", 0)],
      wait(2_000),
      shot("dock-card"),
      press("Send to"),
      wait(5_000),
      shot("send-to"),
      ["key", "ArrowDown"],
      wait(2_000),
      shot("send-home"),
      press("Send here"),
      wait(4_000),
      shot("joined"),
      ["tapAt", kept("proof-outpost", 0)],
      wait(2_000),
      shot("route-card"),
      CLOSE_CARD,
      wait(800),
      ["tapAt", kept("proof-outpost", 2)],
      wait(2_000),
      shot("unpacker-card"),
      CLOSE_CARD,
      // Once its carts have begun, the road between the two yards framed by the free dock's picker, the carts on it.
      ...(withCarts(w)
        ? [
            wait(190_000),
            ["tapAt", kept("proof-outpost", 1)] as Step,
            wait(2_000),
            press("Send to"),
            wait(5_000),
            shot("carts-on-road"),
            pressExactly("Back"),
            wait(2_000),
          ]
        : []),
      does("worksSeeSite(window.__op)"),
      wait(3_000),
      pressExactly("Home"),
      wait(6_000),
      does("window.__notLoaded ?? 'loaded afresh'"),
      shot("home"),
    ];
  };
};

/** Each width's run of a plan, the page opened afresh at its size and building on the home. */
const steps = (plan: Plan, w: number, h: number, ratio: number, size: boolean): Step[] => [
  ...(size ? [["size", w, h, ratio]] : []),
  [
    "eval",
    "(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('works-builds-on')) localStorage.removeItem(k); location.reload(); return 'afresh'; })()",
  ],
  wait(4_000),
  ["eval", READY],
  wait(3_000),
  ...plan(w, (name) => ["shot", `${w}-${name}`]),
];

async function shoot(site: string, name: string, plan: Plan, setUp: (base: string) => Promise<void>): Promise<void> {
  const { base, stop } = await serve(site);
  try {
    await setUp(base);
    const signIn = `${base}/sign-in?return_to=${encodeURIComponent(base + PAGE)}`;
    if (only !== "firefox") {
      const dir = join(out, "chromium");
      mkdirSync(dir, { recursive: true });
      const file = join(scratch, `${name}-chromium.json`);
      writeFileSync(file, JSON.stringify(WIDTHS.flatMap(([w, h, r]) => steps(plan, w, h, r, true))));
      console.log(`chromium: ${name}`);
      await heavy(["bun", join(repo, "packages/kit/tools/drive.ts"), signIn, dir, file]);
    }
    if (only !== "chromium")
      for (const [w, h, r] of WIDTHS.filter(([width]) => width < 1_000 || allHeadless)) {
        const dir = join(out, "firefox");
        mkdirSync(dir, { recursive: true });
        const file = join(scratch, `${name}-firefox-${w}.json`);
        writeFileSync(file, JSON.stringify(steps(plan, w, h, r, false)));
        console.log(`firefox headless: ${name} ${w}`);
        try {
          await heavy([
            "bun",
            import.meta.path,
            "--headless-firefox",
            signIn,
            file,
            dir,
            String(w),
            String(h),
            String(r),
          ]);
        } catch (e) {
          console.log(`firefox headless: ${name} ${w} failed: ${String(e).slice(-400)}`);
        }
      }
    if (only !== "chromium")
      for (const [w, h, r] of WIDTHS.filter(([width]) => width >= 1_000 && !allHeadless)) {
        const dir = join(scratch, `${name}-firefox-${w}`);
        rmSync(dir, { recursive: true, force: true });
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, "init.js"), "");
        writeFileSync(join(dir, "steps.json"), JSON.stringify(steps(plan, w, h, r, false)));
        console.log(`firefox: ${name} ${w}`);
        try {
          await heavy(["bun", join(repo, "apps/works/review/real-firefox.ts"), signIn, "cost", `${w}x${h}`, "2", dir], {
            COST_DPR: String(r),
            PATH: `${process.env.HOME}/.cache/sequoia-rig/sway-local/bin:${process.env.PATH}`,
            RENDER: process.env.RENDER ?? "/dev/dri/renderD129",
          });
        } catch (e) {
          console.log(`firefox: ${name} ${w} failed: ${String(e).slice(-400)}`);
        }
        mkdirSync(join(out, "firefox"), { recursive: true });
        for (const f of new Bun.Glob("*.png").scanSync(dir))
          await Bun.write(join(out, "firefox", f), Bun.file(join(dir, f)));
      }
  } finally {
    await stop();
  }
}

rmSync(scratch, { recursive: true, force: true });
mkdirSync(scratch, { recursive: true });
const site = join(scratch, "site");
console.log("build the pages");
const built = Bun.spawnSync(["bun", "packages/kit/tools/build-pages.ts", site], {
  cwd: repo,
  stdout: "pipe",
  stderr: "pipe",
});
if (built.exitCode !== 0) throw new Error(built.stderr.toString().slice(-3000));

// The gates as Tester's home sees them, nearest first: the nearest shown, the next taken by somebody meanwhile, one held.
const homeGuess = world.sites.find((s) => s.kind === "home" && s.town === 0);
const gates = freeGates(world, new Set(), homeGuess);
// Eight runs a staging (four widths, two browsers): a gate of its own taken in each, and one more held.
const [near, ...rest] = gates;
const gones = rest.slice(0, 8);
const held = rest[8];
if (near === undefined || gones.length < 8 || held === undefined) throw new Error("fewer than ten gates");

/** Whether every Firefox width runs headless (`FIREFOX_HEADLESS=1`): a plan that taps and presses keys, which the graphics-card rig cannot. */
const allHeadless = process.env.FIREFOX_HEADLESS === "1";

/** Which stagings are shot (`STAGINGS=free` or `holding`; both unless said). */
const stagings = new Set((process.env.STAGINGS ?? "free,holding").split(","));
if (stagings.has("free"))
  await shoot(site, "free", free(near, gones), async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
    await stage(base, "town", [{ coins: 1_000_000 }]);
    for (const other of OTHERS) {
      await stage(base, "works", [{ text: F.encode(OTHER_YARD) }], other.name);
      await takeHome(base, other.name);
    }
  });
if (stagings.has("docks"))
  await shoot(
    site,
    "docks",
    docking((w) => w >= 1_000),
    async (base) => {
      await stage(base, "works", [{ text: F.encode(BIG_YARD) }]);
      await takeHome(base, undefined, BIG_YARD);
      await stage(base, "town", [{ coins: 1_000_000 }]);
    },
  );
if (stagings.has("switch")) {
  // The gate beside Tester's: another of the same town, which a member of the crowd holds.
  const beside = world.sites.find((s) => s.kind === "outpost" && s.town === held.town && s.id !== held.id);
  const other = OTHERS[0];
  if (beside === undefined || other === undefined) throw new Error("no gate beside the held one");
  const homes: { tester?: Site } = {};
  await shoot(
    site,
    "switch",
    switching(held, beside, () => homes.tester),
    async (base) => {
      await stage(base, "works", [{ text: TESTER }]);
      homes.tester = await takeHome(base);
      await stage(base, "town", [{ coins: 1_000_000 }]);
      const mine = await stage(base, "world", [{ outpost: held.id, price: FIRST }]);
      if (!isRecord(mine) || mine.is !== "done") throw new Error(`no outpost taken: ${JSON.stringify(mine)}`);
      await stage(base, "works", [{ text: F.encode(OTHER_YARD) }], other.name);
      await takeHome(base, other.name);
      const theirs = await stage(base, "world", [{ outpost: beside.id, price: FIRST, by: other.id }]);
      if (!isRecord(theirs) || theirs.is !== "done") throw new Error(`no outpost beside: ${JSON.stringify(theirs)}`);
    },
  );
}
if (stagings.has("holding"))
  await shoot(site, "holding", holding(near, held), async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
    await stage(base, "town", [{ coins: 1_000_000 }]);
    const said = await stage(base, "world", [{ outpost: held.id, price: FIRST }]);
    if (!isRecord(said) || said.is !== "done") throw new Error(`no outpost taken: ${JSON.stringify(said)}`);
  });
console.log(`pictures in ${out}`);
