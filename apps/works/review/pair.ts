/**
 * A tier-2 pair of the Works: the same views at two commits, side by side at native size.
 *
 *     bun apps/works/review/pair.ts <left-ref> <right-ref> [out-dir] [--size WxH] [--yard <stage>|docks] [--serve <side>=<flags>]...
 *         [--titles] [--offers] [--cat] [--type | --spacing] [--as-player] [--time [--swiftshader]] [--only <pattern>] [--borders] [--plot <id>] [--home <site>] [--sign]
 *
 * Each ref is checked out in a worktree of its own (`git worktree add --detach`), installed, its pages
 * built with its own world data, and played on a play server of its own (`apps/api/test/play.ts --world
 * 14`, Tester with a mid yard placed on a home site of the capital as the claim route places it, and each
 * neighbour's on theirs), one ref after the other. The kit's drive
 * (`packages/kit/tools/drive.ts`, this checkout's) looks at each view through the page's own hook
 * (`worksCountryAt`) and the wheel, and takes a picture. Worktrees, builds and servers go when it ends,
 * however it ends; the pictures stay in `out-dir` (under `TMPDIR`, or `~/.cache`, unless given):
 * `left/<view>.png`, `right/<view>.png` and `sheet-<view>.png`, each sheet captioned with the refs, the
 * view, its scale and the browser's WebGL renderer. `--sites 188,193` adds each of those sites (as this checkout's world
 * has them) whole, and its north side close enough for hedgerows, on the desktop and on a phone: the same place on both sides, so a site one side lacks
 * shows what lay there before it. Fetch a pull request's head first
 * (`git fetch origin +pull/633/head:refs/remotes/origin/pr/633`). `--serve right="--crowd 22 --riders 20"` gives a
 * side's play server more flags (each ref's own server knows only its own). It is a heavy run: start it under a
 * memory cap and a slot, as the project's rules say. `--yard large` stages Tester's yard as that staged yard
 * (`packages/factory/test/yards.ts`) instead, on the first home site that fits it (`fits`), the capital's first;
 * `--yard docks`, the large one with three loading docks at its south end (`docked`). Each is staged as its text, so a
 * side whose own stages lack it stages it all the same.
 * `--as-player` opens the page as a player's device does, afresh, and looks at the yard: as it opens, one and two
 * zoom steps out (the zoom-out key) and eight, on a phone (412x915), a Fold's inner screen (904x1000) and a desktop
 * (`--size`); dragged to each side of the plots it bought and of its land; and a neighbour's yard visited.
 * `--time` (with `--as-player`) times instead: the phone's yard opened afresh three times (milliseconds from the
 * page's start to its first picture), then 20 seconds of its frames standing at the zoom it opens at, by the page's
 * own meter (`?meter`), then some 20 seconds of them dragged back and forth across the middle (the meter, and each
 * frame's interval), into `<side>/timing.json`; `--swiftshader` draws on the CPU, as a slow phone's card is timed. With
 * `--looks`, `--time` times each look instead, on the desktop and on a phone, standing and dragged the same way.
 * `--cat` plays each ref's `cat.json` (it stages its own yard and resets that cat's greeting) and pairs the cat at
 * rest, the questions and the answer about carts. The tour's remaining pictures stay in each side's folder.
 * `--offers` uses the tour on a hall yard for the loading dock's Send to and a short home-site offer, then the dock
 * sending to a town and its card (`offerViews`), Tester and another member having sold hull sections and steel hulls
 * to Saltby's building. Give each server `--regions <dir>:<n>` for a grown world's towns.
 * `dock-end` scrolls the right side to the end.
 * `--thanks` stages eleven invented plaques on the board in Guild Town's hall through the tuning route (the play server
 * as staff, `--admin`), and looks at the hall close in on both sides; then, on the PR's side alone, the board opened by
 * a press on the hall and scrolled to its end (desktop and phone), and from the capital's card, a plaque's See their
 * yard pressed (desktop).
 * `--titles` opens the founder's gift and Account settings, then a neighbour's home with and without a title,
 * pressing the title where there is one, on a desktop and a phone.
 * `--type` compares the kit's text in the Works, town and Critters, one browser per ref, a CSS pixel to a screen
 * pixel. Run the whole sequence on the hall yard (the default): views share state. The extra News view tries
 * Minecraft on the right. Each side's type.log records the card class, height, scroll distance and bottom in px.
 * `--plot <id>` uses the tour to bring that plot into view at its sign (its middle, where not for sale) and open its card, on the desktop and
 * on a phone (`seePlot`); `--home <site>` takes Tester's home on that site instead of the first that fits; `--yard tier6`
 * is a new yard with every goal below tier 6 done, so land past the first ring is for sale.
 * `--plot sale` taps Resin Grove at 320, 360 and 412 wide, then buys the quarry and taps the grove
 * again with too few Coins. The right side must show the whole card without scrolling.
 * `--spacing` takes the same game views and the raid, each with a second copy outlining the
 * visible content boxes in cyan. Each side's type.log records section height and scroll, plus the
 * visible items, clipped labels and rendered picture sizes for each strip. The run writes strips.tsv
 * and fails if a strip or grid wraps differently, including the trays in Storage and each offer's signs.
 * `--orders` stages the towns' orders as the play server's `orders` stage does (three neighbours have given to Saltby's,
 * Tester's carts on the road there), waits for Tester's first carts to give, and opens Saltby's card on the desktop and
 * on a phone: what the order wants, has, and pays. With `--anyone`, the order opened seven hours ago, open to all.
 * `--homes <n>` holds n homes in all: Tester's, the 14 neighbours' and one each for n - 15 of the crowd (the server's
 * `--crowd`, staged as themselves), the capital's free sites first in their order, then each town's (at most 215).
 * `--seconds <n>` times each view for n seconds standing and n dragged (20 unless given). `--profile` (with `--time`)
 * samples each timed view's main thread for 5 seconds first, standing, into `<side>/<view>.cpuprofile` and `.txt` (the
 * 30 functions that spent most themselves), both sides' pages built with this checkout's builder keeping their names.
 * `--tunnel` points at each mouth of a tunnel and opens its card by mouse and by touch, then checks a mill under the HUD.
 * `--hand` checks the line over the tools and Cancel beside a running tier 7 project for five seconds at each desktop size.
 */
/* oxlint-disable no-await-in-loop -- one ref after the other, and a server waited on until it answers */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

import { fits, yardNeeds } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";
import { crowdName } from "@sequoia-leaf/factory/test/crowd.ts";
import { docked, isStage, must, type Stage, staged, STAGES } from "@sequoia-leaf/factory/test/yards.ts";

const args = process.argv.slice(2);
/** A bare flag: whether it was given, taken out of the arguments. */
const given = (name: string): boolean => {
  const at = args.indexOf(name);
  if (at >= 0) args.splice(at, 1);
  return at >= 0;
};
const offers = given("--offers");
/** `--machines`: the breaker's and the charger's cards from the dock, on the hall yard with tier 9 done, at 412 and the desktop. */
const machines = given("--machines");
const spacing = given("--spacing");
const typeGiven = given("--type") || spacing;
const plotAt = args.indexOf("--plot");
/** `--plot <id>`: the views are that plot's card, opened at its sign (`plotViews`). */
const plotShown = plotAt >= 0 ? (args.splice(plotAt, 2)[1] ?? "") : null;
const homeAt = args.indexOf("--home");
/** `--home <site>`: Tester's home taken there. */
const homeGiven = homeAt >= 0 ? Number(args.splice(homeAt, 2)[1]) : null;
const hand = given("--hand");
const tunnel = given("--tunnel");
const sizeAt = args.indexOf("--size");
const yardAt = args.indexOf("--yard");
const yardGiven = yardAt >= 0 ? (args.splice(yardAt, 2)[1] ?? "") : offers || typeGiven ? "hall" : "mid";
/**
 * Yards staged by their text besides the stages: `docks` (`docked`: the large one with three docks at its south end);
 * and of before the world, one that built nothing but its depot, on two plots, and one owning every guild plot.
 */
const MORE = ["docks", "bare", "guild", "tier6"] as const;
const isMore = (v: string): v is (typeof MORE)[number] => MORE.some((m) => m === v);
if (!isStage(yardGiven) && !isMore(yardGiven)) throw new Error(`--yard: one of ${[...STAGES, ...MORE].join(", ")}`);
const yardStage: Stage | (typeof MORE)[number] = yardGiven;

/** The yard staged for Tester: a stage by its name, or one of `MORE`. */
function yardNow(): F.Yard {
  if (hand) return counting();
  if (tunnel) {
    // A grade VIII tunnel running north under the line to the hall.
    const y = staged("hall");
    y.done = F.create({ tier: 9, seed: 3 }).done;
    F.reopen(y);
    const [x, z] = y.land.depot;
    must(y, { do: "build", kind: "tunnel", x: x + 2, y: z - 4, dir: 3, grade: 8, span: 1 });
    return y;
  }
  if (machines) {
    // The hall yard with tier 9 done, as `--tunnel` stages it: every machine whose card is pictured unlocked.
    const y = staged("hall");
    y.done = F.create({ tier: 9, seed: 3 }).done;
    F.reopen(y);
    return y;
  }
  if (plotShown === "sale") return Object.assign(staged("hall"), { till: 0 });
  if (isStage(yardStage)) return staged(yardStage);
  if (yardStage === "docks") return docked();
  if (yardStage === "tier6") return F.create({ tier: 6, seed: 3 });
  if (yardStage === "guild") {
    const y = staged("large");
    for (const p of y.land.plots) if (!y.plots.includes(p.plot)) y.plots.push(p.plot);
    return y;
  }
  // Its depot, and a plot of the first ring owned besides; run a while, as production's were.
  const y = staged("new");
  const next = y.land.plots.find((p) => p.ring === 1 && p.clearing === null && !y.plots.includes(p.plot));
  if (next !== undefined) y.plots.push(next.plot);
  for (let k = 0; k < 600; k++) F.step(y);
  return y;
}
/** Two crates feeding the project in hand, with enough tools unlocked to reach the tier panel. */
function counting(): F.Yard {
  const y = F.create({ tier: 7, seed: 3 });
  y.done.push(F.goal("grower"), F.goal("lattices"), F.goal("starfolio"), F.goal("dishes"));
  F.reopen(y);
  must(y, { do: "take", node: "counting" });
  const [x, z] = y.land.depot;
  for (const [dx, dir, item] of [
    [-2, 0, "clock"],
    [2, 2, "coil"],
  ] as const) {
    must(y, { do: "build", kind: "crate", x: x + dx, y: z, dir });
    const row = F.holderOf(y, F.at(y, x + dx, z));
    for (let k = 0; k < y.open.crate; k++) F.put(y.holders, row, F.item(item));
  }
  F.deliver(y, F.item("clock"), 744);
  F.deliver(y, F.item("coil"), 5072);
  F.deliver(y, F.item("lattice"), 25000);
  return y;
}

/** On the tour page, watch every frame from picking up a crate to aiming it at the depot.
 * A steady box alone doesn't prove the button works: a panel can take its presses. */
async function watchHand(check: boolean) {
  const bars = new Set<string>();
  const panels = new Set<string>();
  const cancels = new Set<string>();
  const counts = new Set<string | null>();
  const hits = new Set<boolean>();
  const missed = new Set<string | null>();
  const start = performance.now();
  let frames = 0;
  do {
    frames++;
    const bar = document.querySelector("#hand");
    const panel = document.querySelector("#panel");
    const count = panel?.querySelector(".goals-projects .goal.lit .gl-n");
    if (!bar || !panel || !count) throw new Error("Missing tools or project in hand");
    bars.add(JSON.stringify(bar.getBoundingClientRect()));
    panels.add(JSON.stringify(panel.getBoundingClientRect()));
    counts.add(count.textContent);
    if (!document.querySelector("#dock button")) throw new Error("Missing toolbar");
    for (const b of document.querySelectorAll("#dock button, #hand button")) {
      const r = b.getBoundingClientRect();
      const hit = b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      if (!hit) missed.add(b.ariaLabel);
      if (b.ariaLabel === "Cancel") {
        if (!bar.querySelector('[aria-label="Rotate"]')) throw new Error("Missing Rotate");
        cancels.add(JSON.stringify(r));
        hits.add(hit);
      }
    }
    await new Promise<void>((done) => requestAnimationFrame(() => done()));
  } while (performance.now() - start < 5000);
  const result = {
    width: innerWidth,
    frames,
    hand: bars.size,
    panel: panels.size,
    cancel: cancels.size,
    counts: counts.size,
    hits: [...hits],
    missed: [...missed],
  };
  if (counts.size < 2 || (check && (bars.size !== 1 || panels.size !== 1 || cancels.size !== 1 || missed.size)))
    throw new Error(JSON.stringify(result));
  return result;
}

function machineViews(): View[] {
  const fonts = ["eval", "document.fonts.ready.then(() => true)"];
  // A kind's button in the dock, brought into view: pointing at it, or a finger kept on it, shows its card.
  const button = (name: string): string =>
    `(() => { const b = document.querySelector('#dock [aria-label="${name}"]'); b.scrollIntoView({ block: 'nearest', inline: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`;
  const closed = ["eval", "(works.close(), 'closed')"];
  const desk = { w: W, h: H, ratio: 1 };
  return ["Breaker", "Charger"].flatMap((name): View[] => [
    {
      name: `desk-${name.toLowerCase()}`,
      what: `The ${name.toLowerCase()}'s card, pointed at in the dock`,
      ...desk,
      acts: [closed, ["wait", 800], ["moveAt", button(name)], ["wait", 900], fonts],
    },
    {
      name: `p412-${name.toLowerCase()}`,
      what: `The ${name.toLowerCase()}'s card, a finger kept on it in the dock`,
      ...PHONE,
      acts: [closed, ["wait", 800], ["finger", "down", button(name)], ["wait", 900], fonts],
    },
  ]);
}

function handViews(check: boolean): View[] {
  const open = [
    "eval",
    `(() => {
    works.close();
    works.pick(null);
    const [x, y] = works.state().land.depot;
    if (!document.querySelector('#hand .undo')) works.build('belt', x + 3, y + 2);
    works.open('tier');
    document.querySelector('#panel .goals-projects .goal.lit').scrollIntoView({ block: 'end' });
    return works.state().hand;
  })()`,
  ];
  const pick = ["eval", "(works.pick('crate'), works.state().tool)"];
  const ground = ["moveAt", "works.page(works.state().land.depot[0], works.state().land.depot[1] + 3)"];
  const depot = ["moveAt", "works.page(...works.state().land.depot)"];
  const watch = ["eval", `(window.handTest = (${watchHand.toString()})(${check}), 'watching')`];
  const shots: View[] = [];
  for (const [w, h] of [
    [1440, 900],
    [1920, 1080],
  ] as const) {
    const desk = { w, h, ratio: 1 };
    shots.push(
      { ...desk, name: "idle-" + w, what: "Nothing in hand", acts: [open, ["wait", 500]] },
      { ...desk, name: "open-" + w, what: "A crate over open ground", acts: [watch, pick, ground, ["wait", 1000]] },
      {
        ...desk,
        name: "blocked-" + w,
        what: "A crate over the depot",
        acts: [depot, ["wait", 500], ["eval", "window.handTest"]],
      },
    );
  }
  shots.push(
    {
      w: 2304,
      h: 900,
      ratio: 1,
      name: "wide",
      what: "Room beside the tools",
      acts: [open, pick, ground, ["wait", 500]],
    },
    { ...PHONE, name: "phone", what: "A crate in hand", acts: [open, pick, ["wait", 500]] },
  );
  return shots;
}

const [W = 1440, H = 900] = (sizeAt >= 0 ? (args.splice(sizeAt, 2)[1] ?? "") : "1440x900").split("x").map(Number);
// Named places looked at on the desktop and on a phone: `--looks seam=1292,0,16;far=2048,1024,0` (x, y in world tiles, then
// screen pixels a tile, 0 furthest out). With `--serve right="--regions <dir>:<n>"`, that side's play server holds the
// regions grown past the first (`apps/api/test/play.ts`).
const looksAt = args.indexOf("--looks");
const looks = (looksAt < 0 ? "" : (args.splice(looksAt, 2)[1] ?? ""))
  .split(";")
  .filter((l) => l !== "")
  .map((l) => {
    const [name = "", at = ""] = l.split("=");
    const [x = Number.NaN, y = Number.NaN, scale = Number.NaN] = at.split(",").map(Number);
    if (name === "" || ![x, y, scale].every(Number.isFinite)) throw new Error(`--looks: name=x,y,scale, not ${l}`);
    return { name, x, y, scale };
  });
const sitesAt = args.indexOf("--sites");
/** Sites looked at whole, close in, besides the views every pair has. */
const closeIn = sitesAt < 0 ? [] : (args.splice(sitesAt, 2)[1] ?? "").split(",").map(Number);
/** More flags for a side's play server, as `--serve left=...` or `--serve right=...`. */
const serve: Record<"left" | "right", string[]> = { left: [], right: [] };
for (let at = args.indexOf("--serve"); at >= 0; at = args.indexOf("--serve")) {
  const [side = "", ...rest] = (args.splice(at, 2)[1] ?? "").split("=");
  if (side !== "left" && side !== "right") throw new Error("--serve left=<flags> or --serve right=<flags>");
  serve[side].push(
    ...rest
      .join("=")
      .split(" ")
      .filter((f) => f !== ""),
  );
}
const asPlayer = given("--as-player");
/** `--only <pattern>`: the views whose names match it, and no others. */
const onlyAt = args.indexOf("--only");
const only = onlyAt >= 0 ? new RegExp(args.splice(onlyAt, 2)[1] ?? "") : null;
const timing = given("--time");
const cat = given("--cat");
/** The tour's page, with its handles (`handles.ts`), for the views that act through them. */
const touring = offers || cat || typeGiven || plotShown !== null || hand || tunnel || machines;
const playPath = touring ? "/play/works-tour/tour.html" : `/play/works/${timing ? "?meter" : ""}`;
const thanks = given("--thanks");
const ordersGiven = given("--orders");
/** `--anyone` (with `--orders`): Saltby's order opened seven hours ago, so it is open to all. */
const anyoneGiven = given("--anyone");
const titles = given("--titles");
const swiftshader = given("--swiftshader");
/** `--borders`: plot borders turned on (B) as the page opens and each time it opens afresh, so every view shows them. */
const borders = given("--borders");
const homesAt = args.indexOf("--homes");
/** `--homes <n>`: n homes held in all, so n less Tester's and the 14 neighbours' of the crowd with a home each. */
const homesAll = homesAt < 0 ? 0 : Number(args.splice(homesAt, 2)[1]);
if (!(Number.isInteger(homesAll) && (homesAll === 0 || (homesAll >= 15 && homesAll <= 215))))
  throw new Error("--homes: the homes held in all, from 15 (Tester's and the neighbours') to 215");
const homes = Math.max(0, homesAll - 15);
const secondsAt = args.indexOf("--seconds");
/** `--seconds <n>`: how long each view is timed standing, and dragged. */
const seconds = secondsAt < 0 ? 20 : Number(args.splice(secondsAt, 2)[1]);
if (!(Number.isInteger(seconds) && seconds > 0)) throw new Error("--seconds: a whole number");
const profiling = given("--profile");
/** `--sign` (with `--as-player`): a plot for sale's sign pressed, by a mouse on the desktop and a finger on the phone. */
const sign = given("--sign");
const [leftRef = "", rightRef = "", outGiven] = args;
if (leftRef === "" || rightRef === "" || !(W > 0 && H > 0))
  throw new Error(
    "Usage: bun apps/works/review/pair.ts <left-ref> <right-ref> [out-dir] [--size WxH] [--serve <side>=<flags>]...",
  );

const repo = resolve(import.meta.dir, "..", "..", "..");
const git = (...a: string[]): string => {
  const done = Bun.spawnSync(["git", "-C", repo, ...a], { stderr: "pipe" });
  if (done.exitCode !== 0) throw new Error(`git ${a.join(" ")}: ${done.stderr.toString()}`);
  return done.stdout.toString().trim();
};
const sides = [
  { side: "left", ref: leftRef, sha: git("rev-parse", "--verify", `${leftRef}^{commit}`) },
  { side: "right", ref: rightRef, sha: git("rev-parse", "--verify", `${rightRef}^{commit}`) },
] as const;
const tmp = process.env["TMPDIR"] ?? join(homedir(), ".cache");
const out = resolve(outGiven ?? join(tmp, `works-pair-${sides[0].sha.slice(0, 8)}-${sides[1].sha.slice(0, 8)}`));
mkdirSync(out, { recursive: true });
const scratch = mkdtempSync(join(tmp, "works-pair-build-"));
const env = { ...process.env, TMPDIR: scratch, BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0" };

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
interface WorldData {
  readonly towns: readonly {
    readonly id: number;
    readonly kind: string;
    readonly name: string;
    readonly square: Box;
  }[];
  readonly sites: readonly (Box & {
    readonly id: number;
    readonly name: string;
    readonly kind: string;
    readonly town: number;
    readonly yard: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
    readonly gate: { readonly x: number; readonly y: number };
  })[];
  readonly features: readonly (Box & { readonly kind: string })[];
  readonly stands: readonly (Box & { readonly kind: string })[];
}
/**
 * A named view: the window, and the world point looked at at the step nearest `scale` (screen pixels a tile; 0
 * furthest out), or none: `open` is the page as it opens, a member with a home on their yard at the yard's step.
 */
interface View {
  readonly name: string;
  readonly what: string;
  readonly w: number;
  readonly h: number;
  readonly ratio: number;
  readonly look?: { readonly x: number; readonly y: number; readonly scale: number };
  /** As a player's page (`--as-player`): opened afresh at this size (nothing kept on the device), and the wheel turned out so many steps at the middle. */
  readonly fresh?: boolean;
  readonly out?: number;
  /** A neighbour's yard visited instead (`?of=`, the first other home Leaf's claims name), opened afresh. */
  readonly visit?: boolean;
  /** Timed standing by the page's meter, not pictured (`--time`). */
  readonly time?: boolean;
  /** Dragged by the mouse till the point this page expression gives is at the middle, at the zoom it opened at: the PR's side alone (its hooks `worksScreenAt`, `worksYardBox`). */
  readonly pan?: string;
  /** The PR's side alone, and what is done before the picture (drive steps): the Map button pressed, Yard to come back. */
  readonly mine?: true;
  readonly acts?: readonly unknown[];
}

/** A plot's card opened at its sign (`seePlot`), on the desktop and on a phone. */
function plotViews(id: string, check: boolean): View[] {
  if (id === "sale") return saleViews(check);
  const named = JSON.stringify(id);
  const acts = [
    ["eval", `(works.close(), JSON.stringify(works.seePlot(${named})))`],
    ["wait", 2500],
    ["eval", `JSON.stringify(works.seePlot(${named}, true))`],
    ["wait", 1200],
    ["eval", "document.fonts.ready.then(() => true)"],
  ];
  return [
    { name: "plot-desk", what: `The card of ${id}, at its sign`, w: W, h: H, ratio: 1, acts },
    { name: "plot-phone", what: `The card of ${id}, at its sign`, ...PHONE, acts },
  ];
}

const middle = (b: Box): { x: number; y: number } => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const PHONE = { w: 412, h: 915, ratio: 2.625 } as const;
const FOLD = { w: 904, h: 1000, ratio: 2 } as const;

/**
 * A loading dock's Send to on a desktop, a phone and a phone on its side, and the home offer's card on a short window;
 * on the PR's side alone, a town pointed at (its way and card), the keys' town (Tab, then an arrow), Escape (the yard
 * as before Send to), and a town tapped on the phone (its sheet). The towns' place on the map is this checkout's
 * world's. Then the dock on its route (the nearest town sent to), its card pinned by a mouse at 510x780 and at
 * `--size`, by a finger on a phone (390x844), and on the PR's side at 510x780 the cat's Show me for more carts, and a
 * wheel over the card's head to the end of its words: a card's buttons stay in the window, and a wheel on the card
 * moves nothing under it.
 */
function offerViews(): View[] {
  const narrow = { w: 510, h: 780, ratio: 1 };
  const desk = { w: W, h: H, ratio: 1 };
  const SIDE = { w: PHONE.h, h: PHONE.w, ratio: PHONE.ratio };
  // The fonts may first be needed on a card: wait for them. The map's picker eases out to the towns first.
  const fonts = ["eval", "document.fonts.ready.then(() => true)"];
  const send = [["eval", "works.sendTo()"], ["wait", 4000], fonts];
  // Back pressed on whichever is up, the picker's line or the list card (the map's line has Yard, which moves the
  // view): Escape with neither up opens the settings.
  const back = [
    [
      "eval",
      "(window.worksPicking?.().open ? document.querySelector('.c-status .k-btn.wood') : document.querySelector('.here-card .k-btn.wood'))?.click() ?? true",
    ],
    ["wait", 1500],
  ];
  const saltby = "worksScreenAt(2011, 3235)";
  const dock = "(() => { const d = works.where('loading')[0]; return works.page(d.x, d.y); })()";
  const troubled =
    "(() => { const d = works.trouble()[0] ?? works.where('gatherer')[0]; return works.page(d.x, d.y); })()";
  // A machine waiting on its output: the first gatherer, the tiles round it taken up, left to fill; then its card.
  const toTrouble = [
    [
      "eval",
      "(() => { works.close(); const g = works.where('gatherer')[0]; if (!g) return 'no gatherer'; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) works.remove(g.x + dx, g.y + dy); works.look(g.x, g.y); return 'cut off'; })()",
    ],
    ["wait", 20000],
    [
      "eval",
      "(() => { const g = works.trouble()[0] ?? works.where('gatherer')[0]; works.look(g.x, g.y); return works.trouble().length + ' in trouble'; })()",
    ],
    ["wait", 1500],
  ];
  // Each view puts away the last one's card first: a press on the dock while its card is pinned would put it away.
  // Sent once (the nearest town: the list's first "Send here", or the map's first town), Send to is refused after.
  const routed = [
    ...back,
    ["eval", "(works.close(), 'closed')"],
    ...send,
    [
      "eval",
      "(() => { document.querySelector('.send-card .send-here:not([disabled])')?.click(); document.querySelector('.send-card .choose-acts .k-btn')?.click(); document.querySelector('.c-town')?.click(); const d = works.where('loading')[0]; works.look(d.x, d.y); return document.querySelector('.send-card, .c-towns') ? 'still listing' : 'on its route'; })()",
    ],
    ["wait", 1500],
  ];
  const cardUp = [
    ["wait", 600],
    ["eval", "document.querySelector('body > .k-info.pinned').offsetHeight, document.fonts.ready.then(() => true)"],
  ];
  const byMouse = [...routed, ["downAt", dock], ["upAt", dock], ...cardUp];
  const byFinger = [...routed, ["finger", "down", dock], ["wait", 60], ["finger", "up", dock], ...cardUp];
  const catPress = (words: string): string =>
    `(() => { const b = [...document.querySelectorAll('#catsay button')].find((b) => b.textContent.trim() === ${JSON.stringify(words)}); b?.click(); return b ? 'pressed' : 'no such button'; })()`;
  const head =
    "(() => { const r = document.querySelector('body > .k-info.pinned .k-info-head').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()";
  return [
    { name: "desk-before", what: "The yard, before Send to", ...desk, acts: [fonts] },
    { name: "desk-send", what: "Send to a town", ...desk, acts: send },
    {
      name: "desk-town",
      what: "Saltby pointed at",
      ...desk,
      mine: true,
      acts: [
        ["moveAt", saltby],
        ["wait", 800],
      ],
    },
    {
      name: "desk-key",
      what: "Tab, then an arrow",
      ...desk,
      mine: true,
      acts: [
        ["key", "Tab"],
        ["key", "ArrowDown"],
        ["wait", 800],
      ],
    },
    {
      name: "desk-after",
      what: "Escape: the yard as before",
      ...desk,
      mine: true,
      acts: [
        ["key", "Escape"],
        ["wait", 1500],
      ],
    },
    { name: "phone-send", what: "Send to a town", ...PHONE, acts: [...back, ...send] },
    {
      name: "phone-town",
      what: "Saltby tapped",
      ...PHONE,
      mine: true,
      acts: [
        ["finger", "down", saltby],
        ["wait", 60],
        ["finger", "up", saltby],
        ["wait", 1500],
      ],
    },
    {
      name: "p360-town",
      what: "Saltby tapped, a small phone",
      w: 360,
      h: 800,
      ratio: 3,
      acts: [...back, ...send, ["finger", "down", saltby], ["wait", 60], ["finger", "up", saltby], ["wait", 1500]],
    },
    { name: "side-send", what: "Send to a town", ...SIDE, acts: [...back, ...send] },
    {
      name: "home",
      what: "Home site",
      ...narrow,
      acts: [
        ...back,
        ["eval", "works.homeOffer()"],
        ["eval", "document.querySelector('.here-card').offsetHeight"],
        fonts,
      ],
    },
    {
      name: "p412-trouble",
      what: "The first piece in trouble, by a finger",
      ...PHONE,
      acts: [...back, ...toTrouble, ["finger", "down", troubled], ["wait", 60], ["finger", "up", troubled], ...cardUp],
    },
    {
      name: "desk-trouble",
      what: "The first piece in trouble, by a mouse",
      ...desk,
      acts: [...back, ...toTrouble, ["downAt", troubled], ["upAt", troubled], ...cardUp],
    },
    { name: "dock", what: "A loading dock's card, by a mouse", ...narrow, acts: byMouse },
    { name: "phone-dock", what: "A loading dock's card, by a finger", w: 390, h: 844, ratio: 3, acts: byFinger },
    { name: "desk-dock", what: "A loading dock's card, by a mouse", w: W, h: H, ratio: 1, acts: byMouse },
    { name: "p360-dock", what: "A loading dock's card, a small phone", w: 360, h: 800, ratio: 3, acts: byFinger },
    { name: "p412-dock", what: "A loading dock's card, a phone", ...PHONE, acts: byFinger },
    {
      name: "dock-cat",
      what: 'The cat asked "get more carts?", and Show me pressed',
      ...narrow,
      mine: true,
      acts: [
        ...routed,
        ["click", "#cat"],
        ["wait", 400],
        ["eval", catPress("get more carts?")],
        ["wait", 400],
        ["eval", catPress("Show me")],
        ...cardUp,
        [
          "eval",
          "(() => { const b = document.querySelector('.k-info .cat-lit'); if (!b) return 'nothing lit'; const r = b.getBoundingClientRect(); return `lit ${b.textContent.trim()}: ${Math.round(r.top)} to ${Math.round(r.bottom)} of ${innerHeight}`; })()",
        ],
      ],
    },
    {
      name: "dock-end",
      what: "Its words scrolled to the end by a wheel over its head",
      ...narrow,
      mine: true,
      acts: [...byMouse, ["wheelAt", head, 5000], ["wait", 500]],
    },
  ];
}

/** The phone's yard opened afresh three times, the last timed standing: `--time`. */
const timedViews = (): View[] =>
  [0, 1, 2].map((n) => ({
    name: `phone-time-${n}`,
    what: "timed",
    w: PHONE.w,
    h: PHONE.h,
    ratio: PHONE.ratio,
    fresh: true,
    time: n === 2,
  }));

/** Each `--looks` look timed standing and dragged, on the desktop and on a phone: `--time --looks`. */
const timedLooks = (): View[] =>
  looks.flatMap(({ name, ...look }) => [
    { name: `time-${name}`, what: "timed", w: W, h: H, ratio: 1, look, time: true },
    { name: `time-phone-${name}`, what: "timed", ...PHONE, look, time: true },
  ]);

/** The middle of each side of a box (a page expression naming one, `b`), as page expressions of world points. */
const sideMiddles = (b: string): { dir: string; at: string }[] => [
  { dir: "w", at: `${b}.x, ${b}.y + ${b}.h / 2` },
  { dir: "n", at: `${b}.x + ${b}.w / 2, ${b}.y` },
  { dir: "e", at: `${b}.x + ${b}.w, ${b}.y + ${b}.h / 2` },
  { dir: "s", at: `${b}.x + ${b}.w / 2, ${b}.y + ${b}.h` },
];

/** The yard as a player opens it, and one and two steps out, at each screen: `--as-player`. */
function yardViews(world: WorldData, home: number): View[] {
  const site = world.sites.find((s) => s.id === home);
  const screens = [
    { name: "phone", ...PHONE },
    { name: "fold", ...FOLD },
    { name: "desk", w: W, h: H, ratio: 1 },
  ];
  const stepped = screens.flatMap((sc) =>
    // Each view a step or more further out than the one before; the last where the land's edges are in view.
    [0, 1, 2, 8].map((steps, i, all) => ({
      name: `${sc.name}-${steps}`,
      what: `your yard on ${site?.name ?? "its site"}, ${steps === 0 ? "as it opens" : `${steps} step${steps > 1 ? "s" : ""} out`}`,
      w: sc.w,
      h: sc.h,
      ratio: sc.ratio,
      fresh: steps === 0,
      out: steps - (all[i - 1] ?? 0),
    })),
  );
  if (site === undefined) return stepped;
  // Dragged from the yard to the middle of each side of the plots it bought (`worksYardBox`), where its cleared ground
  // meets the world, then of its land (the site's box), at the zoom it opens at.
  const land = `({ x: ${site.x}, y: ${site.y}, w: ${site.w}, h: ${site.h} })`;
  const edges = [
    ...sideMiddles("b").map((d) => ({
      name: `yard-${d.dir}`,
      at: `(() => { const b = worksYardBox(); return worksScreenAt(${d.at}); })()`,
    })),
    ...sideMiddles("b").map((d) => ({
      name: `land-${d.dir}`,
      at: `(() => { const b = ${land}; return worksScreenAt(${d.at}); })()`,
    })),
  ];
  const panned = [screens[0], screens[2]].flatMap((sc) =>
    sc === undefined
      ? []
      : edges.map((d, i) => ({
          name: `${sc.name}-pan-${d.name}`,
          what: `dragged to the ${d.name} edge, at the zoom it opens at`,
          w: sc.w,
          h: sc.h,
          ratio: sc.ratio,
          fresh: i === 0,
          pan: d.at,
        })),
  );
  // A plot for sale's sign pressed (`--sign`), as the yard opens: the PR's side alone (its hook `worksSaleSigns`).
  const SIGN_AT = "(() => { const s = worksSaleSigns()[0]; return s ? worksScreenAt(s.x, s.y) : null; })()";
  const signed = sign
    ? [
        {
          name: "desk-sign",
          what: "a plot for sale's sign clicked",
          w: W,
          h: H,
          ratio: 1,
          fresh: true,
          mine: true as const,
          acts: [
            ["panTo", SIGN_AT],
            ["wait", 2500],
            ["tapAt", SIGN_AT],
            ["wait", 1500],
          ],
        },
        {
          name: "phone-sign",
          what: "a plot for sale's sign tapped",
          ...PHONE,
          fresh: true,
          mine: true as const,
          acts: [
            ["panTo", SIGN_AT],
            ["wait", 2500],
            ["finger", "down", SIGN_AT],
            ["wait", 60],
            ["finger", "up", SIGN_AT],
            ["wait", 1500],
          ],
        },
      ]
    : [];
  // A neighbour's yard visited (`?of=`), as it opens, on the desktop.
  const visit = {
    name: "desk-visit",
    what: "a neighbour's yard visited, as it opens",
    w: W,
    h: H,
    ratio: 1,
    visit: true,
  };
  // Map, pressed by the mouse on the desktop, a finger on the phone and its key (N) on the Fold, each opened afresh;
  // then Yard on the map's line, which brings the view back.
  const MAP_AT =
    "(() => { const r = document.querySelector('#corner > .map-out')?.getBoundingClientRect(); return r && r.width > 0 ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()";
  const YARD_AT = `(() => { const b = ${button("Yard")}; const r = b?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`;
  const press = (how: "mouse" | "finger" | "key"): unknown[] =>
    how === "mouse"
      ? [["tapAt", MAP_AT]]
      : how === "finger"
        ? [
            ["finger", "down", MAP_AT],
            ["wait", 60],
            ["finger", "up", MAP_AT],
          ]
        : [["key", "n", "KeyN"]];
  const mapped = (
    [
      ["desk", "mouse"],
      ["phone", "finger"],
      ["fold", "key"],
    ] as const
  ).flatMap(([name, how]) => {
    const sc = screens.find((x) => x.name === name);
    if (sc === undefined) return [];
    const at = { w: sc.w, h: sc.h, ratio: sc.ratio, mine: true as const };
    return [
      { name: `${name}-map`, what: `Map pressed (${how})`, ...at, fresh: true, acts: [...press(how), ["wait", 4000]] },
      {
        name: `${name}-map-yard`,
        what: "then Yard on the map's line",
        ...at,
        acts: [
          ["tapAt", YARD_AT],
          ["wait", 4000],
        ],
      },
    ];
  });
  // On the phone, at the zoom the yard opens at: the capital's card, then a neighbour's site's (the held site nearest
  // yours), each opened by a tap where it is, then its first button pressed ("Go to the square", "Go").
  const capital = world.towns.find((t) => t.kind === "capital") ?? world.towns[0];
  const yards = Object.fromEntries(
    world.sites.map((x) => [x.id, [x.yard.x + x.yard.w / 2, x.yard.y + x.yard.h / 2]] as const),
  );
  const firstButton = `(() => { const r = document.querySelector('.c-dock .c-buttons > button')?.getBoundingClientRect(); return r && r.width > 0 ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`;
  const sq = capital === undefined ? middle(site) : middle(capital.square);
  const neighbour = `(async () => { const at = ${JSON.stringify(yards)}; const b = await (await fetch('/v1/game/world')).json(); const mine = at[b.mine]; const d = (s) => Math.hypot(at[s][0] - mine[0], at[s][1] - mine[1]); const c = b.claims.filter((x) => x.site !== b.mine && at[x.site]).sort((p, q) => d(p.site) - d(q.site))[0]; window.__at = at[c.site]; worksCountryAt(window.__at[0], window.__at[1]); return { neighbour: c.site }; })()`;
  const ph = { w: PHONE.w, h: PHONE.h, ratio: PHONE.ratio };
  const carded = [
    {
      name: "phone-town-card",
      what: `${capital?.name ?? "the capital"}'s card, tapped at yard zoom`,
      ...ph,
      fresh: true,
      acts: [
        ["eval", `(worksCountryAt(${sq.x}, ${sq.y}), 'looked')`],
        ["wait", 2500],
        ["tapAt", `worksScreenAt(${sq.x}, ${sq.y})`],
        ["wait", 1500],
      ],
    },
    {
      name: "phone-town-go",
      what: "Go to the square pressed",
      ...ph,
      acts: [
        ["tapAt", firstButton],
        ["wait", 2000],
      ],
    },
    {
      name: "phone-site-card",
      what: "the nearest neighbour's site card, tapped at yard zoom",
      ...ph,
      fresh: true,
      acts: [
        ["eval", neighbour],
        ["wait", 2500],
        ["tapAt", "worksScreenAt(window.__at[0], window.__at[1])"],
        ["wait", 1500],
      ],
    },
    {
      name: "phone-site-go",
      what: "Go pressed",
      ...ph,
      acts: [
        ["tapAt", firstButton],
        ["wait", 2000],
      ],
    },
  ];
  return [...stepped, ...panned, visit, ...mapped, ...carded, ...signed];
}

/** The visible button whose first line is `text`, as a point to press; null while there is none. */
const buttonAt = (text: string): string =>
  `(() => { const r = (${button(text)})?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`;

/** Whether the board in the hall is up after a step, as it should be: a drive step that fails the run where it is not. */
const up = (open: boolean, after: string) => [
  "eval",
  `(() => { if ((document.querySelector('.t-scrim') !== null) !== ${open}) throw new Error('the board is ${open ? "down" : "up"} after ${after}'); return '${open ? "up" : "down"} after ${after}'; })()`,
];

/** The page opens on Tester's gift. Two neighbours hold homes, only Birchwood a founder. */
function titleViews(world: WorldData, founder: number, plain: number, after: boolean): View[] {
  const desk = { w: W, h: H, ratio: 1 };
  const phone = { w: 390, h: 844, ratio: 1 };
  const close = [
    "eval",
    "(document.querySelector('.k-info-x')?.click(), document.querySelector('.c-head button')?.click(), true)",
  ];
  const settings = [
    ["tapAt", buttonAt("Thanks")],
    ["wait", 800],
    ["click", "button[aria-label=Settings]"],
    ["wait", 600],
    ["tapAt", buttonAt("Account")],
    ["wait", 800],
  ];
  const shots: View[] = [
    { name: "gift", what: "A founder's gift", ...desk },
    { name: "phone-gift", what: "A founder's gift", ...phone },
    { name: "phone-settings", what: "Account settings", ...phone, acts: settings },
    { name: "settings", what: "Account settings", ...desk },
  ];
  const leave = [
    ...(after
      ? [
          ["tapAt", buttonAt("None")],
          ["wait", 500],
          [
            "eval",
            "fetch('/v1/game/me/titles').then(r=>r.json()).then(b=>{if(b.worn!==null) throw Error('still worn');return b})",
          ],
          ["tapAt", buttonAt("Founder")],
          ["wait", 500],
          [
            "eval",
            "fetch('/v1/game/me/titles').then(r=>r.json()).then(b=>{if(b.worn!=='founder') throw Error('not worn');return b})",
          ],
        ]
      : []),
    ["click", ".k-settings button[aria-label=Close]"],
    ["wait", 700],
  ];
  const site = (id: number) => {
    const s = world.sites.find((v) => v.id === id);
    if (!s) throw new Error(`no site ${id}`);
    const { x, y } = middle(s.yard);
    return [
      close,
      ["wait", 500],
      ["look", `worksCountryAt(${x},${y})`, 4],
      ["wait", 1800],
      ["tapAt", `worksScreenAt(${x},${y})`],
      ["wait", 800],
      ["move", 2, 200],
      ["eval", "document.querySelector('.c-dock').innerText"],
    ];
  };
  for (const [prefix, size] of [
    ["", desk],
    ["phone-", phone],
  ] as const) {
    const press =
      "(() => {const r=document.querySelector('.c-dock .k-worn').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()";
    const open = prefix
      ? [
          ["finger", "down", press],
          ["wait", 60],
          ["finger", "up", press],
        ]
      : [["tapAt", press]];
    shots.push(
      { name: prefix + "home", what: "A founder's home", ...size, acts: [...(prefix ? [] : leave), ...site(founder)] },
      {
        name: prefix + "accolade",
        what: "Title pressed where present",
        ...size,
        acts: after ? [...open, ["wait", 700], ["eval", "document.querySelector('.k-info.pinned').innerText"]] : [],
      },
      { name: prefix + "plain", what: "A home without a title", ...size, acts: site(plain) },
    );
  }
  return shots;
}

/** The board's wall scrolled to its end: the last plaque and the room under it. */
const WALL_END =
  "(() => { const w = document.querySelector('.t-wall'); w.scrollTop = w.scrollHeight; return 'scrolled to ' + w.scrollTop; })()";

/** `--thanks`: the capital's hall close in, both sides; the board in it, on the PR's side alone. */
function thanksViews(world: WorldData, desk: { w: number; h: number; ratio: number }): View[] {
  const capital = world.towns.find((t) => t.kind === "capital");
  const hall = world.stands.find((s) => s.kind === "hall");
  if (capital === undefined || hall === undefined) throw new Error("no capital, or no hall");
  const door = { x: hall.x + hall.w / 2, y: hall.y + hall.h - 0.5 };
  const above = { x: door.x, y: hall.y };
  // On a phone the yard's lesson tip stands over the middle of the screen: the hall is looked at from north of it, so it
  // stands below the tip.
  const low = { x: door.x, y: hall.y - 8 };
  const pressHall = [
    ["tapAt", `worksScreenAt(${door.x}, ${door.y})`],
    ["wait", 1500],
  ];
  const sq = middle(capital.square);
  // Each view takes the board and the card down first, as a player would, so none rests on what the last left up.
  const shut = [
    [
      "eval",
      "(document.querySelector('.t-board .k-btn.coral')?.click(), document.querySelector('.c-dock .c-head button')?.click(), 'shut')",
    ],
    ["wait", 500],
  ];
  return [
    { name: "hall", what: `${capital.name}'s hall close in`, ...desk, look: { ...above, scale: 16 } },
    {
      name: "phone-hall",
      what: `${capital.name}'s hall close in`,
      ...PHONE,
      look: { ...low, scale: 16 * PHONE.ratio },
    },
    {
      name: "desk-board",
      what: "the hall pressed: its board",
      ...desk,
      mine: true,
      look: { ...above, scale: 16 },
      acts: [...pressHall, up(true, "a press on the hall")],
    },
    {
      name: "desk-board-last",
      what: "the board scrolled to its end",
      ...desk,
      mine: true,
      acts: [
        ["eval", WALL_END],
        ["wait", 800],
      ],
    },
    {
      name: "desk-hall-card",
      what: `Escape, then ${capital.name}'s card: its Town hall button`,
      ...desk,
      mine: true,
      acts: [
        ["key", "Escape", "Escape"],
        ["wait", 500],
        up(false, "Escape"),
        ["look", `worksCountryAt(${sq.x}, ${sq.y})`, 4],
        ["wait", 2500],
        ["tapAt", `worksScreenAt(${sq.x}, ${sq.y})`],
        ["wait", 1500],
      ],
    },
    {
      name: "desk-town-hall",
      what: "Town hall pressed, a press outside the board, Town hall again",
      ...desk,
      mine: true,
      acts: [
        ["tapAt", buttonAt("Town hall")],
        ["wait", 1000],
        up(true, "Town hall"),
        ["tap", 40, desk.h / 2],
        ["wait", 500],
        up(false, "a press outside it"),
        ["tapAt", buttonAt("Town hall")],
        ["wait", 1500],
      ],
    },
    {
      name: "desk-see-yard",
      what: "a plaque's See their yard pressed",
      ...desk,
      mine: true,
      acts: [
        ["tapAt", buttonAt("See their yard")],
        ["wait", 6000],
      ],
    },
    {
      name: "phone-board",
      what: "the hall pressed: its board",
      ...PHONE,
      mine: true,
      acts: [
        ...shut,
        ["eval", `(worksCountryAt(${low.x}, ${low.y}), 'looked')`],
        ["look", `worksCountryAt(${low.x}, ${low.y})`, 16 * PHONE.ratio],
        ["wait", 2500],
        ["finger", "down", `worksScreenAt(${door.x}, ${door.y})`],
        ["wait", 60],
        ["finger", "up", `worksScreenAt(${door.x}, ${door.y})`],
        ["wait", 1500],
        up(true, "a finger on the hall"),
      ],
    },
    {
      name: "phone-board-last",
      what: "the board scrolled to its end",
      ...PHONE,
      mine: true,
      acts: [
        ["eval", WALL_END],
        ["wait", 800],
      ],
    },
  ];
}

/** Eleven invented people and their invented messages, of 40 to 70 words. */
const PLAQUES = [
  [
    "Tester One",
    "You found the belt that ran backwards on the very first night and drew me a picture of it at two in the morning. That drawing is still pinned above my desk. Thank you for every bug you chased down, for every careful report, and for staying cheerful while the yard kept eating your planks for a whole week.",
  ],
  [
    "Tester Two",
    "Every time I broke the saving, you were the one who noticed first and told me exactly what you had done before it went wrong. Your reports were clearer than my own notes. The yard you built by the river is still the one I show people when they ask me what this game is about.",
  ],
  [
    "Tester Three",
    "You played on a phone the whole time, on a train, with one thumb, and never once complained about it. Half of the buttons are the size they are today because of you. Thank you for your patience while the map went black every single time your train went through a tunnel.",
  ],
  [
    "Tester Four",
    "You asked why the furnace could not take two kinds of ore at once, and I had no good answer, so now it can. Thank you for the questions that started long arguments, for the evenings spent testing the smelter until it finally behaved, and for laughing when it melted your best crates.",
  ],
  [
    "Tester Five",
    "You were here before there was a country to walk in, back when the yard was a grey box with one belt and a sad little depot. You kept coming back every week anyway. This board, this hall and the whole town around it exist because players like you did not give up on it.",
  ],
  [
    "Tester Six",
    "Your yard was the biggest anyone ever made, and it broke every single limit I had set. Thank you for finding them all, politely, one after another, with a screenshot each time. The page is faster today for everyone because you built something it simply could not draw, and then told me so kindly.",
  ],
  [
    "Tester Seven",
    "You wrote the guide that new players still read, with pictures and arrows and a joke on every page. You never asked for anything in return. Thank you for teaching the town how to play while I was still working it out myself, and for keeping the guide up to date after every change I made.",
  ],
  [
    "Tester Eight",
    "You tested every update within an hour of it going out, even the ones I shipped late at night by mistake. Thank you for the screenshots, the short videos, the long lists of what changed, and the kind words when something finally worked the way it should have worked from the start.",
  ],
  [
    "Tester Nine",
    "You noticed the lamps flickered at dusk when nobody else did, and you were right. Thank you for the sharp eyes, for the careful notes with times and places, and for checking the fix three times on three different screens before you said it was fine. The town is a little brighter because of you.",
  ],
  [
    "Tester Ten",
    "You kept the chat friendly when things went wrong, which was often, and late. People stayed because you made them feel welcome on their first day. Thank you for answering questions at every hour, for pointing everyone to the right place, and for never once making anyone feel silly for asking.",
  ],
  [
    "Tester Eleven",
    "You built a yard shaped like the guild's great tree and then asked whether the trees could grow back after felling. They can now. Thank you for the ideas, the sketches in the margins, and the many small suggestions that together made this place feel less like a game and more like a home.",
  ],
] as const;

/** The board in the hall staged as staff (`--admin`): two plaques name neighbours with homes, one a member with none. */
async function stageThanks(base: string): Promise<void> {
  const seen: unknown = await (
    await fetch(`${base}/v1/game/world`, { headers: { cookie: "seq_session=tester" } })
  ).json();
  const claims =
    typeof seen === "object" && seen !== null && "claims" in seen && Array.isArray(seen.claims) ? seen.claims : [];
  const mine = typeof seen === "object" && seen !== null && "mine" in seen ? seen.mine : null;
  const others: string[] = claims.flatMap((c: unknown) =>
    typeof c === "object" && c !== null && "player" in c && "site" in c && c.site !== mine ? [String(c.player)] : [],
  );
  const players: Record<number, string | undefined> = {
    1: others[0],
    4: "a0000000-0000-4000-8000-000000000011",
    6: others[1],
  };
  const plaques = PLAQUES.map(([name, text], i) => {
    const player = players[i];
    return player === undefined ? { name, text } : { name, text, player };
  });
  const res = await fetch(`${base}/v1/game/admin/tuning/thanks`, {
    method: "PUT",
    headers: { authorization: "Bearer staff", "content-type": "application/json", origin: base },
    body: JSON.stringify({
      title: "Thank you, testers",
      from: "A word from the builder to everyone who played the beta",
      plaques,
    }),
  });
  console.log(`thanks staged: ${res.status}`);
}

/** `--orders`: Saltby's card, its order staged, on the desktop and on a phone. */
function orderViews(world: WorldData, desk: { w: number; h: number; ratio: number }): View[] {
  const saltby = world.towns.find((t) => t.name === "Saltby");
  if (saltby === undefined) throw new Error("no Saltby");
  const sq = middle(saltby.square);
  const card = [
    // Tester's carts nearest Saltby reach it and give, and the yard's postcard says so.
    ["wait", 20_000],
    ["eval", `(worksCountryAt(${sq.x}, ${sq.y}), 'looked')`],
    ["wait", 2500],
    ["tapAt", `worksScreenAt(${sq.x}, ${sq.y})`],
    ["wait", 1500],
    ["eval", "document.fonts.ready.then(() => true)"],
  ];
  return [
    { name: "desk-order", what: `${saltby.name}'s card: its order`, ...desk, acts: card },
    { name: "phone-order", what: `${saltby.name}'s card: its order`, ...PHONE, acts: card },
  ];
}

const act = (code: string) => ["eval", code];

/** Outline the actual inset of each frame and its sections, clipped to their scroll windows.
 * A fixed overlay on the document keeps the outlines out of the measured layout. */
const gutters = act(`(() => {
  const box = document.createElement('div');
  box.id = 'gutter';
  box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:hidden';
  const selector = '.k-panel:not(:has(> .k-head)),.k-panel > .k-head,.k-body,.k-settings > :not(.k-head),.k-card,.k-info,.k-tip,.k-shelf,.k-plaque,.k-say,#chat .chat-line,.cr-dock,.co-say,.cr-tray,.cr-sortbar,.k-paper,#tray,#tray .grid';
  for (const e of document.querySelectorAll(selector)) {
    if (!e.clientWidth || !e.checkVisibility({visibilityProperty:true,opacityProperty:true})) continue;
    const rect = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    let x = rect.left + e.clientLeft + parseFloat(s.paddingLeft);
    let y = rect.top + e.clientTop + parseFloat(s.paddingTop);
    let end = rect.left + e.clientLeft + e.clientWidth - parseFloat(s.paddingRight);
    let foot = rect.top + e.clientTop + e.clientHeight - parseFloat(s.paddingBottom);
    for (let p = e.parentElement; p; p = p.parentElement) {
      if (getComputedStyle(p).overflow === 'visible') continue;
      const r = p.getBoundingClientRect();
      x = Math.max(x, r.left); y = Math.max(y, r.top);
      end = Math.min(end, r.right); foot = Math.min(foot, r.bottom);
    }
    if (foot <= y || end <= x) continue;
    const line = document.createElement('div');
    line.style.cssText = 'position:absolute;outline:1px solid #53edff';
    Object.assign(line.style, {left:x+'px', top:y+'px', width:(end-x)+'px', height:(foot-y)+'px'});
    box.append(line);
  }
  // Flag close controls for inspection. Measure the button faces, excluding their extended touch areas.
  const close = new Set();
  const minimum = 2 * parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u'));
  const controls = 'button,input,textarea,select,summary,[role=button]';
  for (const a of document.querySelectorAll(controls)) {
    if (!a.clientWidth || !a.checkVisibility({visibilityProperty:true,opacityProperty:true})) continue;
    const r = a.getBoundingClientRect();
    for (const b of a.parentElement.children) {
      if (b === a || !b.matches(controls) || !b.clientWidth || !b.checkVisibility({visibilityProperty:true,opacityProperty:true})) continue;
      const s = b.getBoundingClientRect();
      if (s.left < r.left || (s.left === r.left && s.top <= r.top)) continue;
      const distance = Math.max(s.left-r.right, r.top-s.bottom, s.top-r.bottom);
      if (distance + 0.1 < minimum) close.add([a.parentElement.id || a.parentElement.className, a.className, b.className, distance].join(' '));
    }
  }
  // Count whole tools, including both rows on wide screens. A partially exposed slot is a
  // scroll cue, not another tool. The tools use display:contents when the dock itself wraps.
  const strips = [];
  const visible = e => e.getClientRects().length && e.checkVisibility({visibilityProperty:true,opacityProperty:true});
  // Check text itself. A badge, a frame or an extended tap target can project past the
  // content box without cutting a word. Include names on cards outside the strips too.
  const cuts = [];
  const range = document.createRange();
  for (const e of document.body.querySelectorAll('*')) {
    if (!e.clientWidth || !visible(e)) continue;
    const style = getComputedStyle(e);
    const ellipsis = style.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth;
    if (ellipsis) cuts.push([e, e.textContent.trim(), true]);
    else if (['hidden', 'clip'].includes(style.overflowX) && e.scrollWidth > e.clientWidth) {
      const r = e.getBoundingClientRect();
      for (const node of e.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
        range.selectNodeContents(node);
        const t = range.getBoundingClientRect();
        if (t.left < r.left - .5 || t.right > r.right + .5) cuts.push([e,node.textContent.trim(),false]);
      }
    }
  }
  const pictures = [...document.querySelectorAll('canvas.k-px, img, svg, .k-i, .offer canvas, button canvas')].filter(visible);
  // The outer strip alone misses wrapping inside a tool or card. Keep repeated strips separate,
  // then pick up other grids, wrapped rows and horizontal scrollers in every scene.
  const groups = new Map();
  for (const selector of ['body', '#tools', '#books', '#corner', '#bar', '#stall', '#plan', '#dock:not(:has(#tools))',
    '.cr-dock', '.cr-tray', '.cr-party', '.cr-sortbar', '.cr-sortbar .k-tabs', '.k-settings > .k-tabs', '#panel .k-tabs', '.menu .k-tabs',
    '#hand .grades', '#hand .tints', '#hand .places', '.cr-grid', '.k-info-acts', '#stall .offer .traits', '#tray .list', '#tray .grid']) {
    for (const row of document.querySelectorAll(selector)) groups.set(row, selector);
  }
  for (const e of document.body.querySelectorAll('*')) {
    if (groups.has(e) || e.childElementCount < 2 || !e.clientWidth || !visible(e)) continue;
    const s = getComputedStyle(e);
    if (s.display.endsWith('grid') || (s.display.endsWith('flex') && s.flexWrap !== 'nowrap') ||
        (['auto','scroll'].includes(s.overflowX) && e.scrollWidth > e.clientWidth)) {
      groups.set(e, e.id ? '#' + e.id : e.classList.length ? '.' + e.classList[0] : e.localName);
    }
  }
  const occurrences = new Map();
  for (const [row, name] of groups) {
    const area = getComputedStyle(row).display === 'contents' ? row.parentElement : row;
    if (!area.clientWidth || !visible(area)) continue;
    const frame = area.getBoundingClientRect();
    const children = [...row.children].filter(e => e.clientWidth && visible(e));
    if (!children.length) continue;
    const items = children.map(e => e.getBoundingClientRect());
    const whole = items.filter(r => r.left >= Math.max(0, frame.left) - .1 && r.right <= Math.min(innerWidth, frame.right) + .1);
    // Layout offsets ignore the hover, drag and idle transforms on individual pictures.
    const lines = new Map();
    for (const child of children) {
      if (row === document.body || ['absolute','fixed'].includes(getComputedStyle(child).position)) continue;
      lines.set(child.offsetTop, (lines.get(child.offsetTop) || 0) + 1);
    }
    const rows = [...lines.keys()].sort((a,b) => a-b).map(top => lines.get(top));
    const labels = cuts.filter(([e]) => row.contains(e));
    const art = pictures.filter(e => row.contains(e)).map(e => {
      const r = e.getBoundingClientRect();
      const intrinsic = e instanceof HTMLCanvasElement ? [e.width,e.height] : e instanceof HTMLImageElement ? [e.naturalWidth,e.naturalHeight] : [];
      return [r.width, r.height, ...intrinsic].join('x');
    });
    const index = (occurrences.get(name) || 0) + 1;
    occurrences.set(name, index);
    const selector = index === 1 ? name : name + ' [' + index + ']';
    strips.push({selector, rows, whole:whole.length, total:items.length, width:items[0].width, height:items[0].height,
      ellipses:labels.filter(c => c[2]).length, cut:labels.map(c => c[1]), art});
  }
  document.documentElement.append(box);
  return {outlines:box.childElementCount, close:[...close], strips};
})()`);

const openTile = (tile: string) => (phone: boolean) => {
  const point = `(() => { const {x,y} = ${tile}; return works.page(x,y) })()`;
  return [
    act(`(works.close(), (({x,y}) => works.look(x,y))(${tile}), true)`),
    ["wait", 500],
    ...(phone
      ? [
          ["finger", "down", point],
          ["wait", 60],
          ["finger", "up", point],
        ]
      : [["tapAt", point]]),
  ];
};

/** Aim so the other end falls under the old card, above the entrance or below the exit. */
function tunnelViews(check: boolean): View[] {
  const shots: View[] = [];
  for (const { w, h } of [{ w: W, h: H }, PHONE]) {
    const phone = w === PHONE.w;
    for (const [end, index, aim] of [
      ["entrance", 1, 650],
      ["exit", 0, phone ? 285 : 235],
      ["mill", 0, 235],
    ] as const) {
      const mill = end === "mill";
      if (mill && phone) continue;
      const tile = `works.where("${mill ? "mill" : "tunnel"}")[${index}]`;
      const point = `(({x,y}) => works.page(x,y))(${tile})`;
      const aimAt = act(`(() => {
        works.close();
        works.pick(null);
        const {x,y} = ${tile};
        works.look(x,y);
        const p = works.page(x,y);
        const scale = works.page(x,y+1).y - p.y;
        works.look(x + (${mill} ? (p.x - 210) / scale : 0), y + (p.y - ${aim}) / scale);
        return true;
      })()`);
      for (const how of mill ? ["open"] : ["hover", "open"]) {
        const name = `${w}-${end}-${how}`;
        const press = phone
          ? [
              ["finger", "down", point],
              ["wait", 60],
              ["finger", "up", point],
            ]
          : [
              ["tapAt", point],
              ["move", 1, 1],
            ];
        const acts = [
          ["move", 1, 1],
          aimAt,
          ["wait", 350],
          ...(how === "hover" ? [["moveAt", point]] : press),
          ["wait", 650],
          act(`(() => {
            const card = document.querySelector(".k-info");
            const r = card.getBoundingClientRect();
            const style = getComputedStyle(document.body);
            const top = parseFloat(style.getPropertyValue("--sheet-top")) || 0;
            const bottom = innerHeight - (parseFloat(style.getPropertyValue("--sheet-floor")) || 0);
            const pieces = ${mill ? `[${tile}]` : 'works.where("tunnel")'};
            const tiles = pieces.map(({x,y}) => {
              const p = works.page(x,y);
              const d = (works.page(x+1,y).x - p.x) / 2;
              const hit = r.left < p.x+d && r.right > p.x-d && r.top < p.y+d && r.bottom > p.y-d;
              return { x:p.x, y:p.y, hit, hidden:p.y-d < top || p.y+d > bottom };
            });
            const hud = [...document.querySelectorAll("#purse,#power,#track,#study,#side button,#dock,#hand")]
              .filter(e => {
                const b = e.getBoundingClientRect();
                return b.width && b.height && getComputedStyle(e).visibility !== "hidden" &&
                  b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top;
              }).map(e => e.id || e.parentElement.id);
            if (!card.innerText.includes("${mill ? "Mill" : "Tunnel"}") || card.classList.contains("sheet") !== ${phone && how === "open"}
                || (${check} && (tiles.some(t => t.hit || t.hidden) || (${!phone} && hud.length))))
              throw new Error('Check ${name}: ' + JSON.stringify({r,tiles,hud}));
            return {name:'${name}', tiles, hud, card:[r.left,r.top,r.width,r.height]};
          })()`),
        ];
        shots.push({ name, what: `${end}, ${how}`, w, h, ratio: 1, acts });
      }
    }
  }
  return shots;
}

function saleViews(check: boolean): View[] {
  const shots: View[] = [];
  for (const short of [false, true]) {
    const spend = short ? [act("(works.close(), works.plot('n-quarry'))")] : [];
    for (const w of [320, 360, 412]) {
      const name = `plot-${w}-${short ? "short" : "buy"}`;
      if (only && !only.test(name)) continue;
      const acts = [
        ...spend.splice(0),
        ...openTile("works.forSale()")(true),
        ["wait", 450],
        act(`(async () => {
          await document.fonts.ready;
          const card = document.querySelector('.k-info.sheet');
          const middle = card.querySelector('.k-info-mid');
          const buy = card.querySelector('.k-info-acts button');
          const ground = card.querySelector('.k-info-row');
          const scroll = Math.max(...[card, middle].map(e => e.scrollHeight - e.clientHeight));
          if (!card.querySelector('.k-info-tag') || !ground || buy.classList.contains('off') !== ${short}
              || !!card.querySelector('.k-info-block') !== ${short})
            throw new Error('Wrong plot or purse at ${name}: ' + card.innerText);
          if (${check} && (scroll > 1 || ground.getBoundingClientRect().bottom > buy.getBoundingClientRect().top))
            throw new Error('Plot cut at ${name}: ' + scroll);
          return {plot: '${name}', scroll, height: card.offsetHeight};
        })()`),
      ];
      shots.push({ name, what: short ? "Short of Coins" : "Can buy", w, h: w === 412 ? 915 : 800, ratio: 1, acts });
    }
  }
  return shots;
}

/** The same live cards across sizes, including actions in reach and words in narrow columns. */
function typeViews(world: WorldData, home: number, after: boolean): View[] {
  const shots: View[] = [];
  const screens = [
    { name: "desk", w: W, h: H },
    { name: "phone", w: PHONE.w, h: PHONE.h },
    { name: "narrow", w: 360, h: 800 },
  ];
  const click = (selector: string) => act(`(document.querySelector('${selector}').click(), true)`);
  const scene = (name: string, start: unknown[] = [], each: (phone: boolean) => unknown[] = () => []) => {
    for (const [i, s] of screens.entries()) {
      const acts = [
        act("document.getElementById('gutter')?.remove()"),
        ...(i === 0 ? start : []),
        ...each(i > 0),
        ["wait", 450],
        act("document.fonts.ready.then(() => true)"),
        act(`({ scene: '${name}', width: innerWidth, text: document.body.innerText.slice(-650),
          cards: [...document.querySelectorAll('.c-dock,.c-body,.k-info,.k-info-mid,.k-info-acts,.c-buttons,.k-body,.k-scroll,.k-panel,#shop,#tray,#tray .list,.k-head,#catsay,.cat-body,.cr-shelf,.co,.k-tabs,#dock,#chat,.k-settings-page')]
            .filter(e => e.clientHeight).map(e => [e.className,e.offsetHeight,e.scrollHeight-e.clientHeight,Math.round(e.getBoundingClientRect().bottom)]),
          fields: [...document.querySelectorAll('.k-field')].filter(e => e.clientWidth).map(e => [
            e.getAttribute('aria-label'),e.value.length,getComputedStyle(e).font,getComputedStyle(e,'::placeholder').fontFamily,
            e.clientWidth,e.scrollWidth-e.clientWidth,Math.round(e.getBoundingClientRect().right)]),
          overflow: [...document.querySelectorAll('.k-read,.k-d,.k-info,.c-body,.c-goods,.k-figures,.k-body,.k-tip,#chat .line,.chat-line,.cr-manage,.cr-trayhead,.k-head,.k-card,.k-btn,.k-tabs,.k-field,.cr-sortbar,.cr-grid')]
            .filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map(e => [e.className,e.scrollWidth-e.clientWidth]) })`),
      ];
      const view = { ...s, name: `${s.name}-${name}`, what: name, ratio: 1, acts };
      shots.push(view);
      if (spacing) shots.push({ ...view, name: view.name + "-gutter", acts: [gutters] });
    }
  };
  // An extra copy shows the panel's actual content box, inside both the timber and the padding.
  const panel = (name: string, start: unknown[] = []) => {
    scene(name, start);
    if (spacing) return;
    scene(name + "-gutter", [], () => [
      act(`(() => {
        const card = document.querySelector('.c-dock');
        const line = document.createElement('div');
        line.id = 'gutter';
        const gap = getComputedStyle(card).paddingTop;
        line.style.cssText = 'position:absolute;pointer-events:none;z-index:2;outline:1px solid #53edff;inset:' + gap;
        card.append(line);
        return gap;
      })()`),
    ]);
  };
  panel("gift");
  // Let the belt hover finish opening before dismissing it. Otherwise one side can
  // measure its brief preview and the other the expanded card with two extra stats.
  scene("hud", [click(".c-dock .c-buttons button"), ["move", 1, 1], ["wait", 900], act("(works.close(), true)")]);
  scene("tip", [], () => [
    ["move", 1, 1],
    [
      "moveAt",
      "(() => {const r = document.querySelector('#power').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()",
    ],
  ]);
  scene("cat", [["move", 1, 1], click("#cat")]);
  scene("piece", [["key", "Escape"]], openTile("works.where('mill')[0]"));
  scene("plot", [], openTile("works.forSale()"));
  const saltby = world.towns.find((t) => t.name === "Saltby");
  if (!saltby) throw new Error("no Saltby");
  const { x, y } = middle(saltby.square);
  panel("order", [
    act(`(works.close(), worksCountryAt(${x},${y}), true)`),
    ["wait", 2500],
    ["tapAt", `worksScreenAt(${x},${y})`],
  ]);
  const site = world.sites.find((s) => s.id === home);
  if (!site) throw new Error("no home");
  const yard = middle(site.yard);
  panel("home", [
    click(".c-dock .c-head button"),
    act(MAP),
    ["wait", 2500],
    ["look", `worksCountryAt(${yard.x}, ${yard.y})`, 4],
    ["wait", 1500],
    ["tapAt", `worksScreenAt(${yard.x}, ${yard.y})`],
  ]);
  // The next order's second good, on the full map where the yard's controls are put away.
  scene("next", [act(`worksTownCard(${world.towns.indexOf(saltby)})`)], (phone) => {
    if (!after && !spacing) return [];
    const point = `(() => { const r = document.querySelectorAll('.c-next .k-link')[1].getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`;
    return [
      act("(document.querySelector('.k-info.pinned .k-info-x')?.click(), true)"),
      ...(phone
        ? [
            ["finger", "down", point],
            ["wait", 60],
            ["finger", "up", point],
          ]
        : [["moveAt", point]]),
    ];
  });
  // Use the town tour's real opponents and parties, up to its first reload.
  const battles: unknown[][] = JSON.parse(readFileSync(join(repo, "apps/town/review/critters-battles.json"), "utf8"));
  const reload = battles.findIndex(([op, code]) => op === "eval" && String(code).includes("location.reload"));
  scene("dock", [
    ...battles.slice(2, reload),
    act("(setTimeout(() => location.href = '/play/town/', 30), true)"),
    ["wait", 5000],
    act("(document.querySelector('#arrival .k-btn')?.click(), town.skip(5), true)"),
    ["wait", 1200],
  ]);
  scene("market", [act("(town.visit('market'), town.skip(6), true)")]);
  scene("news", [act(`(town.close(), town.open('quests'), ${button("News")}.click(), true)`)]);
  if (!spacing)
    scene("news-choice", [act("document.querySelectorAll('.note-body').forEach(e => e.className = 'k-read')")]);
  scene("settings", [act("(town.close(), true)"), ["key", "Escape"]]);
  const draft = (words: string) =>
    act(`(() => {
    const field = document.querySelector('#chat .k-field');
    field.value = '${words}';
    return field.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  scene("chat", [
    ["key", "Escape"],
    ["wait", 350],
    ["key", "t"],
    ["wait", 350],
    draft(
      "Who wants to walk to the Market? I have 3,000 Coins and a spare jar. Meet me by the fire when you get back from Saltby. We can take the path through Birch Meadow and stop at the dock on our way home.",
    ),
    ["key", "Enter"],
    ["wait", 2000],
    draft("I can bring the extra jars if you need them."),
  ]);
  scene("party", [
    ["key", "Escape"],
    act("(town.critters(), true)"),
    ["wait", 2500],
    click("[data-tab=hollow]"),
    ["wait", 350],
    click("[data-keep=edit-party]"),
  ]);
  scene(
    "field",
    [click("[data-keep=edit-party]"), click("[data-keep=seat-0]"), ["wait", 500], click(".cr-manage summary")],
    () => [
      act(`(() => {
        const field = document.querySelector('.cr-manage .k-field');
        field.value = 'Wanderer of the Mist';
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.closest('details').scrollIntoView({block:'center'});
        return field.value.length;
      })()`),
    ],
  );
  scene("result", [
    click(".co-x"),
    ["wait", 450],
    ["media", "prefers-reduced-motion", "reduce"],
    click("[data-tab=battles]"),
    ["wait", 500],
    click(".cr-finds .k-btn.wide"),
    ["wait", 2000],
  ]);
  if (spacing) {
    // Stage the first two home items and five different seats with the town tour's tray operation.
    scene(
      "storage",
      [
        act(`fetch('/test/play/town', { method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({stage:[{tray:7}]}) }).then(() => (setTimeout(() => location.href = '/play/town/', 30), true))`),
        ["wait", 5000],
        act("(document.querySelector('#arrival .k-btn')?.click(), town.skip(5), town.camp.go(), town.skip(4), true)"),
        ["wait", 500],
        act("(town.skip(2), town.camp.choose('cat'), town.close(), town.skip(5), true)"),
        ["wait", 900],
        ["click", "#corner .k-btn[aria-label='Decorate']"],
        ["wait", 900],
        act("(town.skip(0.5), true)"),
      ],
      () => [
        act(`(() => {
        const grid = [...document.querySelectorAll('#tray .grid')].find(e => e.childElementCount >= 5);
        if (!grid) throw new Error('Storage needs five items of one kind');
        grid.parentElement.scrollIntoView({block:'start'});
        return grid.childElementCount;
      })()`),
      ],
    );
    scene("raid", [act("(setTimeout(() => location.href = '/play/battler/', 30), true)"), ["wait", 5000]]);
    // The shop also has a frame and a strip of controls. Enter it as the raid's stallfit tour does.
    scene("stall", [
      act(
        "(async () => { const r = window.raid; await r.fresh(); r.hold(true); await r.start(11, 0); r.taught(); await r.settled(); return true; })()",
      ),
      ["click", "[data-pick='0']"],
      act("window.raid.settled()"),
      ["move", 2, 2],
    ]);
    return shots;
  }
  for (const w of [W, 1920]) {
    shots.push({
      name: `letters-${w}`,
      what: "Regular, name and heading",
      w,
      h: w === W ? H : 1080,
      ratio: 1,
      acts: [
        act(`(() => {
          const box = document.createElement('section');
          box.className = 'k-panel k-col';
          box.style.cssText = 'position:fixed;inset:30px auto auto 30px;z-index:500';
          for (const cls of ['k-read','k-name','k-title big']) {
            const row = document.createElement('div');
            row.className = cls;
            row.textContent = 'CO OC WH HW MW mm 1,234,567,890';
            box.append(row);
          }
          document.getElementById('sample')?.remove();
          box.id = 'sample';
          document.body.append(box);
          return document.fonts.ready.then(() => box.getBoundingClientRect().toJSON());
        })()`),
      ],
    });
  }
  return shots;
}

/** The sites `--sites` names, as this checkout's world has them. */
function closeInSites(): WorldData["sites"] {
  if (closeIn.length === 0) return [];
  const here: WorldData = JSON.parse(readFileSync(join(repo, "packages/world/data/world.json"), "utf8"));
  return here.sites.filter((s) => closeIn.includes(s.id));
}

/** Each `--sites` site whole, and its north side close enough for its hedgerows (8 screen pixels a tile), desktop and phone. */
function closeInViews(desk: Omit<View, "name" | "what" | "look">): View[] {
  const made: View[] = [];
  for (const s of closeInSites()) {
    const fit = (v: { w: number; h: number; ratio: number }): number =>
      Math.min((0.85 * v.w * v.ratio) / s.w, (0.85 * v.h * v.ratio) / s.h);
    const north = { x: s.yard.x + s.yard.w / 2, y: (s.y + s.yard.y) / 2 };
    for (const [prefix, size] of [
      ["", desk],
      ["phone-", PHONE],
    ] as const) {
      made.push(
        Object.assign(
          { name: `${prefix}site-${s.id}`, what: `${s.name} whole`, look: { ...middle(s), scale: fit(size) } },
          size,
        ),
      );
      made.push(
        Object.assign(
          {
            name: `${prefix}site-${s.id}-hedge`,
            what: `${s.name}'s north side, hedgerows`,
            look: { ...north, scale: 8 * size.ratio },
          },
          size,
        ),
      );
    }
  }
  return made;
}

function views(world: WorldData, home: number): View[] {
  const capital = world.towns.find((t) => t.kind === "capital") ?? world.towns[0];
  const harbour = world.towns.find((t) => t.kind === "harbour");
  const site = world.sites.find((s) => s.id === home);
  if (capital === undefined || harbour === undefined || site === undefined)
    throw new Error("no capital, harbour or home site");
  const sq = middle(harbour.square);
  const quay = world.features
    .filter((f) => f.kind === "quay")
    .map(middle)
    .toSorted((a, b) => Math.hypot(a.x - sq.x, a.y - sq.y) - Math.hypot(b.x - sq.x, b.y - sq.y))[0];
  const desk = { w: W, h: H, ratio: 1 };
  const homestead = { x: site.gate.x, y: site.yard.y + 22 };
  const whole = Math.min((PHONE.w * PHONE.ratio) / site.w, (PHONE.h * PHONE.ratio) / site.h);
  return [
    { name: "open", what: `as it opens: your yard on ${site.name}`, ...desk },
    { name: "phone-open", what: `as it opens: your yard on ${site.name}`, ...PHONE },
    // The homestead lies by the gate at the top of the yard's box (`stampOn`): its whole, and its north-west corner close in.
    { name: "yard", what: `your yard's land on ${site.name}`, ...desk, look: { ...homestead, scale: 16 } },
    {
      name: "phone-yard-edge",
      what: `your yard's north-west edge on ${site.name}`,
      ...PHONE,
      look: { x: homestead.x - 22, y: homestead.y - 16, scale: 16 },
    },
    // The yard's box whole, at 16 and 6 pixels a tile, on the desktop and on a phone.
    ...[16, 6].flatMap((scale) => [
      {
        name: `yard-box-${scale}`,
        what: `your yard on ${site.name}, ${scale} px a tile`,
        ...desk,
        look: { ...middle(site.yard), scale },
      },
      {
        name: `phone-yard-box-${scale}`,
        what: `your yard on ${site.name}, ${scale} px a tile`,
        ...PHONE,
        look: { ...middle(site.yard), scale },
      },
    ]),
    { name: "map", what: "the whole map, furthest out", ...desk, look: { x: 2048, y: 2048, scale: 0 } },
    { name: "capital", what: `${capital.name}'s square`, ...desk, look: { ...middle(capital.square), scale: 4 } },
    {
      name: "capital-16",
      what: `${capital.name}'s square close in`,
      ...desk,
      look: { ...middle(capital.square), scale: 16 },
    },
    { name: "harbour", what: `${harbour.name}'s quay`, ...desk, look: { ...(quay ?? sq), scale: 8 } },
    {
      name: "phone-capital",
      what: `${capital.name}'s square`,
      ...PHONE,
      look: { ...middle(capital.square), scale: 4 },
    },
    { name: "phone-home", what: `home site ${site.name} whole`, ...PHONE, look: { ...middle(site), scale: whole } },
    ...closeInViews(desk),
    ...(thanks ? thanksViews(world, desk) : []),
    ...looks.flatMap(({ name, ...look }) => [
      { name, what: `${name}: (${look.x}, ${look.y})`, ...desk, look },
      { name: `phone-${name}`, what: `${name}: (${look.x}, ${look.y})`, ...PHONE, look },
    ]),
  ];
}

/**
 * Where Tester's yard is staged: a mid yard on the capital's first free home site; any other on the first home site,
 * the capital's first and then each town's in the map's order, that fits it, as the page would offer it.
 */
/**
 * The homes to try for Tester's yard, in order: the one given, the capital's next free one for a mid yard, else every
 * home site whose box fits it (the move's own rule may still refuse a site that fits, so the next is tried).
 */
function homesFor(world: WorldData): readonly (number | { readonly town: number })[] {
  if (homeGiven !== null) return [homeGiven];
  if (!hand && !tunnel && !machines && yardStage === "mid") return [{ town: 0 }];
  const need = yardNeeds(yardNow());
  const order = world.towns.flatMap((t) => world.sites.filter((s) => s.kind === "home" && s.town === t.id));
  const sites = order.filter((s) => fits(s, need)).map((s) => s.id);
  if (sites.length === 0) throw new Error(`no home site fits a ${yardStage} yard (${need.w} by ${need.h})`);
  return sites;
}

/** A port nothing on this machine listens on now. */
function freePort(): number {
  const probe = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data: () => undefined } });
  const { port } = probe;
  probe.stop(true);
  return port;
}

function run(cmd: string[], cwd: string, more: Record<string, string> = {}): string {
  const done = Bun.spawnSync(cmd, { cwd, env: { ...env, ...more }, stdout: "pipe", stderr: "pipe" });
  if (done.exitCode !== 0)
    throw new Error(
      `${cmd.join(" ")} in ${cwd} failed:\n${done.stdout.toString()}\n${done.stderr.toString()}`.slice(-4000),
    );
  return done.stdout.toString();
}

/** The visible button whose first line is `text`, if any. */
const button = (text: string): string =>
  `[...document.querySelectorAll("button")].find((b) => b.innerText.trim().split("\\n")[0] === ${JSON.stringify(text)} && b.getBoundingClientRect().width > 0)`;
/** A page from before #629 opens on the yard with a Map button, which shows the country; today's one view has none. */
const MAP = `(() => { const b = ${button("Map")}; b?.click(); return b ? "pressed Map" : "one view"; })()`;
const READY =
  "new Promise((ok, bad) => { const t0 = Date.now(); const t = setInterval(() => { if (typeof worksCountryAt === 'function') { clearInterval(t); ok('ready'); } else if (Date.now() - t0 > 60000) { clearInterval(t); bad(new Error('worksCountryAt never came: is the world open?')); } }, 200); })";
/**
 * A page opened: its picture shown (`main.ts` hides it until its first frame). The picture's canvas, not the words'
 * (`#words`, in the page from the first).
 */
const SHOWN =
  "new Promise((ok, bad) => { const t0 = Date.now(); const t = setInterval(() => { const c = [...document.querySelectorAll('canvas')].find((x) => x.id !== 'words'); if (c && c.style.visibility !== 'hidden' && c.width > 0) { clearInterval(t); ok('shown'); } else if (Date.now() - t0 > 60000) { clearInterval(t); bad(new Error('the yard never showed')); } }, 50); })";
/**
 * Afresh, as a player's device: the page left first (it keeps its screen as it goes, `keepAsYouGo`), what it kept
 * cleared from a page of the same place that keeps nothing, then the page loaded again.
 */
const afresh = (path: string): unknown[] => [
  ["eval", "(() => { location.href = '/play/fresh-device'; return 'left the page'; })()"],
  ["wait", 1500],
  ["eval", "(() => { localStorage.clear(); sessionStorage.clear(); return 'cleared at ' + location.pathname; })()"],
  ["eval", `(() => { location.href = ${JSON.stringify(path)}; return 'back'; })()`],
];
/** The first neighbour's yard Leaf's claims name, visited: the page goes to it. */
const VISIT =
  "(async () => { const b = await (await fetch('/v1/game/world')).json(); const c = b.claims.find((x) => x.site !== b.mine); location.href = '/play/works/?of=' + encodeURIComponent(c.player); return { visiting: c.player, site: c.site }; })()";
/** As `SHOWN`, answering when the page showed its first picture, in milliseconds from its start. */
const OPENED = SHOWN.replace("ok('shown')", "ok({ opened: Math.round(performance.now()) })");
/** The page's own meter (`?meter`) read each second for `--seconds`: frames a second, the longest, and the parts. */
const METER = `new Promise((ok) => { const rows = []; const t = setInterval(() => { const m = document.getElementById('meter'); if (m) rows.push(m.textContent); if (rows.length >= ${seconds}) { clearInterval(t); ok({ meter: rows }); } }, 1000); })`;
/** The page's frames timed while it is dragged (`--time`): the meter each second, each frame's interval, how far the view moved, and each frame over 50 ms with when it came (ms into the drag, and since the page's start). */
const PAN_START =
  "(() => { const p = { rows: [], gaps: [], at: [], t0: performance.now(), on: true, lo: Infinity, hi: -Infinity }; window.__pan = p; let last = p.t0; const tick = (t) => { p.gaps.push(t - last); p.at.push(t - p.t0); last = t; const x = worksScreenAt(0, 0).x; p.lo = Math.min(p.lo, x); p.hi = Math.max(p.hi, x); if (p.on) requestAnimationFrame(tick); }; requestAnimationFrame(tick); p.timer = setInterval(() => { const m = document.getElementById('meter'); if (m) p.rows.push(m.textContent); }, 1000); return 'panning'; })()";
const PAN_STOP =
  "(() => { const p = window.__pan; clearInterval(p.timer); p.on = false; const g = p.gaps.slice(1).sort((a, b) => a - b); const q = (f) => Math.round(g[Math.min(g.length - 1, Math.floor(f * g.length))] * 10) / 10; return { pan: { meter: p.rows, ms: Math.round(performance.now() - p.t0), frames: g.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), worst: q(1), moved: Math.round(p.hi - p.lo), slow: p.gaps.flatMap((d, i) => (i > 0 && d > 50 ? [{ at: Math.round(p.at[i]), ms: Math.round(d * 10) / 10, page: Math.round(p.t0 + p.at[i]) }] : [])) } }; })()";
/** A drag back and forth across the middle of a `w` by `h` window, 8 pixels a step, for some `--seconds`. */
function dragged(w: number, h: number): unknown[] {
  const [y, lo, hi] = [Math.round(h * 0.57), 60, w - 60];
  const steps: unknown[] = [["down", w / 2, y]];
  let [x, d] = [w / 2, -8];
  for (let n = 0; n < Math.round(47.5 * seconds); n++) {
    x += d;
    if (x <= lo || x >= hi) d = -d;
    steps.push(["move", x, y], ["wait", 14]);
  }
  steps.push(["up", x, y]);
  return steps;
}
const RENDERER =
  "(() => { const webgl = document.createElement('canvas').getContext('webgl2'); if (!webgl) return 'no WebGL2'; const e = webgl.getExtension('WEBGL_debug_renderer_info'); return { renderer: e ? webgl.getParameter(e.UNMASKED_RENDERER_WEBGL) : webgl.getParameter(webgl.RENDERER) }; })()";

interface Strip {
  selector: string;
  rows: number[];
  whole: number;
  total: number;
  width: number;
  height: number;
  ellipses: number;
  cut: string[];
  art: string[];
}

/** Keep the names as well as the counts. One restored name cannot pay for losing another. */
function compareStrips(before: Map<string, Strip>, after: Map<string, Strip>): void {
  const rows = [
    "View\tStrip\tWhole before\tWhole after\tTotal before\tTotal after\tWidth before\tWidth after\tHeight before\tHeight after\tEllipses before\tEllipses after\tCut before\tCut after\tNew cuts\tPictures before\tPictures after\tChanged pictures\tRows before\tRows after\tItems per row before\tItems per row after\tReason for a change",
  ];
  const changedRows = [...after.keys()].filter((key) => !before.has(key));
  for (const [key, a] of before) {
    const b = after.get(key);
    const from = a.rows.join("+");
    const to = b?.rows.join("+");
    const reason =
      key === "piece 360\t.k-info-acts" && from === "6+3+2+1" && to === "7+3+2"
        ? "The Mill keeps all 12 actions pinned. The smaller gap gives its description another row of space."
        : "";
    if (!b || (from !== to && !reason)) changedRows.push(key);
    const old = [...a.cut];
    const added = b?.cut.filter((name) => {
      const i = old.indexOf(name);
      if (i < 0) return true;
      old.splice(i, 1);
      return false;
    });
    const changed = Array.from({ length: Math.max(a.art.length, b?.art.length ?? 0) }, (_, i) => i).filter(
      (i) => a.art[i] !== b?.art[i],
    );
    const counts =
      a.selector === "body"
        ? Array<string>(8).fill("")
        : [a.whole, b?.whole, a.total, b?.total, a.width, b?.width, a.height, b?.height];
    const row = [
      key,
      ...counts,
      a.ellipses,
      b?.ellipses,
      a.cut.join(", "),
      b?.cut.join(", "),
      added?.join(", "),
      a.art.length,
      b?.art.length,
      changed.length,
      a.rows.length,
      b?.rows.length,
      from,
      to,
      reason,
    ].join("\t");
    rows.push(row);
    if (!b || added?.length || changed.length || (a.selector !== "body" && b.whole < a.whole))
      console.warn("Inspect strip:", row);
  }
  writeFileSync(join(out, "strips.tsv"), rows.join("\n") + "\n");
  if (changedRows.length) throw new Error("Strip rows changed (see strips.tsv):\n" + changedRows.join("\n"));
}

interface Taken {
  readonly strips: Map<string, Strip>;
  readonly renderer: string;
  readonly scales: Map<string, number>;
}

/** Drives one built page's play server through the views, pictures into `dir`. */
async function drive(base: string, vs: readonly View[], dir: string, tour: readonly unknown[] = []): Promise<Taken> {
  const steps: unknown[] = [
    ["eval", asPlayer || cat ? SHOWN : READY],
    ["wait", 3000],
    ["eval", RENDERER],
    ...tour,
    ...(borders
      ? [
          ["key", "b", "KeyB"],
          ["wait", 1500],
        ]
      : []),
  ];
  for (const v of vs)
    steps.push(
      ["size", v.w, v.h, v.ratio],
      ["wait", typeGiven ? 350 : 800],
      ...(v.fresh
        ? [...afresh(playPath), ["wait", timing ? 100 : 2000], ["eval", timing ? OPENED : SHOWN], ["wait", 8000]]
        : []),
      ...(v.visit
        ? [
            ["eval", VISIT],
            ["wait", 2000],
            ["eval", SHOWN],
            ["wait", 8000],
          ]
        : []),
      ...(borders && (v.fresh === true || v.visit === true)
        ? [
            ["key", "b", "KeyB"],
            ["wait", 1500],
          ]
        : []),
      // A step out by the zoom's key, about the middle: a wheel there would open the card of what is under it.
      ...Array.from({ length: v.out ?? 0 }, () => [
        ["key", "-", "NumpadSubtract"],
        ["wait", 2500],
      ]).flat(),
      ...(v.look
        ? [
            ["eval", MAP],
            ["wait", 500],
            ["eval", `(${JSON.stringify({ view: v.name })})`],
            ["look", `worksCountryAt(${v.look.x}, ${v.look.y})`, v.look.scale],
            ["wait", 2500],
            // The wheel leaves the pointer on the place, whose card it opens: put off at the window's left edge.
            ["move", 2, Math.round(v.h / 2)],
            ["wait", 800],
          ]
        : []),
      ...(v.acts ?? []),
      ...(v.pan
        ? [
            ["panTo", v.pan],
            ["wait", 2500],
          ]
        : []),
      ...(v.time
        ? [
            ...(profiling ? [["profile", v.name, 5000]] : []),
            ["eval", METER],
            ["eval", PAN_START],
            ...dragged(v.w, v.h),
            ["eval", PAN_STOP],
          ]
        : timing
          ? []
          : [["shot", v.name]]),
    );
  const file = join(scratch, "steps.json");
  writeFileSync(file, JSON.stringify(steps));
  const drove = Bun.spawn(["bun", join(repo, "packages/kit/tools/drive.ts"), base, dir, file], {
    env: { ...env, DRIVE_PORT: String(freePort()), ...(swiftshader ? { DRIVE_ANGLE: "swiftshader" } : {}) },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [said, err, code] = await Promise.all([
    new Response(drove.stdout).text(),
    new Response(drove.stderr).text(),
    drove.exited,
  ]);
  if (code !== 0) throw new Error(`drive.ts failed:\n${said}\n${err}`.slice(-4000));
  if (typeGiven) writeFileSync(join(dir, "type.log"), said);
  let renderer = "?";
  let view = "";
  const strips = new Map<string, Strip>();
  const scales = new Map<string, number>();
  for (const line of said.split("\n")) {
    const v: unknown = line.startsWith("{") ? JSON.parse(line) : null;
    if (typeof v !== "object" || v === null) continue;
    if ((tunnel && "hud" in v) || (hand && "cancel" in v) || (plotShown === "sale" && "plot" in v)) console.log(line);
    if ("renderer" in v) renderer = String(v.renderer);
    if ("view" in v) view = String(v.view);
    if ("scene" in v && "width" in v) view = String(v.scene) + " " + String(v.width);
    if ("strips" in v && Array.isArray(v.strips)) {
      for (const strip of v.strips) strips.set(view + "\t" + strip.selector, strip);
    }
    if ("scale" in v && typeof v.scale === "number") scales.set(view, v.scale);
  }
  if (timing) {
    const rows = said.split("\n").flatMap((line): unknown[] => (line.startsWith("{") ? [JSON.parse(line)] : []));
    const opened = rows.flatMap((r) => (typeof r === "object" && r !== null && "opened" in r ? [r.opened] : []));
    const meter = rows.flatMap((r) => (typeof r === "object" && r !== null && "meter" in r ? [r.meter] : []));
    const pan = rows.flatMap((r) => (typeof r === "object" && r !== null && "pan" in r ? [r.pan] : []));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "timing.json"), JSON.stringify({ renderer, opened, meter, pan }, null, 1));
  }
  return { renderer, scales, strips };
}

/** The site a staged claim placed the home on, if it did. */
const placed = (m: unknown): number | null =>
  typeof m === "object" && m !== null && "site" in m && typeof m.site === "number" ? m.site : null;

/** Builds one ref and plays it on a server of its own, through the views; everything but the pictures goes after. */
async function take(s: (typeof sides)[number]): Promise<{ vs: View[]; taken: Taken }> {
  const tree = join(scratch, s.side);
  const site = join(scratch, `${s.side}-site`);
  git("worktree", "add", "--detach", tree, s.sha);
  let server: Bun.Subprocess<"ignore", "ignore", "pipe"> | null = null;
  try {
    console.log(`${s.side}: ${s.ref} ${s.sha.slice(0, 8)}: install and build`);
    run(["bun", "install", "--frozen-lockfile"], tree);
    if (typeGiven) run(["bun", "packages/kit/tools/build-pages.ts", site], tree);
    if (spacing)
      run(
        ["bun", "build", "review/index.html", "--outdir", join(site, "battler"), "--minify"],
        join(tree, "apps/battler"),
      );
    if (touring) {
      // Both refs get the same tour handles, each calling that ref's own cards.
      const handles = "apps/works/review/handles.ts";
      copyFileSync(join(repo, handles), join(tree, handles));
      run(["bun", "apps/works/review/build-tour.ts", site], tree);
    } else {
      // Profiled, each ref's pages are built by this checkout's builder, keeping their names.
      const builder = "packages/kit/tools/build-pages.ts";
      if (profiling) copyFileSync(join(repo, builder), join(tree, builder));
      run(["bun", builder, site], tree, profiling ? { PAGES_KEEP_NAMES: "1" } : {});
    }
    const port = freePort();
    const base = `http://127.0.0.1:${port}`;
    const flags = thanks ? ["--admin"] : typeGiven ? ["--talk"] : [];
    const size = Math.max(homes, typeGiven ? 3 : 0);
    const crowd = size > 0 ? ["--crowd", String(size)] : [];
    server = Bun.spawn(
      ["bun", "apps/api/test/play.ts", String(port), site, "--world", "14", ...flags, ...crowd, ...serve[s.side]],
      {
        cwd: tree,
        env,
        stdout: "ignore",
        stderr: "pipe",
      },
    );
    const up = Date.now();
    while (
      !(await fetch(base + playPath).then(
        (r) => r.ok,
        () => false,
      ))
    ) {
      if (server.exitCode !== null || Date.now() - up > 90_000)
        throw new Error(`the play server did not come up: ${(await new Response(server.stderr).text()).slice(-2000)}`);
      await Bun.sleep(300);
    }
    if (cat) {
      const tour: unknown[][] = JSON.parse(readFileSync(join(tree, "apps/works/review/cat.json"), "utf8"));
      const vs: View[] = [];
      let w = 0,
        h = 0,
        ratio = 1;
      for (const [step, a, b, c] of tour) {
        if (step === "size") [w, h, ratio] = [Number(a), Number(b), Number(c ?? 1)];
        if (step === "shot" && typeof a === "string" && /-(rest|list|carts)$/.test(a))
          vs.push({ name: a, what: "Ask the cat", w, h, ratio });
      }
      const url = `${base}/sign-in?return_to=${encodeURIComponent(base + playPath)}`;
      const taken = await drive(url, [], join(out, s.side), tour);
      return { vs, taken };
    }
    const stage = async (game: string, ops: unknown[], as?: string): Promise<unknown> => {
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
    };
    // Staged as its text, made by this checkout's stages: a side whose own list lacks the stage stages it all the same.
    await stage("works", [{ text: F.encode(yardNow()) }]);
    const world: WorldData = JSON.parse(readFileSync(join(tree, "packages/world/data/world.json"), "utf8"));
    let made: unknown = null;
    let home: ReturnType<typeof placed> = null;
    for (const at of homesFor(world).slice(0, 40)) {
      made = await stage("world", [{ home: at }]);
      home = placed(made);
      if (home !== null) break;
    }
    if (home === null) throw new Error(`no home taken: ${JSON.stringify(made)}`);
    if (thanks) await stageThanks(base);
    // Saltby's building, sold to by Tester and by another member, for the town's card in Send to (a side without it skips it).
    if (offers) {
      const saltby = world.towns.findIndex((t) => t.name === "Saltby");
      const other = "30000000-0000-0000-0000-000000000001";
      await stage("world", [
        { built: { town: saltby, sold: { hull: 640, steelhull: 12 } } },
        { built: { town: saltby, sold: { hull: 2_760, steelhull: 108 }, by: other } },
      ]);
    }
    if (plotShown === "sale") await stage("town", [{ coins: 1500 }]);
    if (typeGiven) {
      await stage("world", [{ founder: true }]);
      await stage("town", [{ fresh: true }, { coins: 3000 }]);
    }
    if (ordersGiven || typeGiven) {
      console.log(`orders staged: ${JSON.stringify(await stage("orders", anyoneGiven ? [{ anyone: true }] : []))}`);
    }
    // The crowd's homes, a town's free sites at a time until it is full; past the last town, none.
    for (let n = 0, town = 0; n < homes && town < 64;) {
      const took = await stage("world", [{ home: { town } }], crowdName(n));
      if (placed(took) === null) town++;
      else n++;
    }
    const titleHomes = async () => {
      await stage("world", [{ founder: true }]);
      const neighbour = async (name: string, founder: boolean) => {
        await fetch(base + "/v1/game/me", { headers: { cookie: `seq_session=as-${name}` } });
        await stage("works", [{ yard: "small" }], name);
        const taken = placed(await stage("world", [{ home: { town: 0 } }, { founder }], name));
        if (taken === null) throw new Error(`no home for ${name}`);
        return taken;
      };
      return titleViews(
        world,
        await neighbour("birchwood", true),
        await neighbour("mossling", false),
        s.side === "right",
      );
    };
    const all = titles
      ? await titleHomes()
      : typeGiven
        ? typeViews(world, home, s.side === "right")
        : plotShown !== null
          ? plotViews(plotShown, s.side === "right")
          : ordersGiven
            ? orderViews(world, { w: W, h: H, ratio: 1 })
            : offers
              ? offerViews()
              : machines
                ? machineViews()
                : timing
                  ? looks.length > 0
                    ? timedLooks()
                    : timedViews()
                  : asPlayer
                    ? yardViews(world, home)
                    : hand
                      ? handViews(s.side === "right")
                      : tunnel
                        ? tunnelViews(s.side === "right")
                        : views(world, home);
    // Only the PR's page has the hooks a drag aims by; main's may not.
    const wanted = all.filter((v) => only === null || only.test(v.name));
    const vs = s.side === "left" ? wanted.filter((v) => v.pan === undefined && v.mine === undefined) : wanted;
    console.log(`${s.side}: drive, home site ${home}`);
    const taken = await drive(
      `${base}/sign-in?return_to=${encodeURIComponent(base + playPath)}`,
      vs,
      join(out, s.side),
    );
    return { vs, taken };
  } finally {
    server?.kill();
    await server?.exited;
    git("worktree", "remove", "--force", tree);
    rmSync(site, { recursive: true, force: true });
  }
}

/** A PNG's size from its header. */
function pngSize(file: string): { w: number; h: number } {
  const b = readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

const esc = (t: string): string => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

try {
  const taken = [];
  // One ref at a time: one server, one browser and one build's memory at once.
  for (const s of sides) taken.push(await take(s));
  const [left, right] = taken;
  if (left === undefined || right === undefined) throw new Error("unreachable");
  if (timing) {
    for (const s of sides) console.log(`${s.side}: ${readFileSync(join(out, s.side, "timing.json"), "utf8")}`);
    process.exit(0);
  }
  if (spacing) compareStrips(left.taken.strips, right.taken.strips);
  const CAPTION = 66;
  const panes = (name: string): string[] =>
    sides.map((s, i) => {
      const t = i === 0 ? left : right;
      const v = t.vs.find((x) => x.name === name);
      const px = t.taken.scales.get(name);
      const at = v?.look
        ? ` (${v.look.x}, ${v.look.y}), ${px === undefined ? "?" : +px.toFixed(3)} screen px a tile,`
        : "";
      return `<figure><figcaption><b>${s.side}: ${esc(s.ref)} ${s.sha.slice(0, 8)}</b><br>${esc(name)}: ${esc(v?.what ?? "")}${at} ${v?.w}x${v?.h} x${v?.ratio}<br>headless Chromium, WebGL: ${esc(t.taken.renderer)}</figcaption><img src="${s.side}/${name}.png"></figure>`;
    });
  const sheetSteps: unknown[] = [];
  const page = left.vs.map((v) => {
    const [a, b] = sides.map((s) => pngSize(join(out, s.side, `${v.name}.png`)));
    sheetSteps.push(
      ["size", (a?.w ?? 0) + (b?.w ?? 0) + 8, CAPTION + Math.max(a?.h ?? 0, b?.h ?? 0), 1],
      ["eval", `show(${JSON.stringify(v.name)})`],
      ["wait", 300],
      ["shot", `sheet-${v.name}`],
    );
    return `<section id="${v.name}" hidden>${panes(v.name).join("")}</section>`;
  });
  writeFileSync(
    join(out, "sheet.html"),
    `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#111;color:#eee;font:13px/20px monospace}section{display:flex;gap:8px;align-items:flex-start}section[hidden]{display:none}figure{margin:0}figcaption{contain:inline-size;height:${CAPTION - 6}px;padding:3px 6px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}img{display:block;image-rendering:pixelated}</style>${page.join("")}<script>function show(n){for(const s of document.querySelectorAll("section"))s.hidden=s.id!==n;return n}</script>`,
  );
  const file = join(scratch, "sheet-steps.json");
  writeFileSync(file, JSON.stringify(sheetSteps));
  const made = Bun.spawnSync(
    ["bun", join(repo, "packages/kit/tools/drive.ts"), "http://pair.test/sheet.html", out, file, out],
    {
      env: { ...env, DRIVE_PORT: String(freePort()) },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  if (made.exitCode !== 0) throw new Error(`the sheets did not draw: ${made.stderr.toString()}`);
  rmSync(join(out, "sheet.html"));
  console.log(`Sheets in ${out}: ${left.vs.map((v) => `sheet-${v.name}.png`).join(", ")}`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
  git("worktree", "prune");
}
