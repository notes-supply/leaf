/**
 * Pictures of outposts taken on the map, from the real built page on the play server with outposts switched on
 * (`WORLD_OUTPOSTS=1`, Leaf's `open`), in Chromium (the kit's driver, `packages/kit/tools/drive.ts`) and in Firefox
 * (`real-firefox.ts` on the graphics card with the tab sized by BiDi), at 360, 412, 1440 and 1920 pixels wide:
 *
 *     bun apps/works/review/outpost-shots.ts <out-dir> [chromium|firefox]
 *
 * Two stagings of Tester, each a play server of its own: at tier 7 with Coins (the map marked with the free gates, the
 * nearest gate's card with its take, a gate another member takes through Leaf while its card is up, and the next free
 * gate of its kind), and at tier 7 holding an outpost taken through Leaf (a gate refused for the tier, the outpost's
 * card with Build here, the page built on it with Home, and its house's give-up warning); and a third (`switch`) where
 * another member holds the gate beside Tester's outpost: built on with no page load, the neighbour's outpost drawn
 * beside, Tester's home drawn from the outpost, and Home again, the page never loaded afresh. The whole tour holds
 * one heavy slot, its memory capped. Pictures land in `<out-dir>/<browser>/<width>-<name>.png`; `WIDTHS=412,1440`
 * shoots only those widths.
 */ /* oxlint-disable no-await-in-loop -- one site staged, one browser run at a time */
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import * as F from "@sequoia-leaf/factory";
import { crowdName } from "@sequoia-leaf/factory/test/crowd.ts";
import { readWorld, type Site } from "@sequoia-leaf/world";

import { freeGates } from "../src/outposts/gates.ts";
import { shootFirefox } from "./shot-firefox.ts";
import { freePort, placeHome, serve, stage } from "./stage.ts";

type Step = readonly unknown[];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

const [outArg = "", only = ""] = process.argv.slice(2);
if (outArg === "") throw new Error("Usage: bun apps/works/review/outpost-shots.ts <out-dir> [chromium|firefox]");
if (process.env["LEAF_OUTPOST_BATCH"] !== "1") {
  const batch = Bun.spawn(
    ["sequoia-heavy", "--memory", "7G", "--seconds", "900", "--", process.execPath, import.meta.path, outArg, only],
    {
      env: { ...process.env, LEAF_OUTPOST_BATCH: "1" },
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  process.exit(await batch.exited);
}
const out = resolve(outArg);
const repo = resolve(import.meta.dir, "..", "..", "..");
const scratch = join(process.env.TMPDIR ?? tmpdir(), "outpost-shots");
const world = readWorld(await Bun.file(join(repo, "packages/world/data/world.json")).text());

const ALL_WIDTHS = [
  [360, 800, 2],
  [412, 915, 2],
  [1440, 900, 1],
  [1920, 1080, 1],
] as const;
const widthsAsked = new Set((process.env.WIDTHS ?? "").split(",").filter(Boolean).map(Number));
const WIDTHS = ALL_WIDTHS.filter(([w]) => widthsAsked.size === 0 || widthsAsked.has(w));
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

const takeHome = (base: string, as?: string) => placeHome(base, world, TESTER_YARD, as);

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

/** Each width's run of a plan, the page opened afresh at its size and building on the home. */
const steps = (plan: Plan, w: number, h: number, ratio: number): Step[] => [
  ["size", w, h, ratio],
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
  const { base, stop } = await serve(repo, site, PAGE, ["--crowd", "31"], true);
  try {
    await setUp(base);
    const signIn = `${base}/sign-in?return_to=${encodeURIComponent(base + PAGE)}`;
    const actions = () => WIDTHS.flatMap(([w, h, r]) => steps(plan, w, h, r));
    if (only !== "firefox") {
      const dir = join(out, "chromium");
      mkdirSync(dir, { recursive: true });
      const file = join(scratch, `${name}-chromium.json`);
      writeFileSync(file, JSON.stringify(actions()));
      console.log(`chromium: ${name}`);
      const child = Bun.spawn([process.execPath, join(repo, "packages/kit/tools/drive.ts"), signIn, dir, file], {
        env: { ...process.env, DRIVE_PORT: String(freePort()) },
        stdout: "ignore",
        stderr: "inherit",
      });
      if ((await child.exited) !== 0) throw new Error("Chromium failed");
    }
    if (only !== "chromium") {
      const dir = join(scratch, name);
      mkdirSync(dir, { recursive: true });
      console.log(`firefox: ${name}`);
      await shootFirefox(signIn, actions(), dir);
      mkdirSync(join(out, "firefox"), { recursive: true });
      for (const f of new Bun.Glob("*.png").scanSync(dir))
        await Bun.write(join(out, "firefox", f), Bun.file(join(dir, f)));
    }
  } finally {
    await stop();
  }
}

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
