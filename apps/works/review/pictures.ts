/** A named picture uses the same page, fixtures and browser steps as the longer review tours.
 * The leaf command supplies a temporary copy of the revision and collects native pairs. */
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { postGoods } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { crowdName } from "@sequoia-leaf/factory/test/crowd.ts";
import { forget, learn, needsFirst, supplied } from "@sequoia-leaf/factory/test/goals.ts";
import { near, tileNear } from "@sequoia-leaf/factory/test/near.ts";
import { smelterBanks } from "@sequoia-leaf/factory/test/smelteryard.ts";
import { fillHand, must, staged } from "@sequoia-leaf/factory/test/yards.ts";
import { CONTROLS } from "@sequoia-leaf/kit/keys.ts";
import { CAPITAL_NAME, readWorld } from "@sequoia-leaf/world";

import { squaresOf } from "../src/country/squares.ts";
import { freeGates } from "../src/outposts/gates.ts";
import { cardSamples } from "./card-room.ts";
import { chargeYard } from "./charge.ts";
import { oneBeltShort, sideOrders } from "./commissions.ts";
import { boxes, goodsYard } from "./goods.ts";
import { growerLine } from "./grower.ts";
import { heatYard } from "./heat.ts";
import { joinedYard } from "./joined.ts";
import { linkFit } from "./link-fit.ts";
import { makingThings } from "./makers.ts";
import { olderHoist, orbitalYard } from "./orbit.ts";
import { powerYard } from "./power.ts";
import { backedUpCrate, cartStopLine, joinerYard, routesYard } from "./routing.ts";
import { shootFirefox } from "./shot-firefox.ts";
import { servePage, type Step } from "./shots.ts";
import { beforeTenth, freePort, placeHome, serve, stage, stageThanks } from "./stage.ts";
import { banks } from "./stalls.ts";
import { cardRoom, textFit } from "./text-fit.ts";
import { layTunnel } from "./tunnel.ts";

type Size = readonly [number, number, number];
type Page = "inns" | "factory" | "clock" | "shares" | "tour" | "works";
interface Scene {
  readonly page: Page;
  readonly frame?: "#hand" | "#panel";
  readonly commission?: { readonly goal: F.Goal; readonly notice: boolean; readonly detail: boolean };
  readonly lesson?: { readonly dx: number; readonly dy: number; readonly good?: F.Item; readonly step?: boolean };
  readonly piece?:
    | "boiler"
    | "sorter"
    | "launchpad"
    | "leapfrog"
    | "crate"
    | "splitter"
    | "mill"
    | "loading"
    | "cartdock"
    | "house"
    | "unpacker";
  readonly stage?:
    | "first"
    | "bench"
    | "small"
    | "banks"
    | "routing"
    | "joiner"
    | "charge"
    | "heat"
    | "power"
    | "goods"
    | "makers"
    | "joined"
    | "short"
    | "depot"
    | "mid"
    | "input"
    | "hall"
    | "orders"
    | "study"
    | "free"
    | "holding";
  readonly open: (phone: boolean, site: number) => string;
  readonly visible: string;
}

const card = ".k-info.pinned";
const canvas = "body > canvas:not(#words)";
const yardAt = (tile: number): string => `
  works.close(); works.pick(null);
  works.hold(true, 0, 359.25);
  const step = worksRests().findIndex(n => Math.abs(n * devicePixelRatio - ${tile}) < 0.001);
  if (step < 0) throw Error("No ${tile}-pixel yard step");
  works.zoom(-100);
  works.zoom(step);
  works.look(...works.state().land.depot);
`;
const hallScene: Scene = {
  page: "works",
  stage: "orders",
  open: (_, site) => (hasCity ? "" : `worksTownCard(${site})`),
  visible: canvas,
};
const factoryRoom = (view: "shell" | "floor" | "wall" | "revisions" | "return" | "rates"): Scene => ({
  page: "factory",
  open: (phone) =>
    "if(factory.mill){await factory.mill(" +
    JSON.stringify(view) +
    "," +
    phone +
    ");}else{" +
    scenes.interior?.open(phone, 0) +
    "}",
  visible: canvas,
});
const machine = (name: string, open: boolean): Scene => ({
  page: "clock",
  open: (phone) => `clock.stage({slots:6}); clock.card("${name}",${phone}); ${open ? "clock.open()" : ""}`,
  visible: open ? ".clk-slide" : card,
});

const breaker: Scene = {
  page: "tour",
  stage: "input",
  open: () => `
    works.close();
    works.pick(null);
    const {x, y} = works.where("breaker")[0];
    works.zoom(8);
    works.zoom(-2);
    works.look(x + 1, y + 2);
  `,
  visible: canvas,
};

const landing: Scene = {
  page: "tour",
  open: () => `
    works.close();
    works.pick(null);
    const {x,y} = works.where("leapfrog")[0];
    works.zoom(8);
    works.zoom(-2);
    works.look(x+1,y);
  `,
  visible: canvas,
};

const openDepot = () =>
  "works.close(); works.pick(null); works.zoom(8); works.zoom(-2); works.look(...works.state().land.depot);";

/** Six stops on the first line of the lesson yard. Follow a good from its producer. */
const lesson = (dx: number, dy: number, good?: F.Item, step = false): Scene => ({
  page: "tour",
  stage: "small",
  lesson: { dx, dy, step, ...(good === undefined ? {} : { good }) },
  open: () => `
    works.close(); works.pick(null); works.taught(["planks", "pylon", "bench"]);
    works.zoom(8); works.zoom(-2);
    const [x,y] = works.state().land.depot;
    works.look(x+${dx},y+${dy});
  `,
  visible: canvas,
});

function goodScene(name: keyof typeof boxes): Scene {
  const [dx, dy] = boxes[name];
  return { ...lesson(dx, dy, F.item(name)), stage: "goods" };
}

/** A wide screen can be a touch screen too. Show the same strip either side of Build. */
function beltByTouch(built: boolean, grades = false): Scene {
  return {
    page: "tour",
    stage: grades ? "study" : "small",
    frame: "#hand",
    open: () =>
      openDepot() +
      `
      works.finger(true);
      const [x,y] = works.state().land.depot;
      if (works.where("belt").some(b => b.x === x-2 && b.y === y)) works.remove(x-2,y);
      works.pick("belt",0);
      works.tap(x-2,y);
      ${built ? 'document.querySelector("#hand .aim").click();' : ""}
    `,
    visible: built ? "#hand .end:not(:has(.aim))" : "#hand .aim",
  };
}

function commission(id: string, book: "tier" | "orders" | "notices" = "tier", detail = true): Scene {
  return {
    page: "tour",
    ...(!detail ? { frame: "#panel" as const } : {}),
    commission: { goal: F.goal(id), notice: book === "notices", detail },
    open: () => `works.close(); works.open("${book}");`,
    visible: `#panel [data-goal=${id}] .gh-what`,
  };
}

const picturePiece = (kind: string) =>
  name === "carts"
    ? "window.stoneDock"
    : name === "cartdock"
      ? "window.drop"
      : `works.where('${name === "pad-belt" ? "belt" : kind}')[0]`;

const pieceScene = (kind: NonNullable<Scene["piece"]>): Scene => ({
  piece: kind,
  page: "tour",
  open: (phone) => `
      works.close();
      works.pick(null);
      const {x,y} = ${picturePiece(kind)};
      works.zoom(8);
      works.zoom(-2);
      works.look(${kind === "splitter" && !phone ? "x+3,y-1" : kind === "leapfrog" ? "x+0.5,y" : "x,y"});
    `,
  visible: canvas,
});

const project: Scene = {
  page: "tour",
  open: () => `works.close();works.open("${hasOrbit ? "orbit" : "tier"}");`,
  visible: "#panel:not([hidden])",
};
const platform: Scene = {
  page: "tour",
  open: () =>
    hasOrbit
      ? 'works.close();works.open("orbit"); [...document.querySelectorAll(".orbit-plan button")].find(b=>b.innerText.includes("Build on")).click();'
      : openDepot(),
  visible: canvas,
};

const research: Scene = {
  page: "works",
  stage: "study",
  open: () => `dispatchEvent(new KeyboardEvent("keydown", { code: "KeyL", key: "l", bubbles: true }))`,
  visible: ".k-card.lit.goal, .study-page .study-step",
};

const recipe: Scene = {
  page: "tour",
  stage: "study",
  open: () => 'works.close(); works.open("research"); document.querySelector(".study-switch")?.click();',
  visible: "[data-research=brassfolio] .gl-what",
};

// Add a card here. Its page is built once on each side and stays open across all widths.
const beltInHand: Scene = {
  page: "tour",
  stage: "bench",
  open: () => `
      works.close();
      const {x,y} = works.where("bench")[0];
      works.zoom(8);
      works.zoom(-3);
      works.look(x-1,y);
      works.pick("belt",0);
    `,
  visible: canvas,
};

// A clearing under a tall purse and the named yard's power. Centre its
// sign in the remaining space, where keeping clear used to halve a sheet.
const phonePlot: Scene = {
  page: "tour",
  stage: "holding",
  open: () => `
    works.close(); works.pick(null);
    works.zoom(8); works.zoom(-2);
    works.seePlot("n-workings", true);
    works.close();
    document.querySelector('#track button[aria-expanded=true]')?.click();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const [x,y] = works.state().land.depot;
    const post = works.seePlot("n-workings");
    const depot = works.page(x,y);
    const step = works.page(x+1,y).x - depot.x;
    const top = document.querySelector("#top").getBoundingClientRect().bottom;
    const floor = document.querySelector("#hand").getBoundingClientRect().top;
    const aim = (top+floor)/2 + 4;
    const distance = p => Math.hypot(p.x-innerWidth/2,p.y-aim);
    window.board = () => worksSaleSigns().map(s=>worksScreenAt(s.x,s.y)).sort((a,b)=>distance(a)-distance(b))[0];
    works.look(x + (post.x-depot.x)/step, y + (post.y-depot.y+post.y-aim)/step - .625);
  `,
  visible: canvas,
};

const landBook: Scene = {
  page: "tour",
  open: () => "works.close();",
  visible: "#books .bad:not([hidden]), #more-books",
};

const roadViews = new Map([
  ["wharf", "Saltby"],
  ["stone-yard", "Stonebridge"],
  ["windmill", "Windhill"],
  ["sawmill", "Birchley"],
  ["granary", "Cornton"],
  ["bakehouse", "Wheatley"],
  ["green", CAPITAL_NAME],
]);
const officeScene: Scene = {
  page: "tour",
  stage: "depot",
  open: () => 'history.replaceState(null,"","?interiors");' + openDepot(),
  visible: canvas,
};
/** `old-glasshouse` is the overgrown find, opened but not repaired, with the hidden room west of the office. */
const OFFICE_WINGS = [
  "archive",
  "glasshouse",
  "old-glasshouse",
  "kitchen",
  "studio",
  "lounge",
  "empty",
  "corridor",
  "bedroom",
  "quarters",
  "lab",
  "armoury",
  "observatory",
] as const;

const outer = new Map([
  ["country-town", { region: 1, zoom: 8 }],
  ["country-woods", { region: 2, zoom: 8 }],
  ["town-lane", { region: 1, zoom: 30 }],
]);
async function outerRegion(region: number) {
  const dir = process.env["LEAF_REVIEW_REGIONS"] ?? join(to, "regions");
  const path = join(dir, String(region), "world.json");
  if (!(await Bun.file(path).exists())) {
    const make = Bun.spawn(["bun", "packages/world/tools/grow.ts", String(region), dir], {
      cwd: repo,
      stdout: "ignore",
      stderr: "inherit",
    });
    if ((await make.exited) !== 0) throw Error("Could not grow the region for this picture");
  }
  return ["--regions", dir + ":" + region];
}
const outerTown = (region: number, zoom: number): Scene => ({
  page: "tour",
  stage: "orders",
  open: (phone) => `works.close();
    const response=await fetch("/v1/game/world/regions/${region}/world.json");
    const {square:q}=(await response.json()).towns[0];
    const stops = worksRests();
    works.zoom(50);works.zoom(stops.findLastIndex(x=>x<=${phone ? zoom / 2 : zoom})-stops.length+1);
    worksCountryAt(q.x+q.w/2,q.y+q.h/2);`,
  visible: canvas,
});
const countryView = (x: number, y: number, desktop: number, mobile = desktop): Scene => ({
  page: "tour",
  stage: "orders",
  open: (phone) => `works.close();
    const stops = worksRests();
    works.zoom(50); works.zoom(stops.findLastIndex(x=>x<=${phone ? mobile : desktop}) - stops.length + 1);
    worksCountryAt(${x},${y});`,
  visible: canvas,
});
/** The joined buildings beside Mills apart (`joined.ts`), a tile `tile` pixels wide, looking at a place from the depot. */
const joinedView = (dx: number, dy: number, tile: number, phoneDx = dx, phoneDy = dy): Scene => ({
  page: "tour",
  stage: "joined",
  open: (phone) => `works.close(); works.pick(null);
    const stops = worksRests();
    works.zoom(50); works.zoom(stops.findLastIndex(x=>x<=${tile})-stops.length+1);
    const [x,y] = works.state().land.depot;
    works.look(x+${phone ? phoneDx : dx},y+${phone ? phoneDy : dy});`,
  visible: canvas,
});
const scenes: Record<string, Scene> = {
  "shop-floors": { page: "inns", open: () => "", visible: "#shop-floors" },
  ...Object.fromEntries([...outer].map(([n, { region, zoom }]) => [n, outerTown(region, zoom)])),
  "island-bridge": countryView(1104.5, 1648.5, 24, 12),
  "open-road": countryView(1887, 1680, 50, 36),
  "crop-edge": countryView(1978.5, 1732.5, 56, 32),
  "river-bend": countryView(1317, 2232, 24),
  "guild-approach": countryView(2014, 1824, 22, 7),
  "green-stalls": countryView(2007.25, 1818.25, 64, 30),
  "hall-approach": countryView(2016, 1812, 34, 14),
  "saltby-road": countryView(2168, 2640, 9, 6),
  ...Object.fromEntries(
    [...roadViews.keys()].map((k) => [
      k,
      { page: "tour", stage: "orders", open: () => "", visible: canvas } satisfies Scene,
    ]),
  ),
  "powerhouse-cold": { ...lesson(-5, -3), stage: "power" },
  "powerhouse-lit": { ...lesson(3, -3), stage: "power" },
  "charger-empty": { ...lesson(-4, 0), stage: "charge" },
  "charger-held": { ...lesson(3, -3), stage: "charge" },
  "charger-working": { ...lesson(2, 3), stage: "charge" },
  "generator-cold": { ...lesson(0, -3), stage: "heat" },
  "generator-lit": { ...lesson(4, 2), stage: "heat" },
  "generator-pair": { ...lesson(-4, 2), stage: "heat" },
  "reactor-cold": { ...lesson(-4, 0), stage: "heat" },
  "reactor-lit": { ...lesson(4, 0), stage: "heat" },
  "reactor-blocked": { ...lesson(0, -5), stage: "heat" },
  "reactor-edge": { ...lesson(-4, -4), stage: "heat" },
  "boiler-cold": { ...lesson(-3, 3), stage: "power" },
  "boiler-lit": { ...lesson(4, 1), stage: "power" },
  pylon: { ...lesson(-6, 0), stage: "power" },
  "pylon-dark": { ...lesson(17, 4), stage: "power" },
  wheel: { ...lesson(11, -5), stage: "power" },
  "wheel-dark": { ...lesson(12, 2), stage: "power" },
  "joiner-lines": { ...lesson(-3, 0), stage: "joiner" },
  joined: joinedView(-16, -2, 40, -24, -5),
  "joined-near": joinedView(-24, -5, 96, -24, -5),
  "cart-stop": { ...lesson(-3, -3), stage: "routing" },
  "dock-queue": { ...lesson(-2, 0), stage: "routing" },
  "grower-line": { ...lesson(3, -2), stage: "routing" },
  "splitter-lines": { ...lesson(-3, 0), stage: "routing" },
  "sorter-lines": { ...lesson(-3, 2), stage: "routing" },
  "tunnel-in": { ...lesson(-5, -3), stage: "routing" },
  "tunnel-out": { ...lesson(-2, -3), stage: "routing" },
  "goods-gear": goodScene("gear"),
  "goods-hull": goodScene("hull"),
  "goods-brass": goodScene("brass"),
  "goods-pitch": goodScene("pitch"),
  "goods-load": goodScene("deadfall20"),
  "goods-cell": goodScene("charged3"),
  "side-orders": {
    page: "tour",
    frame: "#panel",
    open: () =>
      'works.close(); works.open("orders"); document.querySelector("#panel [data-order]")?.scrollIntoView({block:"start"});',
    visible: "#panel [data-order]",
  },
  "commission-first": commission("banners"),
  "commission-ready": commission("banners"),
  "commission-waiting": commission("lanterns"),
  "commission-launch": commission("launch"),
  "commission-orders": commission("banners", "orders", false),
  "commission-paid": commission("hall", "notices"),
  "commission-receipt": commission("hall", "notices", false),
  "commission-next": commission("banners", "notices", false),
  "bench-tools": { ...lesson(-3, 0), stage: "makers" },
  "workshop-lanterns": { ...lesson(3, 0), stage: "makers" },
  "lesson-gatherer": lesson(-5, -3),
  "lesson-deadfall": lesson(-5, -3, F.item("deadfall")),
  "lesson-step": lesson(-5, -3, F.item("deadfall"), true),
  "lesson-mill": lesson(-4, -3),
  "lesson-plank": lesson(-4, -3, F.item("plank")),
  "lesson-belt": lesson(-3, -3),
  "lesson-depot": lesson(0, 0),
  "smelter-jam": { ...lesson(-4, 0), stage: "banks" },
  "smelter-feed": { ...lesson(2, 0), stage: "banks" },
  "slag-belt": { ...lesson(-2, 0), stage: "banks" },
  "assembler-outlet": { ...lesson(-1, -5), stage: "banks" },
  keel: project,
  relay: project,
  berth: project,
  deck: platform,
  landing,
  "top-yards": {
    page: "tour",
    open: () => 'works.close(); works.open("board");',
    visible: ".board-row .member",
  },
  "phone-plot": phonePlot,
  "phone-yard": phonePlot,
  "phone-drawer": phonePlot,
  "sale-sign": {
    page: "tour",
    open: (phone) => `
      works.close(); works.pick(null);
      works.zoom(8); works.zoom(-2);
      const [x,y] = works.state().land.depot;
      works.look(x,y);
      const sign = worksSaleSigns()[0];
      const p = worksScreenAt(sign.x, sign.y);
      const mid = works.page(x,y);
      const step = works.page(x+1,y).x - mid.x;
      // The board was in the bottom quarter. On a short phone stop just
      // above the tools so the tap still lands on the sign.
      const by = ${phone} ? Math.min(innerHeight/4, document.querySelector("#hand").getBoundingClientRect().top - mid.y - 32) : 0;
      works.look(x + (p.x-mid.x)/step, y + (p.y-mid.y-by)/step);
      window.board = () => worksScreenAt(sign.x,sign.y);
    `,
    visible: canvas,
  },
  "save-place": {
    page: "tour",
    open: () => `
      works.close(); works.pick(null);
      const {x,y} = works.where("leapfrog")[0];
      works.zoom(8); works.zoom(-2); works.look(x,y);
      works.pick("select");
    `,
    visible: "#hand .places",
  },
  "plot-stream": landBook,
  "plot-mixed": landBook,
  room: {
    page: "tour",
    open: () => `
      works.close(); works.pick(null);
      const [dx,dy] = works.state().land.depot;
      if (${hasHistory} && !works.where("belt").length && !works.build("belt",dx-3,dy))
        throw Error("Could not place a belt for Undo");
      const {x,y} = works.forSale();
      works.look(x,y);
      await new Promise(r=>setTimeout(r,400));
      works.card(x,y);
    `,
    visible: card,
  },
  land: landBook,
  clearing: {
    page: "tour",
    open: () => 'works.close(); works.open("orders"); document.querySelector(".clearing")?.scrollIntoView();',
    visible: ".clearing .gl-row",
  },
  notices: { page: "works", stage: "free", open: () => "", visible: canvas },
  fika: { page: "works", stage: "free", open: () => "", visible: "#cat" },
  "fika-idle": {
    page: "tour",
    open: () => `
      const cat = document.querySelector("#cat");
      cat.click(); cat.click();
      works.card(...works.state().land.depot);
      works.pick("remove");
    `,
    visible: "#hand.building",
  },
  "outpost-fika": { page: "works", stage: "free", open: () => "", visible: "#cat" },
  "first-pole": { page: "works", stage: "short", open: () => "", visible: "#track .go" },
  "first-home": { page: "works", stage: "first", open: () => "", visible: ".c-dock button" },
  "bench-lesson": {
    page: "tour",
    stage: "small",
    open: () => `
      works.close();
      works.pick(null);
      works.zoom(8);
      works.look(...works.state().land.depot);
      works.taught([]);
    `,
    visible: canvas,
  },
  "belt-turn": beltInHand,
  history: beltInHand,
  depot: { page: "tour", stage: "depot", open: openDepot, visible: canvas },
  "depot-card": { page: "tour", stage: "depot", open: openDepot, visible: canvas },
  headquarters: {
    page: "tour",
    stage: "depot",
    // Older builds need the preview address for pictures inside the office.
    open: () => 'history.replaceState(null,"","?interiors");' + openDepot(),
    visible: canvas,
  },
  // A tier 7 office with a furnished Study through its east door: the rooms the interiors are judged by.
  office: officeScene,
  // Each other plan, furnished, east of a plain office, the whole floor framed.
  ...Object.fromEntries(OFFICE_WINGS.map((kind) => [`office-${kind}`, officeScene])),
  drawing: { page: "tour", stage: "depot", open: openDepot, visible: canvas },
  bench: {
    page: "tour",
    stage: "bench",
    open: () => `
      works.close();
      works.pick(null);
      const {x,y} = works.where("bench")[0];
      works.act({do:"turn",x,y,dir:0});
      works.zoom(8);
      works.zoom(-2);
      works.look(x, y);
    `,
    visible: canvas,
  },
  rates: {
    page: "tour",
    stage: "bench",
    open: () => `
      works.close();
      works.pick(null);
      works.taught(["board","tier","starved","short"]);
      const {x,y} = works.where("bench")[0];
      works.zoom(8);
      works.zoom(-3);
      works.look(x, y);
    `,
    visible: canvas,
  },
  "factory-rates": factoryRoom("rates"),
  "factory-stop": {
    ...factoryRoom("rates"),
    open: (phone) => `await factory.mill("rates",${phone},true);`,
  },
  "factory-floor": factoryRoom("floor"),
  "factory-shell": factoryRoom("shell"),
  "factory-remove": {
    ...factoryRoom("shell"),
    open: (phone) =>
      `await factory.mill("shell",${phone}); document.querySelector(".k-info.pinned .remove-piece").click();`,
  },
  "factory-wall": factoryRoom("wall"),
  "factory-revisions": factoryRoom("revisions"),
  "factory-return": factoryRoom("return"),
  interior: {
    page: "factory",
    open: (phone) => `document.querySelector(".workshop .ws-head > button")?.click();
      factory.card("coils",${phone});
      [...document.querySelectorAll(".k-info.pinned button")].find(b => b.innerText.trim()==="Step inside")?.click();`,
    visible: ".workshop, .k-info.pinned",
  },
  clock: machine("mill", true),
  mill: machine("mill", false),
  "mill-tap": pieceScene("mill"),
  "belt-aim": beltByTouch(false),
  "belt-built": beltByTouch(true),
  "belt-grades": beltByTouch(false, true),
  "belt-placed": beltByTouch(true, true),
  "mill-aim": {
    page: "tour",
    open: () => openDepot() + 'works.pick("mill",0);',
    visible: canvas,
  },
  boiler: machine("boiler", false),
  workshop: machine("workshop", false),
  gatherer: machine("gatherer", false),
  coal: pieceScene("boiler"),
  pad: pieceScene("launchpad"),
  "test-flights": pieceScene("launchpad"),
  "pad-belt": pieceScene("launchpad"),
  sorter: pieceScene("sorter"),
  "splitter-dock": pieceScene("splitter"),
  carts: { ...pieceScene("loading"), stage: "orders" },
  "outpost-house": { ...pieceScene("house"), stage: "holding" },
  cartdock: { ...pieceScene("cartdock"), stage: "holding" },
  unpacker: { ...pieceScene("unpacker"), stage: "holding" },
  crate: pieceScene("crate"),
  "crate-end": pieceScene("crate"),
  "crate-backup": pieceScene("crate"),
  arm: pieceScene("leapfrog"),
  "outpost-tier": { ...commission("kits", "tier", false), stage: "free" },
  "next-study": {
    page: "tour",
    open: () => 'works.close(); works.open("tier");',
    visible: ".goal:has([data-goal=townlight]) .gl-note",
  },
  "study-tier": {
    page: "tour",
    stage: "hall",
    open: () => 'works.close(); works.open("tier");',
    visible: ".goal:has([data-goal=lanterns]) .gl-end:has(.k-bar) .gl-n",
  },
  "study-line": { ...lesson(-10, 0), stage: "study" },
  "study-goods": {
    page: "tour",
    stage: "hall",
    open: () => `
      works.close();
      works.pick(null);
      const {x,y} = works.where("study")[0];
      works.zoom(8);
      works.zoom(-2);
      works.look(x, y);
    `,
    visible: canvas,
  },
  splitter: {
    page: "shares",
    open: (phone) => `shares.stage({locked:true}); shares.card(${phone})`,
    visible: ".ways",
  },
  shares: {
    page: "shares",
    open: (phone) => `shares.stage(); shares.card(${phone}); shares.open()`,
    visible: ".shr-blocked",
  },
  plans: {
    page: "tour",
    stage: "study",
    open: () => 'works.close(); works.open("research"); document.querySelector(".study-switch")?.click();',
    visible: "[data-research=planchest] .gl-what",
  },
  buyer: { page: "tour", stage: "hall", open: () => "", visible: "#letter .letter" },
  recipe,
  ingredient: recipe,
  yard: { page: "works", open: () => "", visible: canvas },
  input: breaker,
  "input-card": breaker,
  slag: breaker,
  home: { page: "works", stage: "mid", open: (_, site) => `worksSeeSite(${site})`, visible: ".c-dock" },
  offers: {
    page: "tour",
    stage: "hall",
    open: () => "works.sendTo()",
    visible: ".send-card, .c-towns, .c-status",
  },
  // Catch a group crossing behind the redwood and a nap on the bench at its foot.
  townsfolk: { page: "tour", stage: "orders", open: () => "works.hold(true, 0, 359.25)", visible: canvas },
  flowers: { page: "tour", stage: "orders", open: () => "works.hold(false)", visible: canvas },
  "send-to": {
    page: "tour",
    stage: "orders",
    open: (_, town) => `works.sendTo(); worksPickGate(${town})`,
    visible: ".c-picking .c-dock .c-goods",
  },
  "goods-buyer": { page: "works", stage: "orders", open: (_, site) => `worksTownCard(${site})`, visible: ".c-builds" },
  town: { page: "works", stage: "orders", open: (_, site) => `worksTownCard(${site})`, visible: ".c-dock" },
  "town-hall": hallScene,
  "thanks-sign": hallScene,
  "thanks-turn": hallScene,
  "thanks-long": hallScene,
  city: {
    page: "works",
    stage: "orders",
    open: (_, site) => (hasCity ? "" : `worksTownCard(${site})`),
    visible: canvas,
  },
  "waypost-drive": { page: "works", stage: "mid", open: () => "", visible: canvas },
  buggy: { page: "works", stage: "mid", open: () => "", visible: canvas },
  "buggy-kit": { page: "works", stage: "mid", open: () => "", visible: canvas },
  "city-market": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "field-rides": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "field-drawing": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "field-book": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "hall-loft": hallScene,
  "hall-model": hallScene,
  "inn-stairs": { page: "works", stage: "orders", open: () => "", visible: canvas },
  belfry: { page: "works", stage: "orders", open: () => "", visible: canvas },
  songbird: { page: "works", stage: "orders", open: () => "", visible: canvas },
  "city-trails": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "field-trails": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "field-hunt": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "field-volley": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "field-dodge": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "field-return": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "field-sketches": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "field-home": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "field-made": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "yard-gate": { page: "works", stage: "mid", open: (_, site) => `worksSeeSite(${site})`, visible: ".c-dock" },
  "city-streets": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "city-sign": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "city-inn": {
    page: "works",
    stage: "orders",
    open: (_, site) => (hasCity ? "" : `worksTownCard(${site})`),
    visible: canvas,
  },
  waypost: { page: "works", stage: "orders", open: () => "", visible: canvas },
  "country-route": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "country-miles": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "country-pin": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "city-map": {
    page: "works",
    stage: "orders",
    open: (_, site) => (hasCity ? "" : `worksTownCard(${site})`),
    visible: canvas,
  },
  square: { page: "works", stage: "orders", open: (_, site) => `worksTownCard(${site})`, visible: ".c-dock" },
  "letter-boxes": {
    page: "works",
    stage: "orders",
    open: () => 'document.querySelector("#corner .map-out").click()',
    visible: canvas,
  },
  keeper: { page: "works", stage: "orders", open: () => "", visible: canvas },
  kites: { page: "works", stage: "orders", open: () => "", visible: canvas },
  "trade-book": { page: "works", stage: "orders", open: () => "", visible: canvas },
  "yard-zoom": { page: "tour", stage: "banks", open: (phone) => yardAt(phone ? 15 : 14), visible: canvas },
  "map-plan": { page: "tour", stage: "study", open: () => yardAt(6), visible: canvas },
  "map-home": {
    page: "works",
    stage: "free",
    open: () => 'document.querySelector("#corner .map-out").click()',
    visible: "body.on-map .c-status",
  },
  map: { page: "works", stage: "free", open: () => "await worksFindOutpost()", visible: ".c-status" },
  "take-home": {
    page: "works",
    stage: "free",
    open: (_, site) => `await worksFindOutpost(); worksPickGate(${site})`,
    visible: ".c-dock",
  },
  gate: {
    page: "works",
    stage: "free",
    open: (_, site) => `await worksFindOutpost(); worksPickGate(${site})`,
    visible: ".c-dock",
  },
  "tenth-gate": {
    page: "works",
    stage: "free",
    open: (_, site) => `await worksFindOutpost(); worksPickGate(${site})`,
    visible: ".c-dock .c-buttons button",
  },
  callers: { page: "tour", stage: "holding", open: () => "", visible: canvas },
  outpost: { page: "tour", stage: "holding", open: (_, site) => `worksSeeSite(${site})`, visible: ".c-dock" },
  "outpost-refund": { page: "works", stage: "free", open: () => "", visible: canvas },
  research,
  projects: {
    page: "tour",
    open: () => 'works.close(); works.open("tier");',
    visible: ".goal:has([data-goal=crates])",
  },
  clerk: { ...research, visible: ".study-chart, [data-research=clerk], .study-ready" },
  "research-line": { ...research, visible: ".study-chart, .study-line .study-later" },
  "research-route": { ...research, visible: ".study-chart, [data-research=launchpad], .study-ready" },
  "research-road": { ...research, visible: ".study-chart, [data-research=launchpad], .study-ready" },
  "research-end": { ...research, visible: ".study-chart, [data-research=wirepad], .study-ready" },
  "research-clock": { ...research, visible: ".study-chart, .study-ready" },
  "research-glass": { ...research, visible: ".study-chart, .study-ready" },
  "research-keel": { ...research, visible: "#panel:not([hidden])" },
};

const repo = resolve(import.meta.dir, "../../..");
const [name = "", tree = "", to = "", sizes = "", browsers = "", preview] = process.argv.slice(2);
if (name === "--list") {
  console.log(Object.keys(scenes).join(" "));
  process.exit(0);
}
const band = name === "belfry" || name === "songbird" || name === "inn-stairs";
const tradeWork =
  (band || name === "keeper") &&
  (await Bun.file(join(tree, "packages/country/src/city/interactions/counters.ts")).exists());
const cityMarket = name === "city-market";
const fieldVisit = name.startsWith("field-");
const volley = name === "field-volley";
const canvasSpeech = await Bun.file(join(tree, "apps/works/src/city/speech.ts")).exists();
const hasBook =
  (fieldVisit || name === "yard-gate") && (await Bun.file(join(tree, "apps/works/src/city/fieldbook.ts")).exists());
const hasCounters = cityMarket && (await Bun.file(join(tree, "apps/works/src/art/country/workplaces.ts")).exists());
const atFork = name === "waypost" || name === "waypost-drive";
const buggy = name === "buggy" || name === "buggy-kit" || name === "waypost-drive";
const hasBuggy = buggy && (await Bun.file(join(tree, "apps/works/src/city/buggy.ts")).exists());
const signedFork = atFork && (await Bun.file(join(tree, "packages/country/src/city/interactions/forks.ts")).exists());
const bentRoads = atFork && (await Bun.file(join(tree, "packages/world/src/lanes.ts")).exists());
const marketVisit = name === "trade-book" || name === "keeper" || name === "kites";
const followingRoad = name === "country-route" || name === "country-miles";
const letterVisit = name === "thanks-sign" || name === "thanks-turn" || name === "thanks-long";
const loftVisit = name === "hall-loft" || name === "hall-model";
const hallVisit = name === "town-hall" || letterVisit || loftVisit;
const walkToHall = hallVisit && (await Bun.file(join(tree, "apps/works/src/city/reading.ts")).exists());
const cityVisit =
  walkToHall ||
  followingRoad ||
  marketVisit ||
  band ||
  name === "waypost" ||
  fieldVisit ||
  buggy ||
  cityMarket ||
  name === "city" ||
  name === "city-sign" ||
  name === "city-inn" ||
  name === "city-trails" ||
  name === "country-pin" ||
  name === "city-map" ||
  name === "city-streets";
const hasCity = cityVisit && (await Bun.file(join(tree, "apps/works/src/city/visit.ts")).exists());
const carryingPost = name === "letter-boxes";
const route = name === "research-route" || name === "research-road";
const scene = scenes[name];
if (!Object.hasOwn(scenes, name) || !scene) throw new Error("Unknown view");
const site = join(tree, "public");
const widths: Size[] = sizes.split(",").map((size) => {
  const [w, h, dpr] = size.split("x").map(Number);
  if (!w || !h || !dpr) throw new Error("Expected width, height and pixel ratio");
  return [w, h, dpr];
});
const entry = scene.page;
const standalone = entry === "inns" || entry === "factory" || entry === "clock" || entry === "shares";
const path = entry === "tour" ? "/play/works-tour/tour.html" : "/play/works/";

function build(): void {
  const cmd = entry === "tour" ? "apps/works/review/build-tour.ts" : "packages/kit/tools/build-pages.ts";
  const result = Bun.spawnSync([process.execPath, cmd, site], { cwd: tree, stderr: "inherit" });
  if (result.exitCode !== 0) throw new Error(`Could not build ${entry}`);
}

/** Salvage comes in beside the copper going out. Below it, aim another breaker at the same belt layout. */
function sideFeed(): F.Yard {
  const y = F.create({ tier: 7, seed: 3 });
  must(y, { do: "build", kind: "breaker", ...near(-5, -1), dir: 0 });
  // Start both pages with the same breaker from before the choice was available.
  y.ins[tileNear(-5, -1)] = 0;
  y.history = [];
  for (const row of [-1, 2]) {
    must(y, { do: "build", kind: "belt", ...near(-3, row + 1), dir: 2 });
    must(y, { do: "build", kind: "belt", ...near(-3, row), dir: 0 });
  }
  must(y, { do: "build", kind: "belt", ...near(-2, -1), dir: 0 });
  must(y, { do: "build", kind: "crate", ...near(-2, 0), dir: 2 });
  for (let i = 0; i < 80; i++) F.put(y.holders, F.holderOf(y, tileNear(-2, 0)), F.item("salvage"));
  return y;
}

/** A turn from bare ground towards a mill shortens the warning by a line. */
function blockedBench(): F.Yard {
  const y = F.create({ tier: name === "rates" ? 2 : 1, seed: 3 });
  must(y, { do: "build", kind: "bench", ...near(-3, 0), dir: 0 });
  must(y, { do: "build", kind: "mill", ...near(-3, 1), dir: 0 });
  if (name === "belt-turn") {
    must(y, { do: "build", kind: "belt", ...near(-5, 0), dir: 0 });
    must(y, { do: "build", kind: "belt", ...near(-4, 0), dir: 1 });
  }
  const h = F.holderOf(y, tileNear(-3, 0));
  for (let i = 0; i < 4; i++) {
    F.put(y.holders, h, F.item("plank"));
    F.put(y.holders, h, F.item("ingot"));
  }
  F.stepTo(y, 80);
  return y;
}

const benchTile = (dx: number) => `(() => {const {x,y}=works.where("bench")[0];return works.page(x+${dx},y)})()`;

const hasHistory =
  (name === "history" || name === "room") && (await Bun.file(join(tree, "apps/works/src/ui/history.ts")).exists());
const samples =
  name === "phone-plot" && (await Bun.file(join(tree, "apps/works/review/card-room.ts")).exists())
    ? Object.keys(cardSamples)
    : [];
const hasDrawer = await Bun.file(join(tree, "apps/works/src/ui/book-drawer.ts")).exists();
const historyButton = (way: string) => `document.querySelector('button[aria-label="${way}: Belt"]:enabled')`;
const historyAt = (way: string) =>
  `(() => {const r=${historyButton(way)}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`;
const looking = (way: string) =>
  until(`${historyButton(way)}?.classList.contains("looking")`, `${way} did not preview the belt`);

/** Bring the belt back before resizing the same yard. */
function putBeltBack(): Step[] {
  return [
    ["tapAt", historyAt("Redo")],
    looking("Redo"),
    ["tapAt", historyAt("Redo")],
    until(`!${historyButton("Redo")}`, "Redo did not put the belt back"),
  ];
}

function turnBench(first: boolean, phone: boolean): Step[] {
  if (name === "history") {
    const steps: Step[] = [];
    if (first) {
      if (phone && hasHistory) {
        steps.push(
          ["tapAt", benchTile(-2)],
          ["tapAt", benchTile(-2)],
          until(historyButton("Undo"), "First belt missing"),
        );
      }
      steps.push(["tapAt", benchTile(-1)]);
      if (phone) steps.push(["tapAt", benchTile(-1)]);
    }
    steps.push(until(historyButton("Undo"), "Belt missing from Undo"));
    // At a mouse, point at the control in each build. Only the new buttons can preview on a phone.
    if (!phone || hasHistory) {
      steps.push([phone ? "tapAt" : "hoverAt", historyAt("Undo")]);
      if (hasHistory) steps.push(looking("Undo"));
      if (phone)
        steps.push(
          ["tapAt", historyAt("Undo")],
          until(`${historyButton("Redo")} && ${historyButton("Undo")}`, "Undo must leave one belt"),
        );
    }
    return [...steps, ["wait", 400]];
  }
  if (name === "rates") {
    return [
      ["tapAt", benchTile(0)],
      until('works.state().nudge === "numbers" && document.querySelector(".k-info.pinned")', "No rate lesson"),
      ["wait", 500],
    ];
  }
  if (name === "belt-turn") {
    return [
      ["downAt", benchTile(-2)],
      ["moveAt", benchTile(-1)],
      ["upAt", benchTile(0)],
      ["wait", 300],
    ];
  }
  const at = "(() => {const {x,y}=works.where('bench')[0];return works.page(x,y)})()";
  return [["hoverAt", at], ["wait", 450], ["tapAt", at], ...press("Rotate"), ["wait", 500]];
}

function depotYard(): F.Yard {
  if (name === "office") return F.create({ tier: 7, seed: 3 });
  if (name.startsWith("office-")) return F.create({ tier: 9, seed: 3 });
  if (name !== "drawing") return F.create({ tier: 1, seed: 3 });
  const y = F.create({ tier: 3, seed: 3 });
  y.done = [...y.done.filter((g) => g !== F.goal("drawing")), F.goal("planchest")];
  y.told = y.done.length;
  F.reopen(y);
  return y;
}

/** Reuse the home and gate choices from the map tour. The browsers get independent live rooms. */
async function prepare(
  base: string,
  fixture: Scene["stage"] = "mid",
): Promise<{ at: number; focus?: string; outward?: string }> {
  if (fixture === "first") return { at: 0 };
  const world = readWorld(await Bun.file(join(tree, "packages/world/data/world.json")).text());
  const gates = fixture === "free" || fixture === "holding";
  const gateTier = name === "callers" ? 8 : name === "outpost" ? 5 : name === "tenth-gate" ? 9 : 7;
  const equipped = buggy || volley || name === "field-drawing";
  const studyTier = equipped
    ? 8
    : scene?.commission
      ? (F.GOALS[scene.commission.goal]?.tier ?? null)
      : name === "research-end" || name === "research-glass" || name === "research-clock"
        ? 10
        : name === "clerk" || name === "research-line" || route || name === "projects" || name.startsWith("plot-")
          ? 8
          : null;
  const yard =
    scene === project || scene === platform || name === "research-keel"
      ? orbitalYard(name === "research-keel" ? "keel" : name, hasOrbit)
      : studyTier !== null ||
          name === "room" ||
          name === "fika-idle" ||
          name === "sale-sign" ||
          name === "save-place" ||
          name === "mill-aim" ||
          name === "land" ||
          name === "clearing" ||
          name === "next-study" ||
          scene?.piece ||
          scene === landing
        ? F.create({
            tier:
              scene?.piece === "launchpad"
                ? 9
                : scene?.piece === "splitter" || name === "save-place"
                  ? 7
                  : (studyTier ?? 5),
            seed: 3,
          })
        : fixture === "depot"
          ? depotYard()
          : fixture === "banks" || scene === phonePlot
            ? name === "yard-zoom"
              ? banks(true)
              : smelterBanks()
            : fixture === "routing"
              ? name === "dock-queue"
                ? olderHoist()
                : routesYard()
              : fixture === "charge"
                ? chargeYard()
                : fixture === "heat"
                  ? heatYard()
                  : fixture === "power"
                    ? powerYard()
                    : fixture === "goods"
                      ? goodsYard()
                      : fixture === "makers"
                        ? makingThings()
                        : fixture === "joined"
                          ? joinedYard()
                          : fixture === "joiner"
                            ? joinerYard()
                            : fixture === "bench"
                              ? blockedBench()
                              : fixture === "input"
                                ? sideFeed()
                                : gates
                                  ? F.create({ tier: gateTier, seed: 3 })
                                  : name === "side-orders"
                                    ? sideOrders()
                                    : staged(fixture === "orders" ? "study" : fixture);
  if (name === "callers") {
    if (process.env.LEAF_CARD_FRAMES) while (yard.board.length < 20) yard.board.push(F.fresh(yard, 3));
    F.stepTo(yard, 90);
    for (const o of yard.board) o.filled.set(o.want);
    yard.seen = F.here(yard);
  }
  if (name === "tunnel-in" || name === "tunnel-out") layTunnel(yard);
  if (scene?.commission) {
    // A home claimed before a yard first runs gets different plots. Keep
    // both sides on the same land even when staging crosses that boundary.
    F.stepTo(yard, 1);
    if (scene.commission.notice) oneBeltShort(yard);
  }
  if (name === "cart-stop" || name === "dock-queue") cartStopLine(yard);
  if (name === "commission-ready") {
    const other = F.ALL_GOALS.find((g) => F.GOALS[g]?.kind === "project" && F.takeRefusal(yard, g) === null);
    if (other === undefined || !F.takeNode(yard, other)) throw Error("No other project to take");
  }
  if (name === "grower-line") growerLine(yard);
  if (name === "first-pole") {
    fillHand(yard);
    yard.told = yard.done.length;
  }
  if (scene === phonePlot || name === "room" || name === "land" || name === "clearing" || name === "plot-mixed") {
    for (const p of yard.land.plots) if (p.ring === 1) yard.plots.push(p.plot);
    if (scene === phonePlot) {
      if (!F.takeClearing(yard, F.plotOn(yard.land, "workings"), "#1")) throw Error("No plot to clear");
      must(yard, { do: "build", kind: "splitter", ...near(-3, 3), dir: 0 });
      F.stepTo(yard, 12_000);
      // Leave both books with badges, and an order ready to hand over.
      forget(yard, new Set([F.goal("grower3"), F.goal("still3")]));
      const first = yard.board[0];
      if (first) first.filled.set(first.want);
      yard.history = [];
      await stage(base, "town", [{ coins: 150_000_000 }]);
    }
    if (name === "clearing") {
      yard.done.push(F.goal("clerk"));
      yard.told = yard.done.length;
      F.reopen(yard);
      if (!F.takeClearing(yard, F.plotOn(yard.land, "workings"), "#1")) throw Error("No plot to clear");
      yard.clearQueue = [F.plotOn(yard.land, "flats")];
    }
  }
  if (scene === landing) {
    // A gear on the landing, a second in the spring. The belt it jumps over is a separate line.
    must(yard, { do: "build", kind: "leapfrog", ...near(-4, -2), dir: 0 });
    must(yard, { do: "build", kind: "belt", ...near(-3, -2), dir: 1 });
    must(yard, { do: "build", kind: "belt", ...near(-2, -2), dir: 0 });
    must(yard, { do: "build", kind: "mill", ...near(-1, -2), dir: 0 });
    yard.item[tileNear(-2, -2)] = F.item("gear");
    yard.holders.out[F.holderOf(yard, tileNear(-4, -2))] = F.item("gear");
  }
  if (scene?.piece === "launchpad") {
    must(yard, { do: "build", kind: "launchpad", ...near(-4, -4), dir: 0 });
    must(yard, { do: "build", kind: "belt", ...near(-1, -4), dir: 2 });
    yard.item[tileNear(-1, -4)] = F.item("fuel");
    if (name === "test-flights") yard.depot[F.item("testrocket")] = 10;
    F.stepTo(yard, 30);
  }
  if (scene?.piece === "splitter") must(yard, { do: "build", kind: "splitter", ...near(-3, 3), dir: 0 });
  // Stage orders starts the Saltby carts a round and a half in the past.
  if (name === "carts") F.stepTo(yard, 12_000);
  if (name === "send-to") {
    // The line is stopped at the unjoined dock. This good is on neither of the buyer's lists.
    must(yard, { do: "build", kind: "belt", ...near(3, 0), dir: 0 });
    yard.item[tileNear(3, 0)] = F.item("stone");
  }
  if (scene?.piece === "mill") must(yard, { do: "build", kind: "mill", ...near(-2, 1), dir: 0 });
  if (name === "crate-backup") {
    backedUpCrate(yard);
    F.stepTo(yard, yard.tick + 30);
  }
  if (name === "crate" || name === "crate-end") {
    // The closed feeder on the outer belt of the Arm crossing.
    must(yard, { do: "build", kind: "crate", ...near(-3, 4), dir: 3 });
    must(yard, { do: "crate", ...near(-3, 4), open: false });
    F.put(yard.holders, F.holderOf(yard, tileNear(-3, 4)), F.item("gear"));
    must(yard, { do: "build", kind: "belt", ...near(-3, 3), dir: 3 });
  }
  if (name === "coal") {
    must(yard, { do: "build", kind: "boiler", ...near(-3, -2), dir: 0 });
    const h = F.holderOf(yard, tileNear(-3, -2));
    for (let i = 0; i < F.FUEL; i++) F.put(yard.holders, h, F.item("coal"));
    F.stepTo(yard, 2);
  }
  if (name === "save-place") {
    must(yard, { do: "build", kind: "leapfrog", ...near(0, 3), dir: 0 });
    must(yard, { do: "build", kind: "factory", price: F.shellPrice(yard, F.FACTORY1), ...near(3, 3), dir: 0 });
    const tile = tileNear(3, 3);
    must(yard, {
      do: "build",
      site: yard.factories.get(tile)?.floor.site,
      kind: "bench",
      x: 3,
      y: 3,
      dir: 0,
      grade: 3,
    });
    must(yard, { do: "saveBlueprint", slot: 0, tiles: [tile] });
  }
  if (name === "arm") {
    const at = near(-3, -3);
    must(yard, { do: "build", kind: "leapfrog", ...at, dir: 0 });
    must(yard, { do: "build", kind: "pylon", ...near(-7, -5), dir: 0 });
    for (const x of [-7, -6, -5, -4, -2, -1, 0]) {
      for (let z = -4; z <= -2; z++) must(yard, { do: "build", kind: "belt", ...near(x, z), dir: 1 });
    }
    must(yard, { do: "build", kind: "belt", ...near(1, -3), dir: 0 });
    if (hasHopCard)
      must(yard, { do: "hop", ...at, ...(hasPickup ? { pickup: pickupDistance } : {}), reach: 3, item: "gear" });
  }
  if (name === "sorter") {
    const at = near(-3, -2);
    must(yard, { do: "build", kind: "sorter", ...at, dir: 2 });
    must(yard, { do: "sort", ...at, item: "glass" });
    must(yard, { do: "side", ...at, right: true });
  }
  if (name === "projects") {
    // All the optional projects left at tier 8, including crates. One in hand and one in line.
    const kept = new Set(yard.done.filter((g) => F.GOALS[g]?.kind !== "project").flatMap((g) => needsFirst(g)));
    forget(yard, new Set(yard.done.filter((g) => !kept.has(g))));
    must(yard, { do: "take", node: "boiler" });
    must(yard, { do: "queue", node: "signs" });
  }
  if (name === "clerk" || name === "research-line" || route) {
    must(yard, { do: "build", kind: "study", ...near(-4, -3), dir: 0 });
    must(yard, { do: "study", research: "cells" });
    if (name === "research-line")
      for (const id of ["hulls", "rocketfuel", "clerk"]) must(yard, { do: "study", research: id });
  }
  if (name === "next-study") {
    must(yard, { do: "build", kind: "study", ...near(-4, -3), dir: 0 });
    learn(yard, F.goal("breaker"));
  }
  if (name === "study-goods" || name === "study-tier") {
    must(yard, { do: "build", kind: "study", ...near(-3, -2), dir: 0 });
    must(yard, { do: "study", research: "workshop" });
    F.giveResearch(yard, F.goal("workshop"), F.item("glass"), 120);
  }
  if (name === "plans") {
    yard.done = yard.done.filter((g) => g !== F.goal("chain") && g !== F.goal("drawing"));
    yard.line = yard.line.filter((g) => g !== F.goal("planchest"));
    yard.told = yard.done.length;
    F.reopen(yard);
  }
  if (name === "top-yards") {
    // Include a former pin so the same board shows both old rows on the earlier release.
    const leader = F.create({ tier: 9, seed: 2 });
    leader.sold = 1_123_456_789 * F.MILLI;
    leader.sky = { flights: "ogh", show: 1 };
    leader.launches.ever[F.ANY_ROCKET] = leader.launches.spent[F.ANY_ROCKET] = 18;
    await stage(base, "works", [{ others: [312_050, 431_000, 73_254, 21_045, 7_303] }]);
    await stage(base, "works", [{ text: F.encode(leader) }], crowdName(0));
    yard.sold = 150_000 * F.MILLI;
  }
  // Give the plan fixed belt colours. The first loads can reach different tiles
  // before the view is held, even with both pictures stopped at the same hour.
  if (name === "map-plan" || name === "yard-zoom") {
    for (let i = 0; i < yard.kind.length; i++) if (F.carries(yard.kind[i] ?? F.NONE)) yard.tint[i] = 2;
  }
  if (name === "buyer") {
    const hall = F.goal("hall");
    yard.done = [...yard.done.filter((g) => g !== hall), hall];
    yard.told = yard.done.length - 1;
  }
  if (buggy && canvasSpeech) supplied(yard, "buggy");
  if (volley) supplied(yard, "blunderbuss");
  // A revision before equipment cannot load the later studies. Both garages
  // receive the same Tier 8 yard using the study names each one recognises.
  let text = F.encode(yard);
  if (buggy && !canvasSpeech) {
    const before: typeof F = await import(join(tree, "packages/factory/src/index.ts"));
    text = before.encode(before.create({ tier: 8, seed: 3 }));
  }
  await stage(base, "works", [{ text }]);
  const home = await placeHome(base, world, yard);
  if (carryingPost) return { at: home.id };
  if (name === "yard-gate" && (hasBook || canvasSpeech))
    return { at: home.id, outward: { n: "w", w: "a", s: "s", e: "d" }[home.faces] };
  if (scene === phonePlot || name === "dock-queue") await stage(base, "orders", []);
  if (name === "buyer") await stage(base, "sittings", [{ later: 6 * 60_000 }]);
  if (scene === project || scene === platform) await stage(base, "town", [{ coins: 200_000_000 }]);
  if (name === "carts" || name === "dock-queue") await stage(base, "town", [{ coins: 1_000_000 }]);
  if (fixture === "input" || name === "send-to" || name === "sale-sign") await stage(base, "town", [{ coins: 10_000 }]);
  if (gates) {
    if (name === "tenth-gate") return { at: (await beforeTenth(base, world)).id };
    await stage(base, "town", [{ coins: 1_000_000 }]);
    if (name === "outpost-refund") {
      await stage(base, "world", [{ outpostRefund: 35_000 }]);
      return { at: home.id };
    }
    // A held gate is a comparison of the same deposits on both builds. A finder still starts at the nearest.
    const target = freeGates(world, new Set(), fixture === "holding" ? undefined : home)[0];
    if (!target) throw new Error("No free gate");
    if (fixture === "holding") {
      const result = await stage(base, "world", [{ outpost: target.id, price: F.outpostPrice(0) }]);
      if (!result || typeof result !== "object" || !("is" in result) || result.is !== "done")
        throw new Error("Could not stage an outpost");
      if (name === "callers") {
        const second = freeGates(world, new Set([target.id]), undefined)[0];
        if (!second) throw new Error("No second gate");
        await stage(base, "world", [{ outpost: second.id, price: F.outpostPrice(1) }]);
        const focus = `works.close(); works.hold(true); works.skip(25);
          window.frameGate = (tile, offset) => {
            const r = worksRests();
            works.zoom(50); works.zoom(r.findLastIndex(x=>x<=tile) - r.length + 1);
            worksCountryAt(${home.gate.x}, ${home.gate.y} + offset);
          };
          frameGate(${process.env.LEAF_CARD_FRAMES ? "innerWidth<660 ? 32 : 64, 0" : "innerWidth<660 ? 16 : 24, 9"});
          ${process.env.LEAF_CARD_FRAMES ? "works.hold(false)" : ""}`;
        return { at: home.id, focus };
      }
    }
    return { at: target.id };
  }
  if (name === "flowers") {
    const capital = world.towns.findIndex((t) => t.kind === "capital");
    const stall = squaresOf(world)[capital]?.stands.find((s) => s.kind === "stall");
    if (!stall) throw new Error("Missing market stall");
    // All the lanterns and flags already hang. See just what the first order adds.
    await stage(base, "world", [{ built: { town: capital, sold: { glass: 269 } } }]);
    await stage(base, "orders", [{ flowers: 1 }]);
    return { at: capital, focus: `worksCountryAt(${stall.x + stall.w / 2 - 0.6}, ${stall.y + stall.h - 1})` };
  }
  if (name === "townsfolk") {
    const redwood = world.stands.find((s) => s.kind === "redwood");
    const capital = world.towns.findIndex((t) => t.kind === "capital");
    if (!redwood || capital < 0) throw new Error("No redwood in the capital");
    await stage(base, "world", [{ built: { town: capital, sold: { glass: 10 } } }]);
    return { at: capital, focus: `worksCountryAt(${redwood.x + redwood.w - 0.75}, ${redwood.y})` };
  }
  if (fixture === "goods" || scene?.commission?.notice) await stage(base, "orders", []);
  if (fixture === "orders") {
    const orders = await stage(
      base,
      "orders",
      name === "square" ? [{ flowers: 8 }] : name === "town" ? [{ receipt: true }] : [],
    );
    if (!orders || typeof orders !== "object" || !("saltby" in orders) || typeof orders.saltby !== "number")
      throw new Error("Could not stage town orders");
    if (name === "carts") {
      if (!("stone" in orders) || !orders.stone) throw new Error("Missing the dock sending stone");
      return { at: orders.saltby, focus: `window.stoneDock = ${JSON.stringify(orders.stone)}` };
    }
    if (band) await stage(base, "world", [{ built: { town: 0, sold: { glass: postGoods(13) } } }]);
    if (marketVisit) await stage(base, "world", [{ built: { town: 0, sold: { glass: postGoods(15) } } }]);
    const road = roadViews.get(name);
    if (road) {
      const town = world.towns.find((t) => t.name === road);
      if (!town) throw Error("No road stop at " + road);
      const q = town.square;
      await stage(base, "world", [{ built: { town: town.id, sold: { glass: 269 } } }]);
      return {
        at: town.id,
        focus: `works.close();
        const stops = worksRests();
        works.zoom(50); works.zoom(stops.findLastIndex(x=>x<=28) - stops.length + 1);
        worksCountryAt(${q.x + q.w / 2}, ${q.y + q.h / 2 - 1});`,
      };
    }
    // The last good opens the dye shop and lights the first houses.
    const at =
      name === "square" || cityVisit || hallVisit ? world.towns.findIndex((t) => t.kind === "capital") : orders.saltby;
    const square = world.towns[at]?.square;
    if (!square) throw new Error("No square for the staged town");
    if (name === "square") await stage(base, "world", [{ built: { town: at, sold: { glass: 269 } } }]);
    return { at, focus: hasCity ? "" : `worksCountryAt(${square.x + square.w / 2}, ${square.y + square.h / 2})` };
  }
  return { at: home.id };
}

const until = (condition: string, what: string): Step => [
  "eval",
  `new Promise((ok,fail)=>{const end=Date.now()+25000;const check=()=>{if(${condition}) ok(true);else if(Date.now()>end) fail(Error("${what}"));else setTimeout(check,50)};check()})`,
];

/** Older builds have no control. On builds with the choice, press the pinned card and check both settings. */
const hasInputs =
  scene === breaker && Object.hasOwn(await import(join(tree, "packages/factory/src/index.ts")), "EVERY_SIDE");
const button = (label: string) => {
  const selector =
    name === "take-home" || name === "yard-gate"
      ? ".c-buttons button"
      : hallVisit || marketVisit || followingRoad || carryingPost || name === "outpost-refund"
        ? ".c-dock button"
        : name === "fika" || name === "outpost-fika"
          ? "#catsay button"
          : ".k-info.pinned button";
  return `[...document.querySelectorAll("${selector}")].find(b => !b.disabled && b.innerText.trim().startsWith("${label}"))`;
};
const tapElement = (target: string): Step => [
  "tapAt",
  `(() => {
      const b = ${target};
      b.scrollIntoView({block:"nearest"});
      const r = b.getBoundingClientRect();
      return {x:r.x+r.width/2,y:r.y+r.height/2};
    })()`,
];
const ink = (label: string) =>
  `[...document.querySelectorAll("#words button")].find(b=>b.textContent===${JSON.stringify(label)})`;
const useInk: Step = ["key", "e", "KeyE"];
const streetPress = (label: string): Step[] => {
  if (canvasSpeech) {
    const c = ink(label === "Drive buggy" ? "Drive Ridge buggy" : label);
    return [until(c, "No " + label), ["wait", 300], ["eval", `(${c}.click(),true)`]];
  }
  const target = `[...document.querySelectorAll(".city-replies button")].find(b=>b.innerText.trim()==="${label}")`;
  return [until(target, "No " + label), ["wait", 560], tapElement(target)];
};
function belfry(): Step[] {
  const innStairs = ["tapAt", "worksScreenAt(1968.3,1805.5)"] as const;
  const first: Step[] = [
    useInk,
    until(ink("Talk to Nell"), "No innkeeper"),
    ["wait", 500],
    innStairs,
    until(ink("Downstairs"), "No first floor"),
    ["wait", 680],
  ];
  if (name === "inn-stairs") return first;
  return [
    ...first,
    innStairs,
    until("!(" + ink("Upstairs") + ") && !!" + ink("Downstairs"), "No belfry"),
    ["wait", 710],
    ["tapAt", "worksScreenAt(1966,1806)"],
    until(ink("Sing it for me"), "Bea did not answer"),
    ["wait", 480],
    ...(tradeWork
      ? [
          ...streetPress("Play a tune"),
          until(ink("Do"), "The song is missing"),
          ...streetPress("Do"),
          ["wait", 360] as const,
          ...streetPress("Mi"),
          ["wait", 480] as const,
        ]
      : []),
    ...(tradeWork && name === "songbird"
      ? [
          ...streetPress("So"),
          ["wait", 330] as const,
          ...streetPress("Mi"),
          ["wait", 330] as const,
          ...streetPress("La"),
          ["wait", 330] as const,
          ...streetPress("Do"),
          ...streetPress("Take Songbird"),
          until(ink("Hang at depot"), "Bea lost the sign"),
          ["wait", 380] as const,
        ]
      : []),
  ];
}
const gearButton = (text: string) =>
  `[...document.querySelectorAll("#panel button")].find(b=> b.offsetWidth&&b.innerText.trim().startsWith(${JSON.stringify(text)}))`;
function openEquipment(): Step[] {
  const steps: Step[] = [
    tapElement('document.querySelector("#books [data-book=equipment]")'),
    until(gearButton("Hunts"), "Equipment stayed shut"),
    ["wait", 300],
  ];
  if (name === "field-book") return steps;
  if (name === "field-drawing") {
    const plan =
      '[...document.querySelectorAll("#panel .k-card.goal")].find(b=>b.innerText.includes("Ridge buggy"))?.querySelector("button")';
    return [
      ...steps,
      tapElement(gearButton("Rides")),
      until(plan, "No vehicle drawing"),
      tapElement(plan),
      until('document.querySelector(".study-step[aria-pressed=true]")?.offsetHeight', "No selected study"),
      ["wait", 440],
    ];
  }
  if (name === "field-rides")
    return [...steps, tapElement(gearButton("Rides") + " ?? " + gearButton("Places")), ["wait", 300]];
  steps.push(tapElement(gearButton("Hunts")), until(gearButton("Briar Hollow"), "No trail to Briar Hollow"));
  if (name === "field-trails") return steps;
  steps.push(
    tapElement(gearButton("Briar Hollow")),
    until('!document.querySelector("#panel:not([hidden])")', "Trail button did not set off"),
    until(ink("Read the Briar Hollow sign"), "Did not reach Briar Hollow"),
    useInk,
    ...streetPress("Enter clearing"),
    until(ink(volley ? "Fire" : "Strike"), "Outside the flags"),
  );
  if (volley) return [...steps, ["keyDown", "f"], ["wait", 540], ["keyUp", "f"]];
  if (name === "field-made" || name === "field-return" || name === "field-sketches" || name === "field-home") {
    const home = "document.querySelector('#words [aria-keyshortcuts=\"V\"]')";
    steps.push(["keyDown", "f"], until(home, "Did not win a sample"), ["keyUp", "f"]);
    if (name === "field-return") return steps;
    steps.push(
      ["key", "v", "KeyV"],
      ...streetPress("Show samples"),
      ...streetPress("Burr shell"),
      until(ink("View sketches"), "No sketch offered"),
    );
    if (name === "field-sketches" || name === "field-home") {
      steps.push(
        ...streetPress("View sketches"),
        until('document.querySelector("#panel").innerText.includes("Sketches sent")', "Ida's drawings never arrived"),
        ["wait", 330],
      );
      if (name === "field-home")
        steps.push(
          tapElement('document.querySelector(".way-home")'),
          until('!document.body.classList.contains("on-foot")', "Still in the shop"),
          ["wait", 600],
        );
    }
  }
  return steps;
}
function readFieldBook(): Step[] {
  const open = 'document.querySelector(".field-open:not([hidden])")';
  const steps: Step[] = [
    until(open, "No field book"),
    tapElement(open),
    until('document.querySelector(".field-book")?.offsetHeight', "Book stayed shut"),
    ["wait", 300],
  ];
  if (name === "field-book") return [...steps, tapElement('document.querySelector(".fb-swatch:nth-child(2)")')];
  steps.push(
    tapElement('document.querySelector(".fb-tabs button:nth-child(4)")'),
    until('document.querySelector(".fb-beasts")?.offsetHeight', "Did not open Trails"),
  );
  if (name === "field-hunt" || name === "field-dodge" || name === "field-made" || name === "field-return") {
    const sign = 'document.querySelector(".city-action:not([hidden])")';
    steps.push(
      tapElement('document.querySelector(".fb-go")'),
      until(sign + '?.textContent.includes("Briar Hollow")', "Did not reach Briar Hollow"),
      tapElement(sign),
      ...streetPress("Enter clearing"),
    );
    if (name === "field-made" || name === "field-return") {
      const maker = 'document.querySelector(".field-return:not([hidden]) button")';
      steps.push(
        until('document.querySelector(".field-strike")?.offsetHeight', "No strike button"),
        ["keyDown", "f"],
        until(maker + '?.innerText.includes("Visit Winnie")', "No sample for Winnie"),
        ["keyUp", "f"],
      );
      if (name === "field-return") return steps;
      steps.push(
        tapElement(maker),
        ...streetPress("Make gear"),
        until('document.querySelector(".fb-go")?.innerText.includes("Make and equip")', "No hook pattern"),
        tapElement('document.querySelector(".fb-go")'),
        until('document.querySelector(".fb-made")?.textContent.includes("Briar hook")', "No hook equipped"),
      );
    }
  }
  return steps;
}
const boardCart = `${button("Ride there")} ?? ${button("Go to the square")}`;
const boardPost: Step[] = [until(`(${boardCart})`, "No ride to the post"), tapElement(boardCart)];
const press = (label: string): Step[] => [until(button(label), "Missing " + label), tapElement(button(label))];

function changeYard(gate: number, label: string, home: boolean): Step[] {
  const target = `[...document.querySelectorAll(".c-dock .c-buttons button")].find(b=>!b.disabled && b.innerText.trim()==="${label}")`;
  return [
    ["eval", `(worksSeeSite(${gate}), true)`],
    until(target, "No " + label),
    tapElement(target),
    until(`works.state().land.id ${home ? "===" : "!=="} window.homeLand`, "Still in the previous yard"),
    ["eval", "(worksTownCard(-1),works.close(),true)"],
  ];
}

function visitHouse(gate: number): Step[] {
  return [
    until("window.worksSeeSite && window.worksTownCard", "Country not ready"),
    ["eval", "(window.homeLand = works.state().land.id, true)"],
    ...changeYard(gate, "Build here", false),
    [
      "eval",
      `(() => {
       const [x,y] = works.state().land.depot;
       const edges = [[-2,0],[0,-2],[2,0],[0,2]];
       const placed = edges.some(([dx,dy],dir) => works.build("cartdock",x+dx,y+dy,dir));
       if (!placed) throw Error("No room for a cart dock at the house");
       const plot = works.forSale();
       if (!plot) throw Error("No outpost plot to clear");
       works.look(plot.x, plot.y);
       return works.card(plot.x, plot.y);
    })()`,
    ],
    ...press("Clear it"),
    until('!document.querySelector(".k-info.pinned") || !' + button("Clear it"), "The plot did not start clearing"),
    ["eval", "(works.close(), true)"],
  ];
}

/** Set up one real route on both sides of the comparison. The first yard has already taken its gate. */
function deliverToHome(gate: number): Step[] {
  return [
    until("window.worksFreeTiles && window.worksSeeSite && window.worksTownCard", "Country not ready"),
    [
      "eval",
      `(() => {
      works.close(); works.pick(null);
      window.homeLand = works.state().land.id;
      const [{x,y},other]=worksFreeTiles(2);
      if (!works.build("cartdock",other.x,other.y,0)) throw Error("No second cart dock");
      window.drop = {x:x-1,y};
      window.receivingTile = 'tile:' + (y*works.state().land.w + x-1);
      if (!works.build("cartdock",x-1,y,0) || !works.build("unpacker",x,y,0))
        throw Error("No room for a cart dock facing an unpacker");
      return true;
    })()`,
    ],
    ...changeYard(gate, "Build here", false),
    [
      "eval",
      `(() => {
      const {x,y}=worksFreeTiles(1)[0];
      if (!works.build("loading",x,y,0)) throw Error("Could not place loading dock");
      window.sendingTile = 'tile:' + (y*works.state().land.w + x);
      const why = works.act({do:"join",x,y,to:null,tx:window.drop.x,ty:window.drop.y});
      if (why) throw Error(why);
      return true;
    })()`,
    ],
    ...changeYard(gate, "Build at home", true),
  ];
}

function lessonCard({ dx, dy, good, step }: NonNullable<Scene["lesson"]>): Step[] {
  const steps: Step[] = [
    ["tapAt", `(([x,y])=>works.page(x+${dx},y+${dy}))(works.state().land.depot)`],
    until(`document.querySelector('${card}[data-kit-card^="tile:"]')`, "The lesson piece did not open"),
    ["wait", 300],
  ];
  if (good !== undefined) {
    const name = `document.querySelector('${card} [data-ref="item:${good}"]')`;
    steps.push(
      until(name, "No link to the lesson good"),
      tapElement(name),
      until(`document.querySelector('${card}[data-kit-card="item:${good}"]')`, "The lesson good did not open"),
      ["wait", 300],
    );
  }
  // The first number is the step. On older cards it was plain text.
  if (step) steps.push(tapElement(`document.querySelector('${card} .k-info-stat')`), ["wait", 300]);
  return steps;
}

/** When the foot scrolls with the outlets, all four turns must still
 * work at one spot. Check Remove is reachable without pressing it. */
function turnSplitter(): Step[] {
  const first = 'document.querySelector(".k-info.pinned .ways button")?.getAttribute("aria-label")';
  return [
    [
      "eval",
      `(() => {
      const b = ${button("Rotate")};
      b.scrollIntoView({block:"nearest"});
      const r = b.getBoundingClientRect();
      window.turnAt = {x:r.x+r.width/2,y:r.y+r.height/2};
      return true;
    })()`,
    ],
    ...Array.from({ length: 4 }, (): Step[] => [
      ["tapAt", `(window.way = ${first}, window.turnAt)`],
      until(`${first} && ${first} !== window.way`, "The splitter did not turn"),
      [
        "eval",
        `(() => {
        const {x,y} = window.turnAt;
        if (!${button("Rotate")}?.contains(document.elementFromPoint(x,y))) throw Error("Rotate moved under the tap");
        const m = document.querySelector(".k-info.pinned .k-info-mid");
        const top = m.scrollTop;
        const remove = ${button("Remove")};
        remove.scrollIntoView({block:"nearest"});
        const r = remove.getBoundingClientRect();
        if (!remove.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) throw Error("Remove out of reach");
        m.scrollTop = top;
        return true;
      })()`,
      ],
    ]).flat(),
  ];
}

const readsQuestion = scene === landing && (await Bun.file(join(tree, "packages/kit/src/repeat.ts")).exists());
const hasHopCard = name === "arm" && (await Bun.file(join(tree, "apps/works/src/ui/arm.ts")).exists());
const hasQuote = name === "buyer" && (await Bun.file(join(tree, "apps/works/src/sends/road.ts")).exists());
const hasPrices = name === "send-to" && (await Bun.file(join(tree, "apps/works/src/sends/sale.ts")).exists());
/** From the receipt to the good, its timetable and the buyer. None of these presses dispatches a line. */
function followQuote(): Step[] {
  const good = "document.querySelector('#letter .trade-quote [data-ref^=\"item:\"]')";
  const road = "document.querySelector('.k-info.pinned .trade-quote [data-ref^=\"road:\"]')";
  const town = 'document.querySelector(".k-info.pinned .trade-town")';
  return [
    until(good, "Missing cargo"),
    tapElement(good),
    until(road, "No route for this good"),
    tapElement(road),
    until("document.querySelector('.k-info.pinned[data-kit-card^=\"road:\"]')", "No cart timetable"),
    tapElement('document.querySelector(".k-info.pinned .k-info-back")'),
    until(town, "No buyer for this good"),
    tapElement(town),
    until('document.querySelector(".c-dock .c-orders, .c-dock .c-builds")?.offsetHeight', "No town prices"),
  ];
}
/** Let the scroll reach the display before sending the touch. A layout read can see an
 * off-screen link's new position before the browser updates the surface it hits. */
function tapInCard(target: string): Step[] {
  return [
    [
      "eval",
      `new Promise(done=>{
      const b=${target};
      b.scrollIntoView({block:"center",behavior:"instant"});
      requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));
    })`,
    ],
    until(
      `(() => {const b=${target}; if (!b) return false; const r=b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`,
      "The link is covered",
    ),
    tapElement(target),
  ];
}

const hasFreight =
  name === "outpost" && (await Bun.file(join(tree, "apps/works/src/outposts/freight-card.ts")).exists());
/** From the deposit and its load to the cart timetable and the exact receiving dock. */
function followFreight(): Step[] {
  const panel = "document.querySelector('.c-dock .c-freight')";
  const pinned = "document.querySelector('.k-info.pinned')";
  const timetable = `${panel}?.querySelector('[data-ref^="carts:"]')`;
  const receive = `${pinned}?.querySelector('[data-dock="arrival"]')`;
  const followGood = (i: number): Step[] => {
    const good = `${panel}.querySelectorAll('[data-ref^="item:"]')[${i}]`;
    return [
      ["eval", `(window.loadCard=${good}.dataset.ref,true)`],
      ...tapInCard(good),
      until(`${pinned}?.dataset.kitCard === window.loadCard`, "No card for this good"),
      ...tapInCard(`${pinned}.querySelector('[aria-label="Close"]')`),
      until(`!${pinned}`, "The good did not close"),
      until(timetable, "Closing the good lost the outpost"),
    ];
  };
  return [
    until(
      `${panel}?.querySelectorAll('[data-ref^="item:"]').length >= 2 && ${timetable}`,
      "The gate needs the deposit, load and cart route",
    ),
    ...followGood(0),
    ...followGood(1),
    ...tapInCard(timetable),
    until(`${pinned}?.dataset.kitCard.startsWith("carts:") && ${receive}`, "No route from the outpost"),
    ...tapInCard(receive),
    until(
      `works.state().land.id===window.homeLand && ${pinned}?.dataset.kitCard.startsWith("tile:") &&
      ${pinned}?.querySelector('.k-info-glance [data-ref^="tile:"]')`,
      "No dock feeding the Unpacker at Home",
    ),
    ["eval", "(works.close(),true)"],
  ];
}
const hasEnds = name === "cartdock" && (await Bun.file(join(tree, "apps/works/src/sends/ends.ts")).exists());
/** Two docks stand at Home. The route leads out to the sender and back to the same tile. */
function followDocks(): Step[] {
  const pinned = "document.querySelector('.k-info.pinned')";
  const timetable = `${pinned}?.querySelector('[data-ref^="carts:"]')`;
  const send = `${pinned}?.querySelector('[data-dock="loading"]')`;
  const receive = `${pinned}?.querySelector('[data-dock="arrival"]')`;
  const hand = `${pinned}?.querySelector('.k-info-glance [data-ref^="tile:"]')`;
  return [
    until(`${timetable} && ${hand}`, "The cart dock lost its route or the Unpacker in front of it"),
    ["eval", `(window.dropRef = ${pinned}.dataset.kitCard, window.receiver = ${hand}.dataset.ref, true)`],
    ...tapInCard(timetable),
    until(`${pinned}?.dataset.kitCard.startsWith("carts:") && ${send} && ${receive}`, "The route needs both docks"),
    ...tapInCard(send),
    until(
      `works.state().land.id!==window.homeLand && ${pinned}?.dataset.kitCard.startsWith("tile:") && ${receive}`,
      "The loading dock did not open at the outpost",
    ),
    ...tapInCard(receive),
    until(
      `works.state().land.id===window.homeLand && ${pinned}?.dataset.kitCard===window.dropRef && ${hand}`,
      "The route came back to the wrong cart dock",
    ),
    ...tapInCard(hand),
    until(`${pinned}?.dataset.kitCard===window.receiver`, "No Unpacker at the end of the route"),
  ];
}
const hasSources = name === "unpacker" && (await Bun.file(join(tree, "apps/works/src/sends/sources.ts")).exists());
/** Check both new links against the buildings we placed. The cart dock's own visit covers the trip home. */
function followSources(last: boolean): Step[] {
  const panel = "document.querySelector('.k-info.pinned')";
  const dock = `${panel}?.querySelector('.k-info-blocks [data-ref^="tile:"]')`;
  const hand = `${panel}?.querySelector('.k-info-glance [data-ref^="tile:"]')`;
  const send = `${panel}?.querySelector('[data-dock="loading"]')`;
  const route = `${panel}?.querySelector('[data-ref^="carts:"]')`;
  return [
    until(
      `${send} && ${dock}?.dataset.ref===window.receivingTile && ${route}`,
      "The Unpacker needs the right dock and its route",
    ),
    ["eval", `(window.receiver=${panel}.dataset.kitCard, window.timetable=${route}.dataset.ref,true)`],
    ...tapInCard(dock),
    until(
      `${panel}?.dataset.kitCard===window.receivingTile && ${hand}?.dataset.ref===window.receiver`,
      "The dock must feed this Unpacker",
    ),
    ...tapInCard(hand),
    until(`${panel}?.dataset.kitCard===window.receiver && ${send} && ${route}`, "The dock lost its Unpacker"),
    ...tapInCard(last ? send : route),
    last
      ? until(
          `works.state().land.id!==window.homeLand && ${panel}?.dataset.kitCard===window.sendingTile`,
          "The wrong loading dock opened",
        )
      : until(
          `${panel}?.dataset.kitCard===window.timetable && ${send} && ${panel}?.querySelector('[data-dock="arrival"]')`,
          "The timetable needs both docks",
        ),
  ];
}
const hasTrip = name === "carts" && (await Bun.file(join(tree, "apps/works/src/sends/trip.ts")).exists());
function followCart(): Step[] {
  const routeLink = "document.querySelector('.k-info.pinned [data-ref^=\"carts:\"]')";
  const dock = 'document.querySelector(\'.k-info.pinned[data-kit-card^="carts:"] [data-ref^="tile:"]\')';
  return [
    until(routeLink, "Missing the route to town"),
    tapElement(routeLink),
    until(dock, "The route has no loading dock"),
    tapElement(dock),
    until(routeLink, "The dock lost its route"),
    tapElement('document.querySelector(".k-info.pinned .trade-town")'),
    until('document.querySelector(".c-dock .c-orders, .c-dock .c-builds")?.offsetHeight', "No customer at the far end"),
  ];
}
const hasCartOrder =
  name === "carts" && Object.hasOwn(await import(join(tree, "packages/factory/src/index.ts")), "cartTotal");
const armRules = hasHopCard ? await Bun.file(join(tree, "packages/factory/src/kinds/hop.ts")).text() : "";
const hasPickup = armRules.includes("hopPickup");
const pickupDistance = armRules.includes("ARM_DISTANCES") ? 4 : 3;
const hasLand =
  (scene === landBook || name === "clearing" || name === "room") &&
  (await Bun.file(join(tree, "apps/works/src/ui/ground.ts")).exists());
const hasOrbit =
  (scene === project || scene === platform || name === "research-keel") &&
  (await Bun.file(join(tree, "apps/works/src/ui/orbit.ts")).exists());
/** Earlier revisions stopped at the Depot or required a company. Enter the
 * first available room once and let it adapt as the screen changes size. */
const hasKites = name === "kites" && (await Bun.file(join(tree, "apps/works/src/country/flight.ts")).exists());
const hasJobs =
  name === "keeper" && !tradeWork && (await Bun.file(join(tree, "apps/works/src/country/keeper.ts")).exists());
const hasSign = hallVisit && (await Bun.file(join(tree, "apps/works/src/country/town-hall.ts")).exists());
const officeVisit = name === "office" || name.startsWith("office-");
const hasHall =
  (name === "headquarters" || officeVisit) &&
  (await Bun.file(join(tree, "apps/works/src/hq/headquarters.ts")).exists());
const hasRefund =
  name === "outpost-refund" &&
  (await Bun.file(join(tree, "apps/api/migrations/0089_works_outpost_refunds.ts")).exists());
const hasOffice = hasHall && (await Bun.file(join(tree, "apps/api/src/world/offices.ts")).exists());
function depotSteps(first: boolean): Step[] {
  const tap: Step = ["tapAt", "works.page(...works.state().land.depot)"];
  if (name === "depot-card" || ((name === "headquarters" || officeVisit) && !hasHall))
    return [tap, until(button("Tier"), "Depot did not open"), ["wait", 330]];
  if (name !== "headquarters" && !officeVisit)
    return [
      tap,
      ...press("Tier"),
      until("document.querySelector('#panel[data-panel=tier]:not([hidden])')", "Tier did not open"),
      ["wait", 330],
    ];
  if (!first) return [];
  const found = '[...document.querySelectorAll(".hq button")].find(b=>b.innerText.trim()==="Found company")';
  const foundCompany: Step[] = [
    until(found, "No company keys"),
    ["tapAt", `(()=>{const r=${found}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`],
  ];
  const enter: Step[] = [
    tap,
    ...press("Headquarters"),
    ...(hasOffice ? [] : foundCompany),
    until('document.querySelector(".hq-canvas")', "No hall"),
    ["wait", 850],
  ];
  if (!officeVisit) return enter;
  const leave = '[...document.querySelectorAll("#visit button")].find(b => b.innerText.trim() === "Leave")';
  return [
    ...enter,
    ["eval", furnishOffice],
    until(leave, "No way out"),
    tapElement(leave),
    until('!document.querySelector(".hq")', "Still inside"),
    ...enter,
    ...(name === "office"
      ? []
      : ([
          until("window.officeWing", "No wing"),
          ["tapAt", walkInto],
          until('document.querySelector(".hq-name")?.innerText !== "Office"', "Did not reach the room"),
          ["wait", 1600],
        ] satisfies Step[])),
  ];
}
/** A tap two squares inside the new room, at its middle row: the walker goes in and the room is framed. */
const walkInto = `(() => {
  const c = document.querySelector(".hq-canvas"), r = c.getBoundingClientRect(), k = r.width / c.width, p = window.officeWing;
  return { x: r.left + ((p.x + 2) * 16 + 8 - Number(c.dataset.left)) * k, y: r.top + ((p.y + Math.floor(p.h / 2)) * 16 + 8 - Number(c.dataset.top)) * k };
})()`;

/** The office the journey leaves: a birch floor with a woven frame painted mirrored, a lamp and shelves
 * on the wall, and a furnished Study east of it. For another plan, that room furnished east of a plain
 * office instead. Sent as the owner's own edits, so both sides judge one plan. */
const wing = name.replace(/^office-?/, "");
const furnishOffice = `(async () => {
  const send = async (order) => {
    const r = await fetch("/v1/game/world/office", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(order)});
    const body = await r.json();
    if (!body.hq) throw Error("Office refused " + JSON.stringify(body));
    return body.hq;
  };
  let hq = await send({action:"enter"});
  const frame = Array.from({length:10}, (_, y) => Array.from({length:15}, (_, x) =>
    ((y === 2 || y === 9) && x >= 3 && x <= 14 && (x <= 7 || x >= 10)) || ((x === 3 || x === 14) && y >= 2) ? "woven" : null));
  const wing = ${JSON.stringify(wing)};
  const changes = !wing
    ? [
        {action:"build",room:0,kind:"study",door:"east",furnished:true},
        {action:"finish",room:0,floor:"birch",wall:"plaster",mosaic:frame,mounts:[{kind:"pendant",x:4},{kind:"window",x:7},{kind:"shelves",x:12}]},
      ]
    : wing === "old-glasshouse"
      ? [
          {action:"build",room:0,kind:"glasshouse",door:"east",source:{from:"old"}},
          {action:"discover",room:1},
          {action:"build",room:0,kind:"observatory",door:"west",source:{from:"old"}},
        ]
      : wing === "observatory"
        ? [
            {action:"build",room:0,kind:"observatory",door:"east",source:{from:"old"}},
            {action:"discover",room:1},
            {action:"discover",room:1},
          ]
        : wing === "corridor"
          ? [
              {action:"build",room:0,kind:"corridor",door:"east",furnished:true},
              {action:"build",room:0,kind:"bedroom",door:"up",furnished:true},
            ]
          : [{action:"build",room:0,kind:wing,door:"east",furnished:true}];
  for (const change of changes) hq = await send({action:"edit",id:hq.id,rev:hq.rev,change});
  window.officeWing = hq.building.rooms[1]?.plot;
  return 0;
})()`;

function feedSteps(first: boolean): Step[] {
  return [
    ["tapAt", "(() => {const {x, y} = works.where('breaker')[0]; return works.page(x, y)})()"],
    until('document.querySelector(".k-info.pinned")', "Breaker did not pin"),
    ...(hasInputs && first ? press("Take from every side") : []),
    ...(hasInputs
      ? [until(`${button("Close front inputs")} || ${button("Close east inputs")}`, "Inputs stayed shut")]
      : []),
    ["wait", 1400],
    ...(name === "slag"
      ? [
          [
            "tapAt",
            `(() => {
            const link = document.querySelector('.k-info.pinned [data-ref="item:${F.item("slag")}"]');
            link.scrollIntoView({block:"center"});
            const r = link.getBoundingClientRect();
            return {x:r.x+r.width/2,y:r.y+r.height/2};
          })()`,
          ],
          until('document.querySelector(".k-info.pinned .k-name")?.innerText.includes("Slag")', "No slag card"),
        ]
      : []),
    ...(name === "input-card" || name === "slag"
      ? [
          ["hoverAt", "({x:1,y:1})"],
          ["wait", 300],
        ]
      : [
          ["eval", "(works.close(),works.pick('breaker', 0),true)"],
          ["hoverAt", "(() => {const {x, y} = works.where('breaker')[0]; return works.page(x, y + 3)})()"],
          ["wait", 300],
          until("works.state().aim?.why === null", "Cannot place the second breaker"),
        ]),
  ];
}

/** Use the yard button. Before Land was available here, the map was the only view of plots for sale. */
function landSteps(): Step[] {
  const yard = 'document.querySelector("#books .bad:not([hidden])")';
  return [
    // On older phone layouts The yard was inside More.
    ["eval", `(${yard}.offsetWidth || document.querySelector("#more-books").click(), true)`],
    tapElement(yard),
    until('document.querySelector(".views [role=tab]")', "The yard did not open"),
    ["wait", 300],
    ...(hasLand
      ? [
          tapElement('[...document.querySelectorAll(".views [role=tab]")].find(b => b.textContent === "Land")'),
          until('document.querySelector(".land-list .land")', "No land for sale"),
        ]
      : []),
    ["wait", 330],
  ];
}

/** CSS pixels of the yard available to the player. Keep only the geometry,
 * never titles or amounts. The old bar had no drawer to open. */
function phoneLayout(root = document.body) {
  const box = (q: string) => {
    const r = root.querySelector(q)?.getBoundingClientRect();
    return r && r.width ? [r.x, r.y, r.width, r.height] : null;
  };
  return {
    purse: box("#purse"),
    history: box("#yard-history"),
    power: box("#power"),
    meter: box("#power .k-bar"),
    order: box("#track > .pip"),
    side: box("#side"),
    map: box("#corner .map-out"),
    research: box("#books [data-book=research]"),
    yard: box("#books .bad"),
    cat: box("#cat"),
    dock: box("#dock"),
    tools: box("#tools"),
    more: box("#more-books"),
    drawer: box("#book-drawer"),
    card: box(".k-info.pinned"),
  };
}

/** Search by resource, read the first matching plot and check that another tap cannot spend anything. */
function findLand(): Step[] {
  return [
    [
      "tapAt",
      `(() => {
      const select = document.querySelector(".land-index select");
      const list = document.querySelector(".land-list");
      const checkWidth = () => {
        if (list.scrollWidth > list.clientWidth + 1)
          throw Error("The Land list scrolls sideways by " + (list.scrollWidth-list.clientWidth) + " px");
      };
      checkWidth();
      const plots = document.querySelectorAll(".land-sale").length;
      select.value = "item:${F.item("clay")}";
      select.dispatchEvent(new Event("change"));
      checkWidth();
      const rows = [...document.querySelectorAll(".land-sale")];
      if (!rows.length || rows.length === plots || rows.some(r => !r.querySelector('[data-ref="item:${F.item("clay")}"]')))
        throw Error("The Land list did not narrow to plots with clay");
      const b = rows[0].querySelector(".land .k-link");
      const r = b.getBoundingClientRect();
      return window.plotTap = {x:r.x+r.width/2,y:r.y+r.height/2};
    })()`,
    ],
    until(`document.querySelector('.k-info.pinned [data-ref="item:${F.item("clay")}"]')`, "No clay on the plot card"),
    ["wait", 300],
    [
      "eval",
      `(() => {
      const p = window.plotTap;
      const again = document.elementFromPoint(p.x,p.y)?.closest("button,select,.k-link");
      if (again && again !== document.querySelector(".land .k-link")) throw Error("Another control under the plot name");
      const names = document.querySelectorAll(".k-info.pinned .k-info-body [data-ref^='item:']");
      if (names.length < 2) throw Error("The two goods to deliver must open their cards");
      return true;
    })()`,
    ],
  ];
}

/** Tap the top quarter of Undo where it used to show above the plot card.
 * Report a leaked press with this picture's measurements, even on the old build. */
function tryCoveredUndo(w: number, h: number): Step[] {
  const undo = historyButton("Undo");
  return [
    until(undo, "No belt to undo"),
    ["phone", w, h],
    ["tapAt", `(() => {const r=${undo}.getBoundingClientRect();return {x:r.x+r.width/4,y:r.y+r.height/4}})()`],
    [
      "eval",
      `(() => {
        const undo = ${undo};
        if (!undo || undo.classList.contains("looking") || !works.where("belt").length || !document.querySelector(".k-info.pinned"))
          window.roomFit.findings["tap reached Undo"] = 1;
        return window.roomFit;
      })()`,
    ],
  ];
}

/** Measure the frame, including the border, in each revision. Keep a second
 * native view of the last row when a member has to scroll to reach it. */
function cardPictures(w: string, frame = ".k-info.pinned"): Step[] {
  return [
    [
      "eval",
      `(async () => {
        const card = () => document.querySelector("${frame}");
        if (!card()?.offsetHeight) throw Error("--cards needs an open card at ${w}px");
        const box = () => {
          const {left, top, right, bottom} = card().getBoundingClientRect();
          const hint = card().id === "hand" && document.querySelector("#coach:not([hidden])");
          if (hint && getComputedStyle(hint).visibility === "visible") {
            const b = hint.getBoundingClientRect();
            return {left: Math.min(left,b.left), top: Math.min(top,b.top), right: Math.max(right,b.right), bottom};
          }
          return {left, top, right, bottom};
        };
        const before = box();
        const panes = () => [card(), ...card().querySelectorAll("${frame === "#panel" ? ":scope > .k-body" : ".k-info-mid"}")];
        const start = panes().map(p => p.scrollTop);
        const scroll = async end => {
          // A live count can replace the middle. Re-read it until the last
          // row and its scroll cue agree in the painted card.
          const until = performance.now() + 2000;
          let still = 0;
          while (still < 2) {
            if (performance.now() > until) throw Error("The card never finished scrolling");
            let ready = true;
            panes().forEach((p, i) => {
              if (!/^(auto|scroll)$/.test(getComputedStyle(p).overflowY)) return;
              const max = p.scrollHeight - p.clientHeight;
              const top = end ? max : Math.min(start[i] ?? 0, max);
              if (Math.abs(p.scrollTop - top) > 1) {
                p.scrollTo({top, behavior: "instant"});
                ready = false;
              }
              if (end && p.matches(".k-info-mid.more")) ready = false;
            });
            still = ready ? still + 1 : 0;
            await new Promise(resolve => requestAnimationFrame(resolve));
          }
          return true;
        };
        window.restoreCardScroll = () => scroll(false);
        await scroll(true);
        const land = ${!!scene?.commission} ? works.state().land.id : undefined;
        return {cardFit: "${w}", land, before, end: box(), moved: panes().some((p,i) => p.scrollTop > start[i] + 1)};
      })()`,
    ],
    ["shot", `end-${w}`],
    ["eval", "window.restoreCardScroll()"],
  ];
}

/** On the new side play the approach, the hand-over and the walk home. Keep the frames
 * as well when running the picture plan directly for a strip. */
function gatePictures(w: number, index: number): Step[] {
  const strips = process.env.LEAF_GATE_STRIPS;
  if (index !== widths.length - 1 && !strips) return [];
  const count = (process.env.LEAF_CARD_FRAMES ? 20 : 8) - (strips ? index : 0);
  const leg = (part: string): Step[] =>
    strips
      ? [0, 1, 2, 3, 4, 5].flatMap((i) => [
          ["eval", `worksGate.walk(${i ? 0.2 : 0})`],
          ["wait", 100],
          ["shot", `${part}-${w}-${i}`],
        ])
      : [["eval", "worksGate.walk(1.05)"]];
  return [
    ["eval", `worksGate.check(${count})`],
    ["eval", "(works.hold(true),frameGate(innerWidth<660 ? 32 : 64, innerWidth<660 ? 1.75 : -1.5), true)"],
    ["wait", 600],
    ["eval", "worksGate.begin()"],
    ...leg("arrive"),
    ["eval", "worksGate.give()"],
    ...leg("leave"),
    ["eval", "worksGate.finish()"],
  ];
}

const gateTour = name === "callers" && (await Bun.file(join(tree, "apps/works/review/callers.ts")).exists());

/** Include every sampled kind on the shortest phone in the same visit. */
function samplePictures(size: string): Step[] {
  const shots: Step[] = [];
  for (const kind of samples) {
    const key = `${size}-${kind}`;
    shots.push(
      ["eval", `(works.sampleCard("${kind}", window.openingTap), true)`],
      ["shot", `ui-${key}`],
      ...cardPictures(key),
    );
  }
  return shots;
}

function steps(view: Scene, at: number, focus = "", outward = ""): Step[] {
  // As in the journeys, let the yard settle for two frames before
  // looking for a new control under a second press in the same place.
  const secondTap: Step = [
    "eval",
    `new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => {
    const {x,y} = window.openingTap;
    const control = document.elementFromPoint(x,y)?.closest("${CONTROLS}, input, textarea, label[for]");
    window.newControl = !!control && !control.closest(':disabled,[inert],[aria-disabled="true"]');
    done(true);
  })))`,
  ];
  const layout = `(${textFit.toString()})(${name === "research-end" || name === "research-glass"},${linkFit.toString()},${cardRoom.toString()})`;
  const fit = view === phonePlot ? `({...(${layout}), hud: (${phoneLayout.toString()})()})` : layout;
  const measure =
    name === "phone-plot" || name === "sale-sign" || name === "mill-tap"
      ? `(() => {
          const result = ${fit};
          if (window.newControl) result.findings["new control under the opening tap"] = 1;
          for (const {kind, lines, findings} of window.survey ?? []) {
            result.lines += lines;
            for (const [problem, px] of Object.entries(findings))
              result.findings[problem.startsWith(kind + " ") ? problem : kind + " " + problem] = px;
          }
          return {...result, survey: window.survey};
        })()`
      : name === "save-place"
        ? `(() => {
          const result = ${fit};
          const r = window.saveBox;
          for (const b of document.querySelectorAll("#hand button, #hand input, #hand [role=button]")) {
            const s = b.getBoundingClientRect();
            const w = Math.min(r.right,s.right) - Math.max(r.left,s.left);
            const h = Math.min(r.bottom,s.bottom) - Math.max(r.top,s.top);
            if (w>0 && h>0)
              result.findings["under Save: " + b.localName + "." + b.classList[0]] = Math.ceil(Math.min(w,h));
          }
          return result;
        })()`
        : fit;
  // Sample the running page before taking the picture. A screenshot can itself stall a frame.
  const measured =
    !preview && process.env.LEAF_CARD_FRAMES
      ? `(window.openingSample ?? works.record(1200)).then(({rows}) => ({...(${measure}), frames: rows.length,
        fps: 1000 * rows.length / rows.reduce((n, r) => n + r.dt, 0),
        over50: rows.filter(r => r.dt > 50).length,
        longest: Math.max(...rows.map(r => r.dt)),
        work: Math.max(...rows.map(r => Object.values(r.parts).reduce((a,b) => a+b,0))) }))`
      : null;
  const checkUndo = (w: number) => !preview && name === "room" && hasHistory && w === 412;
  const markCorner: Step = ["tapAt", "(() => {const {x,y}=works.where('leapfrog')[0];return works.page(x,y)})()"];
  const ready =
    entry === "inns"
      ? 'document.getElementById("shop-floors")'
      : standalone
        ? `window.${entry} && window.works`
        : entry === "tour"
          ? focus
            ? "window.works && window.worksCountryAt"
            : "window.works"
          : view.visible === canvas
            ? "true"
            : "window.worksCountryAt";
  // The camera fits a site to the space left by the card. Reframe after a
  // phone sheet moves to the desktop edge, keeping the same server and yard.
  const reframe =
    standalone ||
    name === "map-plan" ||
    outer.has(name) ||
    view.lesson ||
    view.frame ||
    view.commission ||
    view === recipe ||
    name.startsWith("plot-") ||
    name === "room" ||
    name === "fika-idle" ||
    name === "sale-sign" ||
    name === "mill-aim" ||
    name === "save-place" ||
    name === "land" ||
    name === "clearing" ||
    view === landing ||
    (view.piece && view.piece !== "boiler") ||
    view.stage === "small" ||
    view.stage === "banks" ||
    view.stage === "routing" ||
    view.stage === "joiner" ||
    view.stage === "charge" ||
    view.stage === "heat" ||
    view.stage === "power" ||
    view.stage === "goods" ||
    view.stage === "makers" ||
    view.stage === "joined" ||
    (view.stage === "depot" && !hasHall) ||
    view.stage === "bench" ||
    view.stage === "input" ||
    view.stage === "holding" ||
    (view.stage === "orders" && !marketVisit && !hallVisit && !carryingPost);
  return widths.flatMap(([w, h, r], i) => [
    (view === recipe ||
      view.commission ||
      name.startsWith("plot-") ||
      name === "outpost" ||
      name === "yard-gate" ||
      view === phonePlot ||
      view.lesson ||
      hallVisit ||
      cityVisit ||
      carryingPost ||
      name === "goods-buyer" ||
      name === "sale-sign" ||
      name === "mill-aim" ||
      name === "save-place" ||
      name === "land" ||
      name === "clearing" ||
      name === "history" ||
      name === "depot-card" ||
      name === "research" ||
      name === "research-end" ||
      name === "research-line" ||
      name === "research-glass" ||
      name === "research-clock" ||
      name === "research-keel" ||
      name === "clerk" ||
      route ||
      (view.piece && view.piece !== "boiler")) &&
    w < 660
      ? ["phone", w, h]
      : ["size", w, h, r],
    until(`innerWidth === ${w} && innerHeight === ${h} && devicePixelRatio === ${r}`, "Wrong viewport"),
    until(
      `${ready} && [...document.querySelectorAll("${canvas}")].some(c=>c.width && c.style.visibility!=="hidden")`,
      "Page never opened",
    ),
    ["wait", standalone ? 350 : 900],
    ...(view.commission?.notice && i === 0
      ? [
          [
            "eval",
            `(() => {
              ${openDepot()}
              const [x,y] = works.state().land.depot;
              if (!works.build("belt",x-2,y,0)) throw Error("Cannot join the belt");
              return true;
            })()`,
          ],
          until(
            'document.querySelector("#books [data-book=notices][data-n]")',
            "The last good never reached the depot",
          ),
        ]
      : []),
    ...(i === 0 && name === "outpost-house" ? visitHouse(at) : []),
    ...(i === 0 && (name === "cartdock" || name === "outpost" || name === "unpacker") ? deliverToHome(at) : []),
    ["eval", `(async()=>{${i && !reframe ? "" : focus + ";" + view.open(w < 660, at)};return true})()`],
    until(
      `[...document.querySelectorAll("${i && outward ? canvas : view.visible}")].some(e=>e.getBoundingClientRect().width>0)`,
      "Card did not open",
    ),
    ...(view === platform && hasOrbit ? [until('works.where("house").length > 0', "Deck did not open")] : []),
    ["eval", "document.fonts.ready.then(()=>true)"],
    ...(hasRefund ? [until(button("Thanks"), "No outpost refund on arrival")] : []),
    ["wait", entry === "factory" ? 1600 : standalone ? 300 : 1500],
    ...(hasDrawer && w < 660 && name === "phone-drawer"
      ? [
          ...(measured ? [["eval", "(window.openingSample = works.record(3000), true)"]] : []),
          tapElement('document.querySelector("#more-books")'),
          until('document.querySelector("#book-drawer")?.offsetWidth', "More did not open the books"),
        ]
      : []),
    ...(view === landBook ? landSteps() : []),
    ...(name === "plot-mixed"
      ? [
          tapElement(
            `document.querySelector('.land-sale:has([data-ref="item:${F.item("salvage")}"]):has([data-ref="item:${F.item("tar")}"]) [data-ref^="plot:"]')`,
          ),
          until(button("Clear it"), "No clearing on the plot with salvage and tar"),
        ]
      : []),
    ...(name === "plot-stream"
      ? [
          tapElement(
            `document.querySelector('.land-sale:has([data-ref="item:${F.item("sand")}"]) [data-ref^="plot:"]')`,
          ),
          until(button("Buy for"), "No price on the plot with the stream"),
        ]
      : []),
    ...(name === "phone-plot"
      ? [
          [
            "eval",
            `(async () => {
            const point = window.board();
            const room = ${cardRoom.toString()};
            const check = ${textFit.toString()};
            const links = ${linkFit.toString()};
            window.survey = ${JSON.stringify(samples)}.map(kind => {
              const sample = works.sampleCard(kind, point);
              const {lines, findings} = check(false, links, card => room(card, works.redrawCard), sample);
              return {kind, lines, findings};
            });
            works.close();
            // Finish painting the bare yard before measuring the real tap.
            await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
            return true;
          })()`,
          ],
          ...(measured ? [["eval", "(window.openingSample = works.record(3000), true)"]] : []),
          ["tapAt", "(window.openingTap = window.board())"],
          until(`document.querySelector('.k-info.pinned[data-kit-card^="plot:"]')`, "The clearing did not open"),
          secondTap,
          ["wait", 300],
        ]
      : []),
    ...(name === "sale-sign"
      ? [
          ["tapAt", "(window.openingTap = window.board())"],
          until(button("Buy for"), "No price on the tapped board"),
          secondTap,
          ["wait", 300],
        ]
      : []),
    ...(name === "mill-aim" && w < 660
      ? [
          ["tapAt", "(({x,y})=>works.page(x-2,y+1))(works.where('depot')[0])"],
          until(
            '[...document.querySelectorAll("#hand .end button")].some(b=>b.innerText.trim()==="Build")',
            "No Build button for the Mill",
          ),
        ]
      : []),
    ...(name === "save-place"
      ? [
          // A mouse marks one tile in a click. A finger sets both corners.
          markCorner,
          ...(w < 660 ? [markCorner] : []),
          until(
            `[...document.querySelectorAll("#hand button")].some(b=>b.innerText.trim()==="Save")`,
            "Nothing marked",
          ),
          [
            "tapAt",
            `(() => {
            const b = [...document.querySelectorAll("#hand button")].find(b=>b.innerText.trim()==="Save");
            b.scrollIntoView({block:"nearest"});
            const r = b.getBoundingClientRect();
            window.saveBox = r;
            return {x:r.x+r.width/2,y:r.y+r.height/2};
          })()`,
          ],
          until(
            'document.querySelector("#hand .saving") && document.querySelectorAll("#hand .places > .place").length === 12',
            "No places to choose from",
          ),
          ["wait", 300],
        ]
      : []),
    ...(outward && i === 0
      ? [
          ...press("Walk out of the gate"),
          until(
            canvasSpeech
              ? ink("Through my gate")
              : 'document.querySelector(".city-action")?.innerText === "Through my gate"',
            "Did not arrive outside the gate",
          ),
          until(`worksSigns().find(s => s.of.site === ${at})`, "No sign by my gate"),
          ["tapAt", `worksSigns().find(s => s.of.site === ${at})`],
          until(
            '!document.body.matches(".on-foot,.walking") && !document.body.classList.contains("on-map")',
            "Did not enter my yard",
          ),
          ["wait", 340],
          ["keyDown", outward],
          until(
            canvasSpeech
              ? 'document.body.matches(".on-foot")'
              : 'document.querySelector("body:is(.on-foot,.walking) .field-open")?.offsetHeight',
            "Could not walk out of my yard",
          ),
          ["wait", 450],
          ["keyUp", outward],
        ]
      : []),
    ...(hasCity
      ? [
          until(
            canvasSpeech
              ? 'document.body.matches(".on-foot")'
              : 'document.querySelector("body:is(.on-foot,.walking) .city-walk")',
            "Guild City closed",
          ),
          ...(i === 0
            ? [
                until(
                  canvasSpeech ? ink("Enter The Nightjar") : 'document.querySelector(".city-action")?.offsetWidth',
                  "No welcome at the inn",
                ),
              ]
            : []),
          ...(i === 0 && fieldVisit && canvasSpeech ? openEquipment() : hasBook && i === 0 ? readFieldBook() : []),
          ...((name === "city-map" || name === "country-pin" || followingRoad) && i === 0
            ? [
                tapElement('document.querySelector(".city-atlas")??document.querySelector("#corner .map-out")'),
                until(
                  'document.body.matches(".walking") || (document.body.matches(".on-map") && worksSigns().some(s=>s.of.town!==undefined) && worksSigns().some(s=>s.of.site!==undefined))',
                  "The town and home are not on the same map",
                ),
                ["wait", 2100] as const,
              ]
            : []),
          ...(followingRoad && i === 0
            ? [
                ["tapAt", "worksSigns().find(s => s.of.town === 1)"] as const,
                ...press("Walk there"),
                until('!document.body.classList.contains("on-map")', "Still on the map"),
                ["wait", 3300] as const,
                ...(name === "country-route"
                  ? [
                      tapElement('document.querySelector("#corner .map-out")'),
                      until('document.body.classList.contains("on-map")', "Did not return to the map"),
                      ["wait", 2350] as const,
                    ]
                  : []),
              ]
            : []),
          ...(name === "country-pin" && i === 0
            ? [["tapAt", "worksScreenAt(2960,2060)"] as const, ["wait", 380] as const]
            : []),
          ...(name === "city-streets" && i === 0
            ? [
                [
                  "eval",
                  `(() => {
                    window.streetScale = () => Math.round((worksScreenAt(1963,1816).x - worksScreenAt(1962,1816).x) * devicePixelRatio);
                    const px = streetScale();
                    const stops = worksRests().map(z => z * devicePixelRatio);
                    for (const step of stops)
                      if (step > 9 && step <= px) (document.querySelector(".city-zoom button:last-child") ? document.querySelector(".city-zoom button:last-child").click() : document.querySelector("#words").dispatchEvent(new WheelEvent("wheel",{deltaY:100,clientX:innerWidth/2,clientY:innerHeight/2})));
                    return true;
                  })()`,
                ],
                until("streetScale() === 9", "Did not reach the nine-pixel street view"),
                ["wait", 1200],
              ]
            : []),
          ...((name === "city-sign" || cityMarket || marketVisit || walkToHall || hasBuggy) && i === 0
            ? [
                ["tapAt", "worksScreenAt(1962.25,1816.125)"],
                until(
                  canvasSpeech ? ink("The Nightjar") : 'document.querySelector(".city-talk")?.offsetWidth',
                  "Sign did not open",
                ),
              ]
            : []),
          ...(buggy && i === 0
            ? hasBuggy
              ? [
                  ...streetPress("West Gate Garage"),
                  ...streetPress("Fit the engine"),
                  ...(name !== "buggy-kit"
                    ? [
                        ...streetPress("Marigold"),
                        ...streetPress("Drive buggy"),
                        until(
                          canvasSpeech
                            ? ink("Park")
                            : 'document.querySelector(".city-action")?.innerText.includes("Park")',
                          "Did not sit in the buggy",
                        ),
                      ]
                    : []),
                ]
              : [
                  [
                    "eval",
                    '(Array.from({length:7},()=>(document.querySelector(".city-zoom button:last-child") ? document.querySelector(".city-zoom button:last-child").click() : document.querySelector("#words").dispatchEvent(new WheelEvent("wheel",{deltaY:100,clientX:innerWidth/2,clientY:innerHeight/2})))), true)',
                  ],
                  ["wait", 250],
                  ["tapAt", "worksScreenAt(1976,1828.625)"],
                  ["wait", 3100],
                  [
                    "eval",
                    '(Array.from({length:7},()=>(document.querySelector(".city-zoom button:first-child") ? document.querySelector(".city-zoom button:first-child").click() : document.querySelector("#words").dispatchEvent(new WheelEvent("wheel",{deltaY:-100,clientX:innerWidth/2,clientY:innerHeight/2})))), true)',
                  ],
                ]
            : []),
          ...(i === 0 && atFork
            ? [
                ["eval", "(worksCountryAt(2010,1789),true)"] as const,
                ["wait", 520] as const,
                ...(signedFork
                  ? [
                      [
                        "tapAt",
                        bentRoads ? "worksScreenAt(2007.5625,1788.9375)" : "worksScreenAt(2011.3125,1786.625)",
                      ] as const,
                      until(ink("East · Fair Close"), "No directions at the Fair Close fork"),
                      ["wait", 850] as const,
                    ]
                  : []),
              ]
            : []),
          ...(cityMarket && i === 0
            ? [
                ...(canvasSpeech
                  ? streetPress("Walk to Guild hall")
                  : [
                      tapElement(
                        '[...document.querySelectorAll(".city-route")].find(b=>b.innerText.includes("Guild hall"))',
                      ),
                    ]),
                until("worksScreenAt(2009.75,1817.35).x<innerWidth*0.68", "Could not walk from the inn to the market"),
                ["tapAt", "worksScreenAt(2009.75,1817.35)"],
                ...(hasCounters
                  ? [
                      until(
                        canvasSpeech
                          ? 'document.querySelector("#words")?.textContent.includes("Sid")'
                          : 'document.querySelector(".city-talk")?.innerText.includes("Sid")',
                        "The baker did not answer",
                      ),
                    ]
                  : [["wait", 2300]]),
              ]
            : []),
          ...(band && i === 0 ? belfry() : []),
          ...((name === "city-inn" || name === "city-trails") && i === 0
            ? [
                canvasSpeech ? useInk : tapElement('document.querySelector(".city-action")'),
                until(
                  canvasSpeech
                    ? ink("Talk to Nell")
                    : 'document.querySelector(".city-action:not([hidden])")?.innerText.includes("Nell")',
                  "Did not reach the counter",
                ),
                canvasSpeech ? useInk : tapElement('document.querySelector(".city-action")'),
                until(
                  canvasSpeech ? ink("Hunting trails") : 'document.querySelector(".city-talk")?.offsetWidth',
                  "Nell did not answer",
                ),
                ...(name === "city-trails"
                  ? [
                      ...(canvasSpeech
                        ? streetPress("Hunting trails")
                        : [
                            tapElement(
                              '[...document.querySelectorAll(".city-talk button")].find(b=>b.innerText.includes("Hunting trails"))',
                            ),
                          ]),
                      until(
                        canvasSpeech
                          ? gearButton("Briar Hollow")
                          : 'document.querySelector(".fb-beasts")?.offsetHeight',
                        "No hunting trails",
                      ),
                      ...(canvasSpeech
                        ? [
                            until(
                              '!document.querySelector("#words button")',
                              "A second window is still covering the world",
                            ),
                          ]
                        : []),
                    ]
                  : []),
              ]
            : []),
          ["wait", 600],
        ]
      : []),
    ...(walkToHall && i === 0
      ? [
          ...streetPress("City orders"),
          ...streetPress("Walk to Guild hall"),
          until(ink("Read the sign"), "No sign inside Guild hall"),
          ["wait", 670],
          ...(letterVisit
            ? [
                useInk,
                until(ink("Next"), "No letter on the stand"),
                ...(name === "thanks-turn" || name === "thanks-long"
                  ? [...streetPress("Next"), until(ink("See their yard"), "No home on the sign")]
                  : []),
                ...(name === "thanks-long"
                  ? [
                      ...streetPress("Next"),
                      until(
                        'document.querySelector("#words [aria-live]")?.firstChild?.textContent?.startsWith("Clover")',
                        "No long inscription",
                      ),
                    ]
                  : []),
                ["wait", 460],
              ]
            : loftVisit
              ? [
                  ["tapAt", "worksScreenAt(2019.5,1808)"],
                  until(ink("Downstairs"), "No city clerk"),
                  ["wait", 680],
                  ...(name === "hall-model"
                    ? [
                        ["tapAt", "worksScreenAt(2013.7,1809.85)"],
                        until(ink("Turn the crank"), "The model did not start"),
                        ...streetPress("Turn the crank"),
                        until(ink("Walk there"), "No route from the model"),
                        ["wait", 480],
                      ]
                    : []),
                ]
              : []),
        ]
      : hallVisit && i === 0
        ? [
            ...press("Town hall"),
            until(
              hasSign ? 'document.querySelector(".t-sign")?.offsetWidth' : 'document.querySelector(".t-board")',
              "Town hall closed",
            ),
            ...(letterVisit && hasSign
              ? [
                  tapElement('document.querySelector(".t-sign")'),
                  until('document.querySelector(".t-board")', "No letter"),
                ]
              : []),
            ["wait", 400],
          ]
        : []),
    ...(carryingPost
      ? [
          ...(i === 0
            ? [
                until('document.querySelector(".c-mail button")', "No post in the map bar"),
                tapElement('document.querySelector(".c-mail button")'),
                ...boardPost,
                ...press("Ride to Saltby"),
                ["wait", 4400],
              ]
            : []),
          ...press("Show boxes"),
          until(`(${ink("Sun box")} || document.querySelector(".c-box"))`, "No post boxes on screen"),
          ["wait", 1250],
        ]
      : []),
    ...(marketVisit && i === 0
      ? [
          ...streetPress("City orders"),
          ...streetPress("Open the counter"),
          until(button("Market"), "No market in the Guild City counter"),
          ...(name === "kites"
            ? hasKites
              ? press("Kites")
              : []
            : [
                ...press("Market"),
                ...(hasJobs ? press("Help out") : []),
                until(`document.querySelector('${hasJobs ? ".c-work" : ".c-album"}')`, "Printer did not open"),
              ]),
          ["wait", 810],
          ...(name === "keeper" && tradeWork
            ? [
                ...press("Visit"),
                until(ink("Talk to Ellis"), "The directions did not lead into Second Read"),
                ["wait", 570],
                ["tapAt", "worksScreenAt(1881.5,1775)"],
                until(ink("Downstairs"), "No map room upstairs"),
                ["wait", 570],
                ["tapAt", "worksScreenAt(1884,1775.25)"],
                ...streetPress("Run the press"),
                until(ink("Middle"), "No printing press"),
                ["wait", 580],
              ]
            : []),
        ]
      : []),
    ...(name === "fika-idle"
      ? [
          ["eval", "(works.pick(null), true)"],
          until('document.querySelector("#hand.quiet")', "The action line did not go quiet"),
          ["wait", 300],
        ]
      : []),
    ...(name === "fika" || name === "outpost-fika"
      ? [
          [
            "tapAt",
            "(() => {const r=document.querySelector('#cat').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()",
          ],
          ...press("More"),
          ...(name === "outpost-fika"
            ? [...press("get an outpost?"), until(button("Show me"), "Fika did not answer")]
            : []),
          ["wait", 400],
        ]
      : []),
    ...(name === "notices"
      ? [until('document.querySelector("#banner:not([hidden]),[data-book=notices][data-n]")', "No Outposts notice")]
      : []),
    ...(name === "clerk" || route || name === "projects"
      ? [
          [
            "eval",
            `(() => {
            if (!document.querySelector(".study-chart")) document.querySelector(".study-scale[aria-label='Zoom in']")?.click();
            const pick = document.querySelector(".study-ready, .goal-index select, .study-index select");
            if (!pick) return true;
            const projects = ${name === "projects"};
            const action = projects ? "Take" : "Study";
            const ids = Array.from(pick.options, o => o.value).filter(Boolean);
            if (projects) {
              const available = [...document.querySelectorAll(".goal .gh")].filter(h =>
                [...h.querySelectorAll("button")].some(b => b.innerText.trim() === action));
              if (!ids.includes("crates") || available.length !== ids.length) throw new Error("Missing projects");
            }
            for (const id of [...ids, projects ? "crates" : "clerk"]) {
              pick.value = id;
              pick.dispatchEvent(new Event("change"));
              const card = document.querySelector((projects ? '[data-goal=' : '[data-research=') + id + ']');
              const button = [...card.querySelectorAll("button")].find(b => b.innerText.trim() === action);
              const r = button.getBoundingClientRect();
              if (!button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
                throw new Error(id + " is out of reach");
            }
            return true;
          })()`,
          ],
          ["wait", 300],
        ]
      : []),
    ...(name === "research-keel"
      ? [
          ["eval", `(document.querySelector("[data-step=foundry]")?.click(), true)`],
          until(
            `!document.querySelector(".study-page") || document.querySelector("[data-research=foundry] .study-reading .k-chip")`,
            "Missing stage on the foundry",
          ),
          ["wait", 300],
        ]
      : []),
    ...(name === "research-glass" || name === "research-clock"
      ? [
          [
            "eval",
            `(() => {
            const tier = document.querySelector(".study-tier");
            tier.value = "${name === "research-clock" ? 4 : 2}";
            tier.dispatchEvent(new Event("change"));
            const target = document.querySelector("[data-step=${name === "research-clock" ? "clockmaking" : "windows"}]");
            if(document.querySelector(".study-chart")) {
              const find=document.querySelector(".study-find");
              find.value=target.querySelector(".study-name").textContent;
              find.dispatchEvent(new Event("input"));
              // An earlier book may find a tool with the same name first.
              for(let i=0;i<10 && target.getAttribute("aria-pressed")!=="true";i++)
                find.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter"}));
              if(target.getAttribute("aria-pressed")!=="true")throw Error("Did not reach the selected study");
              find.value="";
              find.dispatchEvent(new Event("input"));
              if (${name === "research-clock"}) {
                const zoom=document.querySelector(".study-scale[aria-label='Zoom in']");
                for(let i=0;i<5;i++)zoom.click();
              }
            } else {
              target.click();
              target.scrollIntoView({block:"center",inline:"center"});
            }
            return true;
          })()`,
          ],
          ["wait", 300],
        ]
      : []),
    ...(name === "research-end"
      ? [
          [
            "eval",
            `((document.querySelector(".study-scale[aria-label='Fit the whole tree']") ?? document.querySelector(".study-scale[aria-label='Zoom out']"))?.click(), true)`,
          ],
          ["wait", 300],
        ]
      : []),
    ...(route
      ? [
          [
            "eval",
            `(() => {
              const find = document.querySelector(".study-find");
              if (!find) {
                document.querySelector("[data-research=launchpad]").scrollIntoView({block:"center"});
                return true;
              }
              find.value = document.querySelector("[data-step=launchpad] .study-name")?.textContent ?? "launch pad";
              find.dispatchEvent(new Event("input"));
              if (${name === "research-road"}) (document.querySelector(".study-scale[aria-label='Fit the whole tree']") ?? document.querySelector(".study-scale"))?.click();
              return true;
            })()`,
          ],
          until('document.querySelector("[data-research=launchpad]")', "Did not find the launch pad"),
          ["wait", 300],
        ]
      : []),
    ...(name === "workshop"
      ? [
          [
            "eval",
            `(() => {
              const make = () => document.querySelector(".k-info-setting select");
              if (!make()) return true;
              const choice = () => make().selectedOptions[0].textContent;
              const original = choice();
              const browse = document.querySelector(".k-info-row select");
              const recipe = [...browse.options].find(o => o.value === "recipe:${F.item("beacon")}");
              browse.value = recipe.value;
              browse.dispatchEvent(new Event("change"));
              if (!document.querySelector('.k-info.pinned [data-ref="item:${F.item("beacon")}"]')) throw Error("Recipe did not open");
              clock.back();
              if (choice() !== original) throw Error("Reading changed what the Workshop makes");
              for (const name of [${JSON.stringify(F.ITEM_INFO[F.item("beacon")]?.name)}, original]) {
                const pick = make();
                pick.value = [...pick.options].find(o => o.textContent === name).value;
                pick.dispatchEvent(new Event("change"));
                clock.run(0);
                if (choice() !== name) throw Error("Workshop did not take the recipe");
              }
              document.querySelector('.k-info.pinned :is(.k-info-glance, .said) [data-ref="item:${F.item("lantern")}"]').click();
              if (!document.querySelector('.k-info.pinned [data-ref="recipe:${F.item("lantern")}"]')) throw Error("No recipe from the Workshop's lanterns");
              clock.back();
              clock.card("workshop", ${w < 660});
              return true;
            })()`,
          ],
          ["wait", 300],
        ]
      : []),
    ...(view === recipe
      ? [
          [
            "eval",
            `(document.querySelector('[data-research=brassfolio] .gl-what[data-ref$=":${F.item("brass")}"]').scrollIntoView({block:"center"}),true)`,
          ],
          ["wait", 300],
          [
            "tapAt",
            `(() => {
            const r = document.querySelector('[data-research=brassfolio] .gl-what[data-ref$=":${F.item("brass")}"]').getBoundingClientRect();
            return {x:r.x+r.width/2,y:r.y+r.height/2};
          })()`,
          ],
          until('document.querySelector(".k-info.pinned")', "Brass folio did not pin"),
          ["wait", 400],
        ]
      : []),
    ...(name === "ingredient"
      ? [
          [
            "tapAt",
            `(() => {
              const gear = document.querySelector('.k-info.pinned [data-ref="item:${F.item("gear")}"]');
              gear.scrollIntoView({block:"nearest"});
              const r = gear.getBoundingClientRect();
              return {x:r.x+r.width/2,y:r.y+r.height/2};
            })()`,
          ],
          until('document.querySelector(".k-info.pinned")?.innerText.includes("Depot pays")', "Missing the gear price"),
          ["wait", 400],
        ]
      : []),
    ...(name === "plans"
      ? [
          ["eval", `(document.querySelector('[data-research=planchest]').scrollIntoView({block:'center'}),true)`],
          ["wait", 300],
          [
            "tapAt",
            `(() => {
            const r = [...document.querySelectorAll('[data-research=planchest] .gl-what')].at(-1).getBoundingClientRect();
            return {x:r.x+r.width/2,y:r.y+r.height/2};
          })()`,
          ],
          until('document.querySelector(".k-info.pinned")', "Plan chest did not pin"),
          ["wait", 400],
        ]
      : []),
    ...(view.stage === "input" ? feedSteps(i === 0) : []),
    ...(view === landing
      ? [
          ["tapAt", "(() => {const {x,y}=works.where('leapfrog')[0];return works.page(x+2,y)})()"],
          until(button("Clear this line"), "The landing did not pin"),
          ["wait", 420],
          ...press("Clear this line"),
          ["hoverAt", "({x:1,y:1})"],
          until(`!${button("Clear this line")} && ${button("Clear ")}`, "The clear count did not appear"),
          ...(readsQuestion
            ? [
                tapElement(button("Clear ")),
                [
                  "eval",
                  `(() => {
                    if (${button("Clear this line")} || ${button("Clear ")}?.getAttribute("aria-disabled") !== "true")
                      throw Error("A quick second press must leave the count dim and the line full");
                    if (document.querySelector(".k-info.peek")) throw Error("A blocked press opened a tip");
                    return true;
                  })()`,
                ],
              ]
            : []),
        ]
      : []),
    ...(view.piece && (i === 0 || reframe)
      ? [
          ["tapAt", `(() => {const {x,y}=${picturePiece(view.piece)};return window.openingTap = works.page(x,y)})()`],
          until(
            button(view.piece === "house" ? "Show me how" : view.piece === "sorter" ? "Rotate" : "Remove"),
            `${view.piece} card did not open`,
          ),
          ...(name === "mill-tap" ? [secondTap] : []),
          ["hoverAt", "({x:1,y:1})"],
          ["wait", 450],
        ]
      : []),
    ...(hasCartOrder
      ? [...press("Max"), until(button("Buy "), "The loading dock has no quote"), ["hoverAt", "({x:1,y:1})"]]
      : []),
    // Show the buyer, prices and the fixed cart controls together on both phone sheets.
    ...(hasCartOrder && w < 660
      ? [
          [
            "eval",
            `(document.querySelector(".k-info.pinned ${hasTrip ? ".trade-town" : ".k-info-stats"}").scrollIntoView({block:"start"}), true)`,
          ],
        ]
      : []),
    // One scroll, before the framing pass which can adjust a changing card.
    ...(name === "crate-end"
      ? [
          ["eval", '(document.querySelector(".k-info.pinned .k-info-mid").scrollBy(0, 480), true)'],
          ["wait", 300],
        ]
      : []),
    ...(name === "crate" && i === 0
      ? [
          ...press("Open it"),
          until(
            `${button("Shut it")} && !document.querySelector('.k-info.pinned [data-ref^="item:"]')`,
            "The crate did not empty",
          ),
        ]
      : []),
    ...(name === "test-flights" && w < 660
      ? [
          ["eval", '(document.querySelector(".k-info.pinned .k-info-stats").scrollIntoView({block:"center"}),true)'],
          ["wait", 300],
        ]
      : []),
    ...(name === "pad" && w < 660
      ? [
          [
            "eval",
            `(() => {
              const rows = document.querySelectorAll(".k-info.pinned :is(.k-info-stat,.k-info-block)");
              [...rows].find(e=>e.textContent.startsWith("Inputs")).scrollIntoView({block:"center"});
              return true;
            })()`,
          ],
          ["wait", 300],
        ]
      : []),
    ...(name === "study-goods" && i === 0
      ? [
          ["tapAt", "(() => {const {x,y}=works.where('study')[0];return works.page(x,y)})()"],
          until(
            `${button("Takes goods")} && !document.querySelector(".k-info.pinned")?.getAnimations().length`,
            "Study card still opening",
          ),
          ...press("Takes goods"),
          until(button("Folios only"), "Study did not switch to goods"),
          ["hoverAt", "({x:1,y:1})"],
          ["wait", 450],
        ]
      : []),
    // On a phone keep the finger's sheet. A mouse press would leave a
    // hover tip over the controls the picture is meant to show.
    ...(name === "splitter" && w >= 660 ? [...press("Rotate"), ["wait", 400]] : []),
    ...(view.stage === "bench" ? turnBench(i === 0, w < 660) : []),
    ...(view.lesson ? lessonCard(view.lesson) : []),
    ...(view.commission?.detail
      ? [
          tapElement(`document.querySelector('${view.visible}')`),
          until(
            `document.querySelector('${card}[data-kit-card="node:${view.commission.goal}"]')`,
            "No commission card",
          ),
          ["wait", 300],
        ]
      : []),
    ...(name === "goods-buyer"
      ? [
          tapElement(`document.querySelector('.c-builds [data-ref="item:${F.item("hull")}"]')`),
          until(
            `document.querySelector('${card}[data-kit-card="item:${F.item("hull")}"]')`,
            "No card for Saltby's building good at " + w,
          ),
          ["wait", 300],
        ]
      : []),
    ...(name === "bench-lesson" ? [until('works.state().nudge === "bench"', "No Bench lesson")] : []),
    ...(view.stage === "depot" ? depotSteps(i === 0) : []),
    ...(name === "take-home" && i === 0
      ? [
          ...press("Take for"),
          ...press("Build here"),
          ...press("Build at home"),
          until('document.querySelector(".c-dock").innerText.includes("Your home.")', "Not back home"),
          ["wait", 1200],
        ]
      : []),
    ...(name === "next-study"
      ? [
          [
            "eval",
            `(document.querySelector('.goal:has([data-goal=townlight]) .gl-note').scrollIntoView({block:'center'}),true)`,
          ],
          ["wait", 300],
        ]
      : []),
    ...(name === "study-tier"
      ? [
          [
            "eval",
            `(document.querySelector('.goal:has([data-goal=lanterns]) .gl-end:has(.k-bar) .gl-n').scrollIntoView({block:'center'}),true)`,
          ],
          ["wait", 300],
        ]
      : []),
    ...(name === "drawing"
      ? [
          [
            "eval",
            `(document.querySelector('#panel [data-goal="drawing"]').closest('.goal').scrollIntoView({block:'center'}),true)`,
          ],
          ["wait", 300],
        ]
      : []),
    ...(name === "research-line" && w < 660
      ? [
          ["eval", '(document.querySelector(".study-menu[aria-expanded=false]")?.click(),true)'],
          until('document.querySelector(".study-line .study-later")?.offsetHeight', "The research queue did not open"),
        ]
      : []),
    ...(name === "research-route" && w < 660
      ? [["eval", '(document.querySelector(".study-more[aria-expanded=false]")?.click(),true)']]
      : []),
    ...(name === "research-clock" && w < 660
      ? [
          until(
            `!document.querySelector(".study-more") || (document.querySelector(".study-caption")?.offsetHeight && !document.querySelector(".study-detail .gh-what")?.offsetHeight && !document.querySelector(".study-selected")?.offsetHeight)`,
            "The selected study repeats below its close-up",
          ),
        ]
      : []),
    ...(measured && gateTour
      ? [
          ["eval", "works.player()"],
          [
            "eval",
            `works.record(4000).then(({rows}) => ({
        width: innerWidth, frames: rows.length, fps: 1000*rows.length/rows.reduce((n,r)=>n+r.dt,0),
        max: Math.max(...rows.map(r=>r.dt)), over50: rows.filter(r=>r.dt>50).length, resting: rows.some(r=>r.resting), lowered: rows.some(r=>r.lowered)
      }))`,
          ],
        ]
      : []),
    ...(measured && !checkUndo(w) ? [["eval", measured]] : []),
    ...((hasBook || canvasSpeech) && (name === "field-hunt" || name === "field-dodge")
      ? [
          until(
            canvasSpeech
              ? 'document.querySelector("#words").textContent.includes("Charge")'
              : 'document.querySelector(".field-warning")?.innerText.includes("Charge")',
            "No charge at the clearing",
          ),
          ...(name === "field-dodge"
            ? [
                until(
                  canvasSpeech
                    ? '!document.querySelector("#words").textContent.includes("Charge")'
                    : '!document.querySelector(".field-warning")?.innerText.includes("Charge")',
                  "Charge never started",
                ),
                ["key", "q", "KeyQ"],
                ["wait", 340],
              ]
            : [["wait", 610]]),
        ]
      : []),
    ["shot", `ui-${w}x${h}`],
    ...(preview || (measured && !checkUndo(w))
      ? []
      : [["eval", checkUndo(w) ? `(window.roomFit = ${measure}, true)` : measure]]),
    ...(name === "phone-drawer" && hasDrawer && w < 660 ? [tapElement('document.querySelector("#more-books")')] : []),
    ...(gateTour ? gatePictures(w, i) : []),
    ...(!preview && process.env.LEAF_PICTURE_CARDS === "1" ? cardPictures(`${w}x${h}`, view.frame) : []),
    ...(process.env.LEAF_PICTURE_CARDS === "1" && w === 360 && h === 640 ? samplePictures(`${w}x${h}`) : []),
    ...(name === "goods-buyer"
      ? [...press("Saltby"), until('!document.querySelector(".k-info.pinned")', "Still on the good")]
      : []),
    ...(name === "splitter-dock" && w < 660 ? turnSplitter() : []),
    ...(readsQuestion
      ? [
          until(`${button("Clear ")}?.getAttribute("aria-disabled") === null`, "The question did not light up"),
          // All four sizes share this load. Spend it only on the last one.
          ...(i === widths.length - 1
            ? [...press("Clear "), until(button("Clear this line"), "Clear did not empty the line")]
            : []),
        ]
      : []),
    ...(hasLand && name === "land" ? findLand() : []),
    ...(hasLand && name === "room"
      ? [
          [
            "eval",
            `(() => {
              const mid = document.querySelector(".k-info.pinned .k-info-mid");
              const cue = mid.parentElement.querySelector(".k-info-cue");
              const more = mid.scrollTop + mid.clientHeight < mid.scrollHeight - 2;
              if (more !== !!cue?.offsetHeight) throw Error("The card should say when there is more to scroll to");
              const study = mid.querySelector('[data-ref^="node:"]');
              mid.scrollTop = mid.scrollHeight;
              const box = mid.getBoundingClientRect();
              const row = study?.getBoundingClientRect();
              if (!row || row.top < box.top - 1 || row.bottom > box.bottom + 1)
                throw Error("Cannot reach the study that unlocks this plot");
              mid.scrollTop = 0;
              return true;
            })()`,
          ],
        ]
      : []),
    ...(checkUndo(w) ? tryCoveredUndo(w, h) : []),
    ...(hasQuote && i === widths.length - 1 ? followQuote() : []),
    ...(hasTrip && i === widths.length - 1 ? followCart() : []),
    ...(hasEnds && (w === 1440 || w === 360) ? followDocks() : []),
    ...(hasFreight && (w === 1440 || w === 360) ? followFreight() : []),
    ...(hasSources && (w === 1440 || w === 360) ? followSources(i === widths.length - 1) : []),
    ...(hasPrices && i === widths.length - 1
      ? [
          tapElement(`document.querySelector('.c-picking .cart-sale [data-ref="item:${F.item("stone")}"]')`),
          until(
            `document.querySelector('.k-info.pinned[data-kit-card="item:${F.item("stone")}"]')`,
            "No card for the waiting cargo",
          ),
          tapElement("document.querySelector('.k-info.pinned [aria-label=\"Close\"]')"),
          until('document.querySelector(".c-picking .trade-town")', "Closing the good lost the dock"),
          tapElement('document.querySelector(".c-picking .trade-town")'),
          until(
            '!document.querySelector(".c-picking") && document.querySelector(".c-dock .c-orders, .c-dock .c-builds")?.offsetHeight',
            "No buyer card",
          ),
        ]
      : []),
    ...(hasLand && name === "clearing"
      ? [
          [
            "eval",
            `(() => {
              const clearing = document.querySelector('.clearing [data-ref^="plot:"]');
              const queued = document.querySelector('.queue .q-row[data-plot]');
              if (!clearing || document.querySelector('.queue .q-row > .k-row [data-ref="' + clearing.dataset.ref + '"]'))
                throw Error("The current clearing has its own card above the queue");
              if (!queued?.querySelector('[data-ref="plot:' + queued.dataset.plot + '"]') ||
                  queued.querySelectorAll('[data-ref^="item:"]').length !== 2)
                throw Error("The queued plot and both goods need their cards");
              return true;
            })()`,
          ],
        ]
      : []),
    ...(name === "history" && hasHistory && w < 660 ? putBeltBack() : []),
    ...(name === "fika" || name === "outpost-fika" ? press("Never mind") : []),
  ]);
}

async function take(browser: string, url: string, plan: Step[]): Promise<void> {
  const dir = join(to, browser);
  mkdirSync(dir, { recursive: true });
  const first = widths[0];
  if (!first) throw new Error("No widths");
  const results = preview ? undefined : join(dir, "results.ndjson");
  if (browser === "firefox") return shootFirefox(url, plan, dir, results);
  const file = join(dir, "steps.json");
  await Bun.write(file, JSON.stringify(plan));
  const child = Bun.spawn([process.execPath, join(repo, "packages/kit/tools/drive.ts"), url, dir, file], {
    env: {
      ...process.env,
      DRIVE_PORT: String(freePort()),
      DRIVE_SIZE: `${first[0]}x${first[1]}`,
      DRIVE_DPR: String(first[2]),
      DRIVE_PACED: "1",
    },
    stdout: results ? Bun.file(results) : "ignore",
    stderr: preview ? "ignore" : "inherit",
  });
  if ((await child.exited) !== 0) throw new Error("Chromium failed");
}

async function shoot(browser: string, view: Scene, url?: string): Promise<void> {
  if (url) return take(browser, entry === "factory" ? url + "?designs" : url, steps(view, 0));
  const sharedInn = name === "city-inn" && (await Bun.file(join(tree, "apps/api/src/live/street.ts")).exists());
  const flags = sharedInn
    ? ["--inn", "--crowd", "1"]
    : hallVisit
      ? ["--admin"]
      : name === "top-yards"
        ? ["--crowd", "1"]
        : [];
  const distant = outer.get(name);
  if (distant) flags.push(...(await outerRegion(distant.region)));
  const { base, stop } = await serve(tree, site, path, flags, view.stage === "free" || view.stage === "holding");
  try {
    const { at, focus, outward } = await prepare(base, view.stage);
    if (hallVisit) await stageThanks(base, name === "thanks-long");
    await take(
      browser,
      `${base}/sign-in?return_to=${encodeURIComponent(base + path + (hasCity ? "?at=city" : view === phonePlot ? "?designs" : ""))}`,
      steps(view, at, focus, outward),
    );
  } finally {
    await stop();
  }
}

if (entry === "inns") {
  const gallery = join(tree, "apps/works/review/inns.ts");
  if (!(await Bun.file(gallery).exists())) await Bun.write(gallery, Bun.file(join(import.meta.dir, "inns.ts")));
}
const page = standalone ? await servePage(entry, site, join(tree, "apps/works")) : null;
try {
  if (!preview && !page) build();
  const results = await Promise.allSettled(browsers.split(",").map((b) => shoot(b, scene, page?.url ?? preview)));
  for (const r of results) if (r.status === "rejected") throw r.reason;
} finally {
  await page?.stop();
}
