/**
 * Pictures of outposts taken on the map, from the real built page on the play server with outposts switched on
 * (`WORLD_OUTPOSTS=1`, Leaf's `open`), in Chromium (the kit's driver, `packages/kit/tools/drive.ts`) and in Firefox
 * (`real-firefox.ts` on the graphics card with the tab sized by BiDi), at 360, 412, 1440 and 1920 pixels wide:
 *
 *     bun apps/works/review/outpost-shots.ts <out-dir> [chromium|firefox]
 *
 * For a private rehearsal without pictures, run `bun apps/works/review/outpost-shots.ts --preview HEAD`.
 *
 * Two stagings of Tester, each a play server of its own: at tier 7 with Coins (the map marked with the free gates, the
 * nearest gate's card with its take, a gate another member takes through Leaf while its card is up, and the next free
 * gate of its kind), and at tier 5 holding an outpost taken through Leaf (a gate refused for the tier, the outpost's
 * card with Build here, the page built on it with Home, and its house's give-up warning); and a third (`switch`) where
 * another member holds the gate beside Tester's outpost: built on with no page load, the neighbour's outpost drawn
 * beside, Tester's home drawn from the outpost, and Home again, the page never loaded afresh; and a fourth (`docks`) on
 * a yard of real size (the factory's large staged yard, tier 7's goals done): a gate taken, loading docks and an unpacker
 * built at the outpost and cart docks at home through the dock, a loading dock joined home by Send to, its route card,
 * the unpacker's card, the carts on the road between the two yards once they begin, and Home. The whole tour holds
 * one heavy slot, its memory capped. Pictures land in `<out-dir>/<browser>/<width>-<name>.png`; `WIDTHS=1440,412`
 * shoots only those widths, in that order. 1859 and 3379 are also available for desktop hover checks.
 * Set `SKIP_CART_WAIT=1` for the dock tour without the 3-minute wait for carts.
 */ /* oxlint-disable no-await-in-loop -- one site staged, one browser run in its slot, at a time */
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import * as F from "@sequoia-leaf/factory";
import { crowdName } from "@sequoia-leaf/factory/test/crowd.ts";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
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
/** The widths asked for (`WIDTHS=1440,412`), in the order asked; every width unless said. */
const widthsAsked = (process.env.WIDTHS ?? "").split(",").filter(Boolean).map(Number);
const WIDTHS =
  widthsAsked.length === 0
    ? ALL_WIDTHS
    : widthsAsked.flatMap((w) =>
        [...ALL_WIDTHS, [3379, 1275, 1] as const, [1859, 1088, 1] as const].filter(([width]) => width === w),
      );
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

/** Move a mouse from the painted sign to the button, without pressing the sign or using the keys.
 * Check both the sign under the resting mouse and the choice after crossing the map. */
function pointTo(action: string): Step[] {
  return [
    ["hoverAt", "(window.__sign = worksPicking().signs[0])"],
    wait(650),
    does(`(() => {
      const { signs, pointed } = worksPicking();
      const start = window.__sign;
      const sign = signs.find(s => s.name === start.name);
      if (pointed !== start.name || sign?.x !== start.x || sign.y !== start.y) throw Error("Sign moved under the mouse");
      const button = [...document.querySelectorAll(".c-buttons button")].find(b => b.innerText.startsWith("${action}"));
      const r = button.getBoundingClientRect();
      window.__button = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`),
    ["hoverAt", "({x: (window.__sign.x + window.__button.x)/2, y: (window.__sign.y + window.__button.y)/2})"],
    wait(60),
    ["hoverAt", "window.__button"],
    wait(400),
    does(`(() => {
      if (worksPicking().shown !== window.__sign.name || !document.elementFromPoint(window.__button.x, window.__button.y)?.closest(".c-buttons button")?.innerText.startsWith("${action}"))
        throw Error("Lost the chosen card on the way to its button");
    })()`),
  ];
}

/** The yard Tester is staged with: tier 7 with all three outpost commissions done. */
const TESTER_YARD = F.create({ tier: 7, seed: 3 });
const TESTER = F.encode(TESTER_YARD);

/**
 * Other members of the play server's crowd: who take a gate while Tester's card on it is up. Their yard is
 * Tester's with Coins enough in its till, which the rules count with the purse (the play server stages Coins for Tester
 * alone).
 */
const OTHER_YARD = F.create({ tier: 7, seed: 4 });
OTHER_YARD.till = 60_000 * F.MILLI;
/** Members of the play server's crowd, one a run: each takes one gate. */
const OTHERS = Array.from({ length: 8 }, (_, n) => ({
  id: `7e570000-0000-4000-8000-${String(100 + n).padStart(12, "0")}`,
  name: crowdName(n),
}));
/** The first outpost's price. */
const FIRST = F.outpostPrice(0);

const takeHome = (base: string, as?: string, yard = TESTER_YARD) => placeHome(base, world, yard, as);

/** What a staging shows at one width, its pictures named after the width. */
type Plan = (w: number, shot: (name: string) => Step) => Step[];

/**
 * Tester at tier 7 with Coins: the marked map, a free gate's card, a gate another member takes meanwhile, the next free
 * one. Each run (a width in a browser) has a gate of its own taken, still free as its picker opens.
 */
const free = (near: Site, gones: readonly Site[]): Plan => {
  let run = 0;
  return (w, shot) => {
    const [gone, other] = [gones[run % gones.length], OTHERS[run % OTHERS.length]];
    run++;
    if (gone === undefined || other === undefined) throw new Error("no gate to take");
    return [
      does("worksFindOutpost()"),
      wait(4_000),
      shot("map"),
      ...(w > 760 ? pointTo("Take for") : [does(`worksPickGate(${near.id})`), wait(1_500)]),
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

/** Tester at tier 5 holding an outpost: a gate refused, the outpost's card with Build here, built on with Home, its house's give-up. */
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
    press("Build at home"),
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
/** Press a dock choice with the mouse. Keep the actual location to check against the card. */
function pressDock(index: number): Step {
  return [
    "tapAt",
    `(() => {
    const b = document.querySelectorAll(".dock-choice .k-scroll button:enabled")[${index}];
    if (!b) throw Error("No free cart dock at that position");
    window.__landing = b.innerText.trim();
    b.scrollIntoView({block:"nearest"});
    const r = b.getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.y+r.height/2};
  })()`,
  ];
}

const pressButton = (text: string): Step => [
  "tapAt",
  `(() => {
  const b = [...document.querySelectorAll(".k-info.pinned button, .dock-choice button")].findLast(b => b.innerText.startsWith("${text}"));
  b.scrollIntoView({block:"nearest"});
  const r = b.getBoundingClientRect();
  return {x:r.x+r.width/2,y:r.y+r.height/2};
})()`,
];

const checkLanding = does(`(() => {
  const card = document.querySelector(".k-info.pinned");
  if (!card?.innerText.includes(window.__landing)) throw Error("The card lost the selected cart dock");
})()`);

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
    // On a phone the opening notice and the site sheet cover the places
    // we need to tap. Put them away before working in either yard.
    const clearYard = [pressExactly("Back to work"), does("worksTownCard(-1)"), wait(300)];
    const buildHere: Step[] = [press("Build here"), wait(7_000), ...clearYard];
    const onOutpost: Step[] = [OUTPOST_SITE, does("worksSeeSite(window.__op)"), wait(3_000), ...buildHere];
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
      ...(w > 760 ? pointTo("Take for") : [["key", "ArrowDown"], wait(2_000)]),
      shot("gate"),
      w > 760 ? ["tapAt", "window.__button"] : press("Take for"),
      wait(4_000),
      OUTPOST_SITE,
      shot("taken-gate"),
      ...buildHere,
      does(
        "(localStorage.setItem('proof-outpost', JSON.stringify(worksFreeTiles(3))), localStorage.getItem('proof-outpost'))",
      ),
      ...build("Loading dock", "proof-outpost", 0),
      ...build("Loading dock", "proof-outpost", 1),
      ...build("Unpacker", "proof-outpost", 2),
      shot("outpost-built"),
      does("worksSeeSite(window.__op)"),
      wait(3_000),
      pressExactly("Build at home"),
      wait(7_000),
      ...clearYard,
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
      ...(w > 760 ? pointTo("Send here") : [["key", "ArrowDown"], wait(2_000)]),
      shot("send-home"),
      w > 760 ? ["tapAt", "window.__button"] : press("Send here"),
      wait(900),
      shot("choose-dock"),
      pressDock(1),
      wait(4_000),
      shot("joined"),
      ["tapAt", kept("proof-outpost", 0)],
      wait(2_000),
      checkLanding,
      shot("route-card"),
      pressButton("Change cart dock"),
      wait(800),
      shot("change-dock"),
      pressDock(0),
      wait(1_000),
      checkLanding,
      shot("changed-dock"),
      pressButton("Remove"),
      wait(500),
      does(
        `(() => { if (!document.querySelector(".dock-choice")?.innerText.includes("1 route")) throw Error("No route warning"); })()`,
      ),
      shot("remove-dock"),
      pressButton("Cancel"),
      wait(500),
      checkLanding,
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
      pressExactly("Build at home"),
      wait(6_000),
      does("window.__notLoaded ?? 'loaded afresh'"),
      shot("home"),
    ];
  };
};

/** Each width's run of a plan, the page opened afresh at its size and building on the home. */
/** Where the visible button whose words begin with `text` is on the screen: the last of them. */
const buttonAt = (text: string): string =>
  `(() => { const b = [...document.querySelectorAll("button")].findLast((b) => b.innerText.trim().startsWith(${JSON.stringify(text)}) && b.getBoundingClientRect().width > 0); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`;

/**
 * Tester holding an outpost: the map far out, the outpost signed as the home is; the mouse moved from the map onto Go to
 * its site in the line and pressed (none on a page from before them, `BEFORE=1`), the trap riding there; and close in,
 * its signpost.
 */
const signedPlan =
  (outpost: Site): Plan =>
  (_w, shot) => [
    ["key", "n"],
    wait(4_000),
    shot("map"),
    ...(process.env.BEFORE === "1"
      ? []
      : [
          ["hoverAt", `({ x: innerWidth / 2, y: innerHeight / 2 })`] as Step,
          wait(300),
          ["hoverAt", buttonAt(`Go to ${outpost.name}`)] as Step,
          wait(500),
          ["tapAt", buttonAt(`Go to ${outpost.name}`)] as Step,
          wait(2_500),
          shot("riding"),
        ]),
    does(`worksSeeSite(${outpost.id})`),
    wait(3_500),
    shot("near"),
  ];

/**
 * Tester at home with a loading dock, Saltby posting an order three neighbours have given toward (`stage-orders.ts`):
 * the mouse moved from the dock onto its card's Send to and pressed, then onto Saltby's mark and pressed, and Saltby's
 * card in the picker, before anything is sent: what its order wants and pays.
 */
const payPlan =
  (town: { x: number; y: number }): Plan =>
  (_w, shot) => {
    const at = `worksScreenAt(${town.x}, ${town.y})`;
    return [
      pressExactly("Back to work"),
      does("worksTownCard(-1)"),
      wait(300),
      does(
        "(localStorage.setItem('proof-home', JSON.stringify(worksFreeTiles(1))), localStorage.getItem('proof-home'))",
      ),
      ...build("Loading dock", "proof-home", 0),
      ["tapAt", kept("proof-home", 0)],
      wait(2_000),
      ["hoverAt", buttonAt("Send to")],
      wait(300),
      ["tapAt", buttonAt("Send to")],
      wait(5_000),
      ["hoverAt", at],
      wait(1_200),
      ["tapAt", at],
      wait(2_000),
      shot("saltby"),
    ];
  };

/**
 * Tester building at their outpost: the map from there, Map pressed with the mouse; then the mouse moved onto Build at
 * home in the map's line and pressed (none on a page from before it, `BEFORE=1`), and the home built on again.
 */
const wayHomePlan =
  (outpost: Site): Plan =>
  (_w, shot) => [
    does(`worksSeeSite(${outpost.id})`),
    wait(3_000),
    ["hoverAt", buttonAt("Build here")],
    wait(300),
    ["tapAt", buttonAt("Build here")],
    wait(7_000),
    CLOSE_CARD,
    wait(500),
    ["hoverAt", buttonAt("Map")],
    wait(300),
    ["tapAt", buttonAt("Map")],
    wait(4_000),
    shot("map-from-outpost"),
    ...(process.env.BEFORE === "1"
      ? []
      : [
          ["hoverAt", "({ x: innerWidth / 2, y: innerHeight / 2 })"] as Step,
          wait(300),
          ["hoverAt", buttonAt("Build at home")] as Step,
          wait(400),
          ["tapAt", buttonAt("Build at home")] as Step,
          wait(7_000),
          shot("home"),
        ]),
  ];

/** Where the Show me of step `n` of Fika's answer is on the screen. */
const stepAt = (n: number): string =>
  `(() => { const r = document.querySelectorAll("#catsay .cat-step")[${n}].querySelector("button").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`;
/** Where Fika sits, and where the yard's house is (brought into view). */
const CAT_AT = `(() => { const r = document.querySelector("#cat").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`;
const HOUSE_AT = `(({ x, y }) => worksYardTileAt(x + 1, y + 1))(worksPieces("Outpost house")[0])`;

/** The mouse onto a place on the screen, and pressed there. */
const hoverTap = (at: string, ms = 1_200): Step[] => [["hoverAt", at], wait(300), ["tapAt", at], wait(ms)];

/**
 * Tester holding an outpost, at it, everything with the mouse: Fika asked how a plot there is cleared (the way in five
 * steps, a Show me on each); the first step's Show me (the plot's card, Clear it lit), the card's own Show me how, Clear it
 * pressed at 1440 (the card while it is cleared), and the house's card (what it still asks for).
 */
const clearHowPlan =
  (outpost: Site): Plan =>
  (w, shot) => [
    does(`worksSeeSite(${outpost.id})`),
    wait(3_000),
    ...hoverTap(buttonAt("Build here"), 7_000),
    CLOSE_CARD,
    wait(500),
    ...hoverTap(CAT_AT, 600),
    ...hoverTap(buttonAt("clear a plot at my outpost?"), 800),
    shot("fika"),
    ...hoverTap(stepAt(0), 2_000),
    shot("plot"),
    ...hoverTap(buttonAt("Show me how"), 800),
    shot("plot-how"),
    ["key", "Escape"],
    wait(500),
    // The play server is shared by the widths: the widest takes the clearing on, the narrower find it under way.
    ...(w === 1440 ? [...hoverTap(buttonAt("Clear it"), 2_500), shot("plot-clearing")] : []),
    ["key", "Escape"],
    wait(500),
    ...hoverTap(HOUSE_AT, 1_500),
    shot("house"),
  ];

/** Where the visible button whose words are exactly `text` is on the screen: the last of them. */
const exactAt = (text: string): string =>
  `(() => { const b = [...document.querySelectorAll("button")].findLast((b) => b.innerText.trim() === ${JSON.stringify(text)} && b.getBoundingClientRect().width > 0); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`;

/**
 * Tester at home with a loading dock, everything pressed with the mouse: the dock's Send to; the picker, the mouse on its
 * Back; Back pressed and the mouse left there as the yard comes back (a button under it shows its tip); Map in the
 * corner pressed and the mouse left there; and the map.
 */
const cornerPlan: Plan = (_w, shot) => [
  pressExactly("Back to work"),
  does("worksTownCard(-1)"),
  wait(300),
  does("(localStorage.setItem('proof-home', JSON.stringify(worksFreeTiles(1))), localStorage.getItem('proof-home'))"),
  ...build("Loading dock", "proof-home", 0),
  ["tapAt", kept("proof-home", 0)],
  wait(2_000),
  ["hoverAt", buttonAt("Send to")],
  wait(300),
  ["tapAt", buttonAt("Send to")],
  wait(5_000),
  ["hoverAt", exactAt("Back")],
  wait(1_200),
  shot("picker"),
  ["tapAt", exactAt("Back")],
  wait(2_500),
  shot("after-back"),
  ["hoverAt", buttonAt("Map")],
  wait(300),
  ["tapAt", buttonAt("Map")],
  wait(4_000),
  shot("map"),
];

/**
 * Tester at home, Saltby posting an order three neighbours have given toward (`stage-orders.ts`), everything with the
 * mouse: a loading dock built, its Send to, Saltby's mark, Send here; then the dock pressed again and its route's card:
 * the order's wants, what Tester gave of the most they may, their share so far and at most.
 */
const routePlan =
  (town: { x: number; y: number }): Plan =>
  (w, shot) => [
    ...payPlan(town)(w, shot),
    ["hoverAt", buttonAt("Send here")],
    wait(300),
    ["tapAt", buttonAt("Send here")],
    wait(4_000),
    CLOSE_CARD,
    wait(500),
    does(kept("proof-home", 0)),
    wait(800),
    ["hoverAt", kept("proof-home", 0)],
    wait(300),
    ["tapAt", kept("proof-home", 0)],
    wait(2_500),
    shot("route-card"),
  ];

/**
 * Tester at home with Coins: the finder, the mouse from the nearest gate's sign to its Take and pressed; and a moment
 * later the view stepped in to the gate, the feed's "The outpost … is yours" note where it can be read.
 */
const takenPlan: Plan = (_w, shot) => [
  pressExactly("Back to work"),
  does("worksTownCard(-1)"),
  wait(300),
  does("worksFindOutpost()"),
  wait(5_000),
  ...pointTo("Take for"),
  ["tapAt", "window.__button"],
  wait(4_000),
  shot("taken"),
];

/** The middle of the town's sign named `name` as the map last drew it (`worksSigns`). */
const signMiddle = (name: string): string =>
  `(() => { const s = worksSigns().find((x) => x.text === ${JSON.stringify(name)}); if (!s) throw Error("no sign for ${name}"); return { x: s.x, y: s.y }; })()`;

/**
 * Tester at home on the ordinary map, Map pressed with the mouse: the mouse moved onto the middle of Stonebridge's sign
 * and pressed, its card; closed; then onto the middle of Windhill's, which has a home lying under it, and pressed: its card.
 */
const signsPlan: Plan = (_w, shot) => [
  pressExactly("Back to work"),
  does("worksTownCard(-1)"),
  wait(300),
  ["hoverAt", buttonAt("Map")],
  wait(300),
  ["tapAt", buttonAt("Map")],
  wait(4_000),
  shot("map"),
  // Every town signed on the map's first view, at this width.
  does(
    `(() => { const signed = worksSigns().filter((s) => "town" in s.of).map((s) => s.text); const missing = ${JSON.stringify(world.towns.map((t) => t.name))}.filter((t) => !signed.includes(t)); if (missing.length) throw Error("towns not signed: " + missing.join(", ")); })()`,
  ),
  ["hoverAt", signMiddle("Stonebridge")],
  wait(400),
  ["tapAt", signMiddle("Stonebridge")],
  wait(1_500),
  shot("stonebridge"),
  CLOSE_CARD,
  wait(800),
  ["hoverAt", signMiddle("Windhill")],
  wait(400),
  ["tapAt", signMiddle("Windhill")],
  wait(1_500),
  shot("windhill"),
];

/** The first tile of the `n`th thing lying in the land (`worksDeposits`, kept as `window.__dep`), brought into view: where it is on the screen. */
const depositTile = (n: number): string =>
  `(() => { const t = Object.values(window.__dep)[${n}]?.[0]; if (!t) throw Error("no deposit ${n}"); return worksYardTileAt(t.x, t.y); })()`;

/**
 * Tester at home: a gatherer built with the mouse on each of three things lying in the land (the slot taken up, the tile
 * pressed, the slot put down), and a picture over each, the gatherer at work in the hat of what he gathers.
 */
const hatsPlan: Plan = (_w, shot) => [
  pressExactly("Back to work"),
  does("worksTownCard(-1)"),
  wait(300),
  does("JSON.stringify(Object.keys((window.__dep = worksDeposits(1))))"),
  ...[0, 1, 2].flatMap((n): Step[] => [
    does(depositTile(n)),
    wait(600),
    ["tapAt", slot("Gatherer")],
    wait(500),
    ["tapAt", depositTile(n)],
    wait(1_200),
    ["tapAt", slot("Gatherer")],
    wait(400),
  ]),
  wait(3_000),
  ...[0, 1, 2].flatMap((n): Step[] => [does(depositTile(n)), wait(1_500), shot(`gatherer-${n}`)]),
];

/** Tester at home, a tier 7 yard past the plan room: the mouse onto the Select slot and pressed, and the places for blueprints in the line. */
const placesPlan: Plan = (_w, shot) => [
  pressExactly("Back to work"),
  does("worksTownCard(-1)"),
  wait(300),
  ["hoverAt", slot("Select")],
  wait(300),
  ["tapAt", slot("Select")],
  wait(1_500),
  shot("places"),
];

/**
 * The large staged yard at home, with the mouse: Select taken up, dragged across the yard round the depot (many kinds of
 * piece), Remove pressed; then Select's line again: its hint, and what Undo would stand again, said short (`undo-where.ts`).
 */
const undoLongPlan: Plan = (w, shot) => {
  const [left, top, right, bottom] = w < 760 ? [60, 300, w - 60, 600] : [400, 240, w - 340, 620];
  return [
    pressExactly("Back to work"),
    does("worksTownCard(-1)"),
    wait(300),
    ["hoverAt", slot("Select")],
    wait(200),
    ["tapAt", slot("Select")],
    wait(800),
    ["down", left, top],
    ["move", Math.round((left + right) / 2), Math.round((top + bottom) / 2)],
    ["move", right, bottom],
    ["up", right, bottom],
    wait(1_000),
    shot("marked"),
    ["hoverAt", buttonAt("Remove")],
    wait(300),
    ["tapAt", buttonAt("Remove")],
    wait(1_500),
    ["hoverAt", "({ x: innerWidth / 2, y: innerHeight / 3 })"],
    wait(600),
    shot("undo-long"),
  ];
};

/** A tile the page keeps as `window.__s.<which>[0]`, brought to the middle of the view (clear of a phone's bars), and where it lies on the screen. */
const seamTile = (which: "seams" | "beds" | "forSale"): string =>
  `(() => { const t = window.__s.${which}[0]; return worksYardTileAt(t.x, t.y); })()`;

/**
 * Tester holding an outpost, built on with the mouse: close over its first seam and the plain bed beside, as a player
 * zooms in to build; a gatherer taken up and the mouse rested on the seam, then the bed (what the line says to each);
 * one built on each, and each one's card. A page from before seams were told (`BEFORE=1`) is pictured the same.
 */
const seamsPlan =
  (outpost: Site): Plan =>
  (_w, shot) => [
    // A free gate's card in the finder, the mouse rested on its sign: its seams now and with every plot cleared.
    does("worksFindOutpost()"),
    wait(5_000),
    ["hoverAt", "(window.__sign = worksPicking().signs[0])"],
    wait(1_200),
    shot("gate"),
    pressExactly("Back"),
    wait(2_500),
    does(`worksSeeSite(${outpost.id})`),
    wait(3_000),
    shot("outpost-card"),
    ["hoverAt", buttonAt("Build here")],
    wait(400),
    ["tapAt", buttonAt("Build here")],
    wait(7_000),
    does("JSON.stringify((window.__s = worksSeams(1)))"),
    does("worksCloseTo(window.__s.seams[0].x, window.__s.seams[0].y)"),
    wait(4_000),
    shot("seams"),
    // The outpost's card put away, as a player does before building: on a phone it covers the dock.
    CLOSE_CARD,
    wait(800),
    ["tapAt", slot("Gatherer")],
    wait(600),
    ["hoverAt", seamTile("seams")],
    wait(800),
    shot("aim-seam"),
    ["hoverAt", seamTile("beds")],
    wait(800),
    shot("aim-bed"),
    ["tapAt", seamTile("beds")],
    wait(1_200),
    ["tapAt", seamTile("seams")],
    wait(1_200),
    ["tapAt", slot("Gatherer")],
    wait(800),
    ["tapAt", seamTile("seams")],
    wait(1_500),
    shot("card-seam"),
    ["tapAt", seamTile("beds")],
    wait(1_500),
    shot("card-bed"),
    // A plot for sale that holds seams: its card, from a seam tile on it.
    ["tapAt", seamTile("forSale")],
    wait(1_500),
    shot("plot-for-sale"),
  ];

/**
 * Tester holding an outpost: a crate built at home with the mouse (its slot, then a free tile), when Undo's button names
 * what it would undo; then the outpost's Build here pressed, when it names that and where.
 */
const undoPlan =
  (outpost: Site): Plan =>
  (_w, shot) => [
    does("JSON.stringify((window.__ft = worksFreeTiles(1)))"),
    ["tapAt", slot("Crate")],
    wait(600),
    ["tapAt", "worksYardTileAt(window.__ft[0].x, window.__ft[0].y)"],
    wait(1_500),
    ["tapAt", slot("Crate")],
    wait(800),
    shot("undo-home"),
    does(`worksSeeSite(${outpost.id})`),
    wait(3_000),
    ["hoverAt", buttonAt("Build here")],
    wait(400),
    ["tapAt", buttonAt("Build here")],
    wait(7_000),
    shot("undo-outpost"),
  ];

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

async function shoot(
  site: string,
  name: string,
  plan: Plan,
  setUp: (base: string) => Promise<void>,
  browser = only,
): Promise<void> {
  const { base, stop } = await serve(repo, site, PAGE, ["--crowd", "31"], true);
  try {
    await setUp(base);
    const signIn = `${base}/sign-in?return_to=${encodeURIComponent(base + PAGE)}`;
    const actions = () => WIDTHS.flatMap(([w, h, r]) => steps(plan, w, h, r));
    if (browser !== "firefox") {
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
    if (browser !== "chromium") {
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

/** Drive the dock tour without keeping pictures or printing any page contents. */
async function provePreview(revision: string) {
  const started = Date.now();
  const preview = Bun.spawn(["./leaf", "preview", revision, "--outposts"], {
    cwd: repo,
    stdout: "pipe",
    stderr: "inherit",
  });
  try {
    const link = await preview.stdout.getReader().read();
    const [sha, url] = new TextDecoder().decode(link.value).split(" ");
    if (!url?.startsWith("http://127.0.0.1:")) throw new Error("No private sign-in link");
    console.log(sha, "link ready in", (Date.now() - started) / 1000, "s");

    const carts = process.env["PREVIEW_CARTS"] === "1";
    const plan = docking(() => carts);
    const checks: Record<string, string> = {
      gate: `(() => {
        document.addEventListener("click", () => { window.__take = Date.now() }, {once: true, capture: true});
        return "gate";
      })()`,
      "route-card": String.raw`(async () => {
        const body = await (await fetch("/v1/game/world")).json();
        if (!body.placed || !Number.isInteger(body.mine) || body.my_outposts.outposts.length !== 1) return "no-claim";
        const text = document.body.innerText;
        if (!/Sends to\s*Home/i.test(text)) return "no-route";
        if (!/Carts\s*[1-9]/i.test(text)) return "no-carts";
        return "joined-home-" + window.__take;
      })()`,
      "carts-on-road": `worksCarts().drawn > 0 ? "carts-drawn" : "no-carts"`,
    };
    const actions = [
      ["size", 3379, 1275, 1],
      ["eval", READY],
      wait(3_000),
      ...plan(3379, (name) => ["eval", checks[name] ?? JSON.stringify(name)]),
    ];
    const file = join(scratch, "preview.json");
    writeFileSync(file, JSON.stringify(actions));
    const child = Bun.spawn([process.execPath, join(repo, "packages/kit/tools/drive.ts"), url, scratch, file], {
      env: { ...process.env, DRIVE_PORT: String(freePort()), DRIVE_PACED: "1" },
      stdout: "pipe",
      stderr: "ignore",
    });
    const output = await new Response(child.stdout).text();
    const clicked = output.match(/"joined-home-(\d+)"/)?.[1];
    if ((await child.exited) !== 0 || !clicked) {
      const last = output
        .match(/"(?:ready|gate|outpost-built|home-docks|dock-card|send-home|joined|no-claim|no-route|no-carts)"/g)
        ?.at(-1);
      throw new Error("No verified route. Last step " + (last ?? "sign in"));
    }
    console.log(
      "First click in",
      (Number(clicked) - started) / 1000,
      "s. Took a gate and joined a loading dock to Home with carts.",
    );
    if (carts) {
      if (!output.includes('"carts-drawn"')) throw new Error("No carts visible on the road");
      console.log("Verified carts drawn on the map.");
    }
  } finally {
    preview.kill("SIGINT");
    await preview.exited;
  }
}

mkdirSync(scratch, { recursive: true });
if (outArg === "--preview") {
  await provePreview(only || "HEAD");
  process.exit(0);
}
// Pages built elsewhere (`SITE`, another revision's, for a before), or this checkout's.
const site = process.env.SITE ?? join(scratch, "site");
if (process.env.SITE === undefined) {
  console.log("build the pages");
  const built = Bun.spawnSync(["bun", "packages/kit/tools/build-pages.ts", site], {
    cwd: repo,
    stdout: "pipe",
    stderr: "pipe",
  });
  if (built.exitCode !== 0) throw new Error(built.stderr.toString().slice(-3000));
}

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
if (stagings.has("docks")) {
  // The chosen tiles live in localStorage. Each browser needs its own first
  // build and server. Later widths in that browser reuse the resulting yard.
  for (const browser of only ? [only] : ["chromium", "firefox"]) {
    await shoot(
      site,
      "docks",
      docking((w) => w >= 1_000 && process.env["SKIP_CART_WAIT"] !== "1"),
      async (base) => {
        await stage(base, "works", [{ text: F.encode(BIG_YARD) }]);
        await takeHome(base, undefined, BIG_YARD);
        await stage(base, "town", [{ coins: 1_000_000 }]);
      },
      browser,
    );
  }
}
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
if (stagings.has("undo"))
  await shoot(site, "undo", undoPlan(held), async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
    await stage(base, "town", [{ coins: 1_000_000 }]);
    const said = await stage(base, "world", [{ outpost: held.id, price: FIRST }]);
    if (!isRecord(said) || said.is !== "done") throw new Error(`no outpost taken: ${JSON.stringify(said)}`);
  });
if (stagings.has("signed"))
  await shoot(site, "signed", signedPlan(held), async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
    await stage(base, "town", [{ coins: 1_000_000 }]);
    const said = await stage(base, "world", [{ outpost: held.id, price: FIRST }]);
    if (!isRecord(said) || said.is !== "done") throw new Error(`no outpost taken: ${JSON.stringify(said)}`);
  });
if (stagings.has("seams"))
  await shoot(site, "seams", seamsPlan(held), async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
    await stage(base, "town", [{ coins: 1_000_000 }]);
    const said = await stage(base, "world", [{ outpost: held.id, price: FIRST }]);
    if (!isRecord(said) || said.is !== "done") throw new Error(`no outpost taken: ${JSON.stringify(said)}`);
  });
if (stagings.has("pay")) {
  const saltby = world.towns.find((t) => t.name === "Saltby")?.square;
  if (saltby === undefined) throw new Error("no Saltby on the map");
  await shoot(site, "pay", payPlan({ x: saltby.x + saltby.w / 2, y: saltby.y + saltby.h / 2 }), async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
    await stage(base, "town", [{ coins: 1_000_000 }]);
    for (const other of OTHERS.slice(0, 4)) {
      await stage(base, "works", [{ text: F.encode(OTHER_YARD) }], other.name);
      await takeHome(base, other.name);
    }
    const said = await stage(base, "orders", []);
    if (!isRecord(said) || typeof said.saltby !== "number") throw new Error(`no order: ${JSON.stringify(said)}`);
  });
}
if (stagings.has("wayhome"))
  await shoot(site, "wayhome", wayHomePlan(held), async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
    await stage(base, "town", [{ coins: 1_000_000 }]);
    const said = await stage(base, "world", [{ outpost: held.id, price: FIRST }]);
    if (!isRecord(said) || said.is !== "done") throw new Error(`no outpost taken: ${JSON.stringify(said)}`);
  });
if (stagings.has("clearhow"))
  await shoot(site, "clearhow", clearHowPlan(held), async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
    await stage(base, "town", [{ coins: 1_000_000 }]);
    const said = await stage(base, "world", [{ outpost: held.id, price: FIRST }]);
    if (!isRecord(said) || said.is !== "done") throw new Error(`no outpost taken: ${JSON.stringify(said)}`);
  });
if (stagings.has("corner"))
  await shoot(site, "corner", cornerPlan, async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
    await stage(base, "town", [{ coins: 1_000_000 }]);
  });
if (stagings.has("route")) {
  const saltby = world.towns.find((t) => t.name === "Saltby")?.square;
  if (saltby === undefined) throw new Error("no Saltby on the map");
  await shoot(site, "route", routePlan({ x: saltby.x + saltby.w / 2, y: saltby.y + saltby.h / 2 }), async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
    await stage(base, "town", [{ coins: 1_000_000 }]);
    for (const other of OTHERS.slice(0, 4)) {
      await stage(base, "works", [{ text: F.encode(OTHER_YARD) }], other.name);
      await takeHome(base, other.name);
    }
    const said = await stage(base, "orders", []);
    if (!isRecord(said) || typeof said.saltby !== "number") throw new Error(`no order: ${JSON.stringify(said)}`);
  });
}
if (stagings.has("taken"))
  await shoot(site, "taken", takenPlan, async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
    await stage(base, "town", [{ coins: 1_000_000 }]);
  });
if (stagings.has("signs"))
  await shoot(site, "signs", signsPlan, async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
  });
if (stagings.has("hats"))
  await shoot(site, "hats", hatsPlan, async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
    await stage(base, "town", [{ coins: 1_000_000 }]);
  });
if (stagings.has("places"))
  await shoot(site, "places", placesPlan, async (base) => {
    await stage(base, "works", [{ text: TESTER }]);
    await takeHome(base);
  });
if (stagings.has("undolong"))
  await shoot(site, "undolong", undoLongPlan, async (base) => {
    const big = staged("large");
    await stage(base, "works", [{ text: F.encode(big) }]);
    await takeHome(base, undefined, big);
  });
if (stagings.has("holding"))
  await shoot(site, "holding", holding(near, held), async (base) => {
    const yard = F.create({ tier: 5, seed: 3 });
    await stage(base, "works", [{ text: F.encode(yard) }]);
    await takeHome(base, undefined, yard);
    await stage(base, "town", [{ coins: 1_000_000 }]);
    const said = await stage(base, "world", [{ outpost: held.id, price: FIRST }]);
    if (!isRecord(said) || said.is !== "done") throw new Error(`no outpost taken: ${JSON.stringify(said)}`);
  });
console.log(`pictures in ${out}`);
