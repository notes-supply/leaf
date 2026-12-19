/** ./leaf journeys. Stage once before opening Town. From here on only the browser delivers input. */
/* oxlint-disable no-await-in-loop -- a visit is ordered */
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";

import { POST_PAY, postGoods } from "@sequoia-leaf/core";
import { FULL_STREET } from "@sequoia-leaf/core/keepers.ts";
import { boxesAt } from "@sequoia-leaf/country/city/squares.ts";
import * as F from "@sequoia-leaf/factory";
import { crowdName } from "@sequoia-leaf/factory/test/crowd.ts";
import { benchBlock } from "@sequoia-leaf/factory/test/designed.ts";
import { supplied } from "@sequoia-leaf/factory/test/goals.ts";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { coinsText, timeText, whole } from "@sequoia-leaf/kit/say.ts";
import { readWorld } from "@sequoia-leaf/world";

import { startup } from "../../../packages/kit/tools/journey-start.ts";
import { button, centre, type Journey, starting, watchPresses } from "../../../packages/kit/tools/journey.ts";
import { POST_NAME } from "../src/country/passengers.ts";
import { itemRef, machineRef, recipeRef } from "../src/ui/refs.ts";
import { chargeVisit, chargeYard } from "./charge.ts";
import { finishCommission, inspectCommission, inspectSideOrders, oneBeltShort, sideOrders } from "./commissions.ts";
import { frameScreen, frameTraffic, frameVisit, watchGaps } from "./field-frames.ts";
import { goods, goodsYard } from "./goods.ts";
import { growerLine, inspectGrower } from "./grower.ts";
import { heatVisit, heatYard } from "./heat.ts";
import { bring as bringOnPhone, lesson } from "./lesson.ts";
import { link, opening, pinned, placed, reveal } from "./line.ts";
import { makers, makingThings } from "./makers.ts";
import { olderHoist, orbitalYard } from "./orbit.ts";
import { buildAndClock, buyPlot, phoneBooks, phoneHistory, phoneTools, pressBook } from "./phone-work.ts";
import { inspectPlot } from "./plot-links.ts";
import { powerVisit, powerYard } from "./power.ts";
import { crossRelease, crossTogether, recording, togetherRecording } from "./rollout.ts";
import {
  backedUpCrate,
  cartStopLine,
  dockQueue,
  followCartStop,
  followCrate,
  joiner,
  joinerYard,
  routesYard,
  routing,
} from "./routing.ts";
import { beforeTenth, freePort, placeHome, serve, stage, stageThanks } from "./stage.ts";
import { banks, stalls } from "./stalls.ts";
import { inspectStudy } from "./study.ts";
import { inspectTunnel, layTunnel } from "./tunnel.ts";

const frame = 'document.querySelector("iframe.door-frame")';
const pickupVisit = process.env.LEAF_JOURNEY_PART === "town-pickup";
const buyersVisit = process.env.LEAF_JOURNEY_PART === "buyers";
const phoneVisit = process.env.LEAF_JOURNEY_PART === "phone";
const plotsVisit = process.env.LEAF_JOURNEY_PART === "plots";
const sideOrdersVisit = process.env.LEAF_JOURNEY_PART === "side-orders";
const commissionsVisit = process.env.LEAF_JOURNEY_PART === "commissions";
const crateVisit = process.env.LEAF_JOURNEY_PART === "crate";
const millVisit = process.env.LEAF_JOURNEY_PART === "mill";
const lessonVisit = process.env.LEAF_JOURNEY_PART === "lesson";
const studyVisit = process.env.LEAF_JOURNEY_PART === "study";
const goodsVisit = process.env.LEAF_JOURNEY_PART === "goods";
const makersVisit = process.env.LEAF_JOURNEY_PART === "makers";
const joiningPhone = process.env.LEAF_JOURNEY_PART === "joining";
const joiningVisit = joiningPhone || process.env.LEAF_JOURNEY_PART === "joining-desktop";
const joinerVisit = process.env.LEAF_JOURNEY_PART === "joiner";
const cartStopVisit = process.env.LEAF_JOURNEY_PART === "cart-stop";
const routingVisit = process.env.LEAF_JOURNEY_PART === "routing";
const charging = process.env.LEAF_JOURNEY_PART === "charge";
const growerVisit = process.env.LEAF_JOURNEY_PART === "grower";
const heatLines = process.env.LEAF_JOURNEY_PART === "heat";
const tunnelVisit = process.env.LEAF_JOURNEY_PART === "tunnel";
const powerLines = process.env.LEAF_JOURNEY_PART === "power";
const stallsVisit = process.env.LEAF_JOURNEY_PART === "stalls";
const phoneTree = process.env.LEAF_JOURNEY_PART === "phone-tree";
const hallVisit = process.env.LEAF_JOURNEY_PART === "hall";
const phone = phoneVisit
  ? 360
  : Number(
      process.env.LEAF_JOURNEY_PHONE ??
        (hallVisit ||
        crateVisit ||
        plotsVisit ||
        sideOrdersVisit ||
        commissionsVisit ||
        millVisit ||
        lessonVisit ||
        studyVisit ||
        stallsVisit ||
        joiningPhone ||
        joinerVisit ||
        cartStopVisit ||
        routingVisit ||
        charging ||
        growerVisit ||
        heatLines ||
        tunnelVisit ||
        powerLines ||
        goodsVisit ||
        makersVisit ||
        phoneTree ||
        buyersVisit ||
        pickupVisit
          ? 360
          : 0),
    );
const cityVisit = process.env.LEAF_JOURNEY_PART === "city";
const huntVisit = process.env.LEAF_JOURNEY_PART === "hunt";
const streetVisit = cityVisit || huntVisit || hallVisit;
const framesVisit = process.env.LEAF_JOURNEY_PART === "frames";
const neighbours = hallVisit ? 2 : framesVisit && process.env.LEAF_FRAMES_MAP ? 12 : 0;
const viewport = phone ? (phone === 360 ? "360x800" : "412x915") : "1920x1080";
async function enter(j: Journey): Promise<void> {
  // Aim after the letter rises. On a phone this used to put the dock's
  // Works shortcut directly under the finger when the letter went away.
  await j.until("welcome letter in place", 'document.querySelector("#arrival .letter")?.getAnimations().length === 0');
  if (phoneVisit && process.env.LEAF_JOURNEY_PICTURES) {
    await j.until("welcome lines", '!document.querySelector("#arrival .line:not(.in)")');
    await j.picture("letter-" + process.env.LEAF_JOURNEY_ENGINE);
  }
  await j.press("Into town");
  await j.until("the letter put away", '!document.querySelector("#arrival")');
  if (phoneVisit) await j.picture("dock-" + process.env.LEAF_JOURNEY_ENGINE);
}

async function enterYard(j: Journey): Promise<void> {
  await door(j);
  // The lessons and the first commission precede the Outposts notice.
  if (lessonVisit || pickupVisit) await j.until("the lesson yard", 'win.worksPieces?.("Gatherer").length === 3');
  else if (commissionsVisit || sideOrdersVisit || studyVisit || joiningVisit)
    await j.until("the tier book", centre('document.querySelector("button[data-book=tier]")'));
  else await welcome(j);
}

// The canvas exposes each painted sign as native fallback content. Use what it says
// to decide when to press the same key a traveller sees.
const ink = (label: string) =>
  `[...document.querySelectorAll("#words button")].find(b => b.textContent===${JSON.stringify(label)})`;
async function streetChoice(j: Journey, label: string) {
  const b = ink(label);
  await j.until(label, "!!" + b, 30000);
  const key = await j.read(b + '.getAttribute("aria-keyshortcuts")');
  if (typeof key !== "string" || !key) throw Error("No key shown for " + label);
  await j.input("key", key.toLowerCase());
}

async function door(j: Journey): Promise<void> {
  await j.press("The Works");
  await j.press("Go in");
  await j.until("the Town door", frame, 4000);
  await j.until("Town accepts input in the Works", `window.town.door()==="inside" && !${frame}.inert`, 20000);
  if (!(await j.read("window.firstYard"))) throw Error("The first playable picture was not my yard");
  await j.until(
    "Works visible inside Town",
    `${frame}.contentWindow.worksScreenAt && !${frame}.getAnimations().length`,
    20000,
  );
  j.inside = true;
}

async function cityWalk(j: Journey): Promise<void> {
  await j.press("Map", button("Map", "#corner .map-out"));
  await j.until(
    "Guild City and my yard on one map",
    `${centre(button("Back", "#corner .map-out"))} && win.worksSigns().some(s=>s.of.town!==undefined) && win.worksSigns().some(s=>s.of.site!==undefined)`,
  );
  await steadyCamera(j, "the shared map");
  const from = await j.point("({x:Math.round(win.innerWidth*0.32),y:Math.round(win.innerHeight*0.63)})");
  const pin = "win.worksScreenAt(1965,1816)";
  const gate = await j.point(pin);
  await j.input("down", from.x, from.y);
  await j.input("move", from.x + 63, from.y);
  await j.input("up", from.x + 63, from.y);
  await j.until(
    "the street stays where it was dragged",
    `${pin}.x > ${gate.x + 40} && ${centre(button("Back", "#corner .map-out"))}`,
  );
  await j.press("Back", button("Back", "#corner .map-out"));
  await j.until("the walker at the West Gate", "!!" + ink("Enter The Nightjar"));
  await steadyCamera(j, "through the gate");
  await j.tap("Read the signpost", await j.point("win.worksScreenAt(1962.25,1816.125)"));
  await streetChoice(j, "The Nightjar");
  await j.until("Nell sweeping behind the counter", "!!" + ink("Talk to Nell"));
  await j.input("key", "e");
  await streetChoice(j, "What's upstairs?");
  await j.until("Nell tells me about the top room", 'document.querySelector("#words").textContent.includes("Bea")');
  await j.input("key", "Escape");
  // The click goes to the stairs inside the inn in country coordinates.
  const at = (x: number, y: number) => `win.worksScreenAt(${x},${y})`;
  await j.tap("Climb to the guest rooms", await j.point(at(1968.3, 1805.5)));
  await j.until("the guest rooms", "!!" + ink("Downstairs"));
  await j.tap("Walk down the stairs", await j.point(at(1968.3, 1807.1)));
  await j.until("back on the ground floor", "!!" + ink("Upstairs"));
  await j.tap("Step out of the Nightjar", await j.point(at(1965, 1812)));
  await j.until("back outside", "!!" + ink("Enter The Nightjar"));
  await j.tap("Read the signpost", await j.point(at(1962.25, 1816.125)));
  for (const choice of ["West Gate Garage", "Fit the engine", "Juniper", "Drive Ridge buggy"])
    await streetChoice(j, choice);
  await j.until("behind the wheel", "!!" + ink("Park"));
  const bay = at(1976, 1828.625) + ".x";
  const before = Number(await j.read(bay));
  await j.input("keyDown", "w");
  try {
    await j.until("heading east along the road", bay + "<" + (before - 120));
  } finally {
    await j.input("keyUp", "w");
  }
  await j.input("key", "e");
  await j.until("beside the parked buggy", "!!" + ink("Drive Ridge buggy"));
  await j.press("My yard", button("My yard", "#corner .way-home"));
  await welcome(j);
}

async function firstHunt(j: Journey): Promise<void> {
  await j.press("Equipment", button("Equipment", "#books button"));
  await j.press("Hunts", button("Hunts", "#panel button"));
  await j.press(
    "Briar Hollow",
    '[...document.querySelectorAll("#panel button")].find(b=>b.innerText.startsWith("Briar Hollow"))',
  );
  await j.until("at the sign outside Briar Hollow", "!!" + ink("Read the Briar Hollow sign"), 30000);
  await j.input("key", "e");
  await streetChoice(j, "Enter clearing");
  await j.until("inside the flags", "!!" + ink("Strike"));
  const home = "document.querySelector('#words [aria-keyshortcuts=\"V\"]')";
  await j.input("keyDown", "f");
  try {
    await j.until("a sample for a maker", "!!" + home, 15000);
  } finally {
    await j.input("keyUp", "f");
  }
  await j.input("key", "v");
  await streetChoice(j, "Show samples");
  await streetChoice(j, "Burr shell");
  await streetChoice(j, "View sketches");
  await j.until(
    "the maker sent the sketches to Research",
    'document.querySelector("#panel").innerText.includes("Sketches sent")',
  );
  await j.input("key", "Escape");
  await j.press("My yard", button("My yard", "#corner .way-home"));
  await welcome(j);
}

async function welcome(j: Journey): Promise<void> {
  const letter = 'document.querySelector("#letter:not([hidden])")';
  const banner = 'document.getElementById("banner")'; // --ref before the Notices book
  const book = 'document.querySelector("[data-book=notices]")?.dataset.n';
  await j.until("welcome letter or Outposts notice", `${letter} || ${banner} || ${book}`);
  if (await j.read(`!!${letter}`, 2000, "could not read the welcome letter")) {
    await j.press("Back to work");
    await j.until("Outposts notice delivered", `${banner} || ${book}`);
  }
  if (await j.read(`!!${banner}`, 2000, "could not read the Outposts notice")) await j.press("Back to work");
}

async function leave(j: Journey): Promise<void> {
  const aim = await j.point(centre(button("Back to town")));
  j.inside = false;
  await j.tap("Back to town", aim);
  await j.until("the closed door", `!${frame} && window.town.door() === "town"`);
  // The door frame disappears before Town accepts keys, especially when several browsers share a GPU.
  await j.until("Town accepts keys", "window.town.mayAct?.() ?? (window.town.where().dark === 0)");
  const x = Number(await j.read("window.town.me().x"));
  await j.input("keyDown", "d");
  try {
    await j.until("Town walks east after the frame is gone", `window.town.me().x > ${x} + 2`, 1700);
  } finally {
    await j.input("keyUp", "d");
  }
}

// The camera probes project world coordinates without changing the camera.
const scale = "(win.worksScreenAt(1,0).x-win.worksScreenAt(0,0).x)";
const box = "win.worksYardBox()";
const onMap = 'document.body.classList.contains("on-map")';
const dock = ".c-buttons button";
const buildHere = centre(button("Build here", dock));
const take = 'document.querySelector(".c-buttons button")';
const testWorld = readWorld(await Bun.file(join(import.meta.dir, "../../../packages/world/data/world.json")).text());
const green = testWorld.sites.find((s) => s.kind === "outpost" && s.name === "Green Field");
if (!green) throw Error("No Green Field on the test map");
const gate = `win.worksScreenAt(${green.x + green.w / 2},${green.y + green.h / 2})`;

async function turnPiece(j: Journey, piece: "Belt" | "Splitter", west = 4): Promise<void> {
  // The crossing's gear belt goes four west once both pieces have been lifted.
  const spot = await j.point(`(({x,y})=>win.worksYardAt(x-${west},y+3))(win.worksPieces("Depot")[0])`);
  await j.press(piece);
  await j.input("tap", spot.x, spot.y);
  await j.until("piece placed", button(`Undo: ${piece}`));
  await j.input("key", "Escape");
  await j.until("empty hand", button(piece, 'button[aria-pressed="false"]'));
  await j.input("tap", spot.x, spot.y);
  // A paid piece also has its refund on the button.
  const remove =
    '[...document.querySelectorAll(".k-info.pinned button")].find(b => b.innerText.trim().startsWith("Remove"))';
  const rotate = button("Rotate", ".k-info.pinned button");
  await j.until(`${piece} card`, centre(rotate));
  const at = await j.point(centre(rotate));
  // Keep the mouse still while the empty side of the diagram moves round.
  for (let turn = 0; turn < (piece === "Splitter" ? 4 : 1); turn++) {
    await j.input("tap", at.x, at.y);
    if (piece === "Splitter") {
      const next = await j.point(centre(rotate));
      if (next.x !== at.x || next.y !== at.y) j.fail("Rotate moved between turns");
    }
  }
  if (west === 3) await j.picture("splitter-turned");
  await j.press("Remove", remove);
  await j.until("piece removed", `!(${remove})`);
  if (west === 3) await j.picture("splitter-gone");
}

/** Pick up where the first row removed its belt. Check the floor itself, as well as both presses. */
async function beltHistory(j: Journey): Promise<void> {
  const belts = 'win.worksPieces("Belt").length';
  const n = Number(await j.read(belts));
  const history = "#yard-history button:enabled";
  await j.press("Undo", button("Undo", history));
  await j.until("the belt returned", `${belts} === ${n + 1}`);
  await j.press("Redo", button("Redo", history));
  await j.until("the belt was removed again", `${belts} === ${n}`);
}

const sources = [
  [1, "ingot"],
  [-1, "deadfall"],
  // Keep the lid visit on its original tile on the 360 px sheet.
  [crateVisit ? -3 : -4, "gear"],
] as const;

/** Only the distant belt carries gears. Only the near belt can feed the mill. */
function crossing(y: F.Yard): void {
  const [x, z] = y.land.depot;
  function lay(dx: number, dy: number, k: F.Kind, dir: F.Dir): void {
    const build = F.build(y, k, x + dx, z + dy, dir, Infinity);
    if (!build.ok) throw Error(build.why);
  }
  for (const [dx, item] of sources) {
    lay(dx, 4, F.CRATE, 3);
    // The yard runs from staging, including browser startup and the walk through Town.
    F.setOpen(y, x + dx, z + 4, false);
    const r = F.holderOf(y, F.at(y, x + dx, z + 4));
    // One gear. Once it arrives the Arm can move to the mill without
    // carrying a second gear to a machine that cannot take it.
    for (let n = 0; n < (item === "gear" ? 1 : 80); n++) F.put(y.holders, r, F.item(item));
    if (item !== "gear" || phoneVisit || crateVisit) lay(dx, 3, F.BELT, 3);
    if (item !== "gear") lay(dx, 2, F.BELT, 3);
  }
  lay(4, 3, F.CRATE, 3);
  F.setOpen(y, x + 4, z + 3, false);
  lay(2, 3, F.MILL, 3);
  lay(2, 2, F.CRATE, 3);
  F.setOpen(y, x + 2, z + 2, false);
  if (crateVisit) backedUpCrate(y);
}

const crateHolds = (n: F.Item) => `document.querySelector('.k-info.pinned .k-info-rows [data-ref="${itemRef(n)}"]')`;

async function crateLid(j: Journey): Promise<void> {
  const crate = await j.point('(({x,y})=>win.worksYardAt(x-3,y+4))(win.worksPieces("Depot")[0])');
  await j.tap("Crate", crate);
  const gear = crateHolds(F.item("gear"));
  const open = button("Open it", ".k-info.pinned button");
  const shut = button("Shut it", ".k-info.pinned button");
  await j.until("one gear in the shut crate", `${gear} && ${centre(open)}`);
  const tileClear = `!document.elementFromPoint(${crate.x},${crate.y})?.closest(".k-info.pinned")`;
  if (!(await j.read(tileClear))) j.fail("The crate card covered the tap that opened it");
  const lid = await j.point(centre(open));
  await j.picture("crate-shut");
  await j.tap("Open it", lid);
  await j.until("the last gear left", `${shut} && !${gear}`);
  if (!(await j.read(tileClear))) j.fail("The empty crate card covered the first tap");
  const again = await j.point(centre(shut));
  await j.picture("crate-open");
  if (!(await j.read(`${button("Empty it", ".k-info.pinned button")}?.disabled`)))
    j.fail("Empty it should be disabled on an empty crate");
  if (!(await j.read(`${shut}?.contains(document.elementFromPoint(${lid.x}, ${lid.y}))`))) {
    j.fail(`The lid moved from ${lid.x},${lid.y} to ${again.x},${again.y}`);
    return;
  }
  await j.tap("Shut it", lid);
  await j.until("shut again", open);
  const middle = 'document.querySelector(".k-info.pinned .k-info-mid")';
  if (await j.read(`${middle}.scrollHeight > ${middle}.clientHeight + 1`)) {
    const head = await j.point(centre('document.querySelector(".k-info.pinned .k-info-head")'));
    await j.input("wheel", head.x, head.y, 480);
    await j.until("the crate scrolled", `${middle}.scrollTop > 0`);
    await j.picture("crate-end");
    const gap = await j.read(`new Promise(resolve => win.requestAnimationFrame(() => {
      const m = ${middle};
      resolve(m.scrollHeight - m.clientHeight - m.scrollTop);
    }))`);
    if (typeof gap !== "number") throw Error("No crate scroll position");
    if (gap > 1) j.fail(`The crate stopped ${gap} px short of the end`);
  }
  await j.press("Close", button("Close", ".k-info.pinned button"));
}

async function setLongArm(j: Journey): Promise<void> {
  await j.press("Reach");
  await j.until("the Arm in hand starts at 1 back and 2 ahead", `${chosenPickup(1)} && ${chosenDrop(2)}`);
  await j.press("4 tiles back", armPickup(4));
  await j.until("pickup 4", chosenPickup(4));
  await j.press("4 tiles ahead", armDrop(4));
  await sameArmRate(j, 4, "21.43");
}

async function sameArmRate(j: Journey, tiles: number, pace: string): Promise<void> {
  const rate = (button: string) => `${button}?.querySelector(".k-sub")?.textContent`;
  await j.until(
    `both ends at ${tiles} and ${pace} a minute on both buttons and the card`,
    `${chosenPickup(tiles)} && ${chosenDrop(tiles)} && ${rate(armPickup(tiles))}?.startsWith("${pace} /")
      && ${rate(armPickup(tiles))} === ${rate(armDrop(tiles))}
      && document.querySelector(".k-info.pinned .k-info-stats")?.textContent.includes(${rate(armPickup(tiles))})`,
  );
  await j.until(
    "the rates fit inside their buttons",
    `[...document.querySelectorAll(".k-info.pinned :is(.arm-pickup,.arm-reach) .k-sub")].every(sub=>{
      const r=sub.getBoundingClientRect(), b=sub.closest("button").getBoundingClientRect();
      return r.left>=b.left && r.right<=b.right && r.bottom<=b.bottom;
    })`,
  );
}

async function armAcross(j: Journey): Promise<void> {
  // From the depot, as `crossing` builds: the page has the yard as Leaf laid it, whatever else stands in it.
  const tile = (dx: number, dy: number) =>
    j.point(`(({x,y})=>win.worksYardAt(x+${dx},y+${dy}))(win.worksPieces("Depot")[0])`);
  const close = async () => {
    await j.input("key", "Escape");
    await j.until("card closed", '!document.querySelector(".k-info.pinned")');
  };
  // Reuse the splitter's tile for the far feeder. This belt points
  // straight into the pickup. The one feeding the mill runs past it.
  const feed = await tile(-4, 3);
  await j.press("Belt");
  await j.input("tap", feed.x, feed.y);
  await j.until("a belt four tiles west", button("Undo: Belt"));
  await close();
  for (const [dx, item] of sources) {
    const source = await tile(dx, 4);
    await j.input("tap", source.x, source.y);
    await j.until(`${item} in the source crate`, crateHolds(F.item(item)));
    await j.press("Open it");
    await j.until("crate open", button("Shut it"));
    await close();
  }
  await j.press("Arm");
  await setLongArm(j);
  await j.picture("arm-in-hand");
  await close();
  const at = await tile(0, 3);
  await j.input("move", at.x, at.y);
  await j.picture("leapfrog-aim");
  await j.input("tap", at.x, at.y);
  await j.until("Arm placed", button("Undo: Arm"));
  await j.input("key", "Escape");
  await j.until("empty hand", button("Arm", 'button[aria-pressed="false"]'));

  const receiver = await tile(4, 3);
  await j.input("tap", receiver.x, receiver.y);
  await j.until("a gear across both lines and the mill", crateHolds(F.item("gear")));
  await j.picture("arm-delivered");
  await close();
}

/** The belt and crate are four tiles away. The mill two tiles away is not the drop. */
async function followArm(j: Journey): Promise<void> {
  const base = await j.point('(({x,y})=>win.worksYardAt(x,y+3))(win.worksPieces("Depot")[0])');
  await j.tap("Arm", base);
  for (const [name, kind, n] of [
    ["Pickup belt", F.BELT, 1],
    ["Drop crate", F.CRATE, 2],
  ] as const) {
    await j.until("the Arm in the yard", placed(F.LEAPFROG));
    const end = `document.querySelector('.k-info.pinned .arm-line > span:nth-child(${n}) [data-ref^="tile:"]')`;
    const ref = await j.read(`${end}?.dataset.ref`);
    if (typeof ref !== "string") throw Error("No link to the " + name);
    await j.press(name, end);
    await j.until(name, `${pinned(ref)} && ${placed(kind)}`);
    if (kind === F.CRATE) await j.until("the delivered gear", crateHolds(F.item("gear")));
    await j.press("Back", button("Back", ".k-info.pinned button"));
  }
  await j.until("back at the Arm", placed(F.LEAPFROG));
  await j.press("Close", button("Close", ".k-info.pinned button"));
}

async function leapfrog(j: Journey): Promise<void> {
  const tile = (dx: number, dy: number) =>
    j.point(`(({x,y})=>win.worksYardAt(x+${dx},y+${dy}))(win.worksPieces("Depot")[0])`);
  const base = await tile(0, 3);
  await j.input("tap", base.x, base.y);
  await j.until("the placed Arm kept both ends", `${chosenPickup(4)} && ${chosenDrop(4)}`);
  await j.press("1 tile back", armPickup(1));
  await j.until("short pickup", chosenPickup(1));
  await j.input("key", "z");
  await j.until("Undo restored the pickup", chosenPickup(4));
  await j.input("key", "Escape");
  await j.until("closed before Redo", '!document.querySelector(".k-info.pinned")');
  await j.press("Redo", button("Redo", "#yard-history button:enabled"));
  const baseAgain = await tile(0, 3);
  await j.input("tap", baseAgain.x, baseAgain.y);
  await j.until("Redo takes from the near belt again", chosenPickup(1));
  await j.press("2 tiles ahead", armDrop(2));
  await j.until("drop at the mill", chosenDrop(2));
  await j.input("key", "Escape");
  // The mill has no other feed. Its first plank stays in the shut crate.
  const output = await tile(2, 2);
  await j.input("tap", output.x, output.y);
  await j.until("the mill's crate", button("Open it"));
  await j.until(
    "a plank from the mill",
    `document.querySelector('.k-info.pinned .k-info-rows [data-ref="${itemRef(F.item("plank"))}"]')`,
  );
  await j.picture("leapfrog");
  await j.input("key", "Escape");
  await j.until("card closed", '!document.querySelector(".k-info.pinned")');
}

const armSlot = (what: string) => button(what, ".k-info.pinned .k-info-pin");
const armPickup = (n: number) => `document.querySelector('.k-info.pinned .arm-pickup button:nth-child(${n})')`;
const chosenPickup = (n: number) => `${armPickup(n)}?.getAttribute("aria-checked")==="true"`;
const armDrop = (n: number) => `document.querySelector('.k-info.pinned .arm-reach button:nth-child(${n})')`;
const chosenDrop = (n: number) => `${armDrop(n)}?.getAttribute("aria-checked")==="true"`;

async function armBeside(j: Journey): Promise<void> {
  const base = await j.point('(({x,y})=>win.worksYardAt(x,y+3))(win.worksPieces("Depot")[0])');
  await j.input("tap", base.x, base.y);
  await j.until("the Arm feeding the mill", `${chosenPickup(1)} && ${chosenDrop(2)}`);
  await j.press("1 tile ahead", armDrop(1));
  await sameArmRate(j, 1, "75");
  await j.picture("arm-beside");
  await j.input("key", "Escape");
  await j.until("card closed", '!document.querySelector(".k-info.pinned")');
}

/** Start with the short Arm that fed the mill. Change each setting on its
 * own, take Another, then open the new Arm and check both settings travelled. */
async function armSettings(j: Journey): Promise<void> {
  const at = (dy: number) => j.point(`(({x,y})=>win.worksYardAt(x,y+${dy}))(win.worksPieces("Depot")[0])`);
  const gear = `${armSlot("Gear")}?.classList.contains("lit")`;
  const base = await at(3);
  await j.input("tap", base.x, base.y);
  await j.until("the Arm starts at 1", chosenDrop(1));
  await j.press("2 tiles back", armPickup(2));
  await j.until("pickup 2", chosenPickup(2));
  await j.press("3 tiles back", armPickup(3));
  await j.until("pickup 3", chosenPickup(3));
  await j.press("4 tiles back", armPickup(4));
  await j.until("pickup 4", chosenPickup(4));
  await j.press("3 tiles ahead", armDrop(3));
  await j.until("drop 3", chosenDrop(3));
  await j.press("4 tiles ahead", armDrop(4));
  await j.until("drop 4", chosenDrop(4));
  await j.press("Gear", armSlot("Gear"));
  await j.until("gears only", gear);
  await j.picture("arm-choice");
  const selected = itemRef(F.item("gear"));
  await j.press("Only this item", link(selected, ".k-info-note"));
  await j.until("the selected good", pinned(selected));
  await j.picture("arm-selected");
  await j.press("Back", button("Back", ".k-info.pinned button"));
  await j.until("back to the same Arm", `${chosenPickup(4)} && ${chosenDrop(4)} && ${gear}`);
  const rotate = centre(button("Rotate", ".k-info.pinned button"));
  const atTurn = await j.point(rotate);
  for (const dir of ["north", "east", "south", "west"]) {
    await j.input("tap", atTurn.x, atTurn.y);
    await j.until(
      "pick up to the " + dir,
      `document.querySelector('.k-info.pinned .arm-pickup')?.getAttribute("aria-label")?.endsWith("${dir}")`,
    );
    const next = await j.point(rotate);
    if (next.x !== atTurn.x || next.y !== atTurn.y) j.fail("Rotate moved between Arm turns");
    await j.picture("arm-turn-" + dir);
  }
  await j.press("Any item");
  await j.until("no item set", `!${gear} && ${chosenDrop(4)}`);
  await j.input("key", "z");
  await j.until("Undo restored Gear", gear);
  await j.picture("arm-undo");
  await j.press("Another");
  await j.until("Arm in hand", button("Arm", 'button[aria-pressed="true"]'));
  const other = await at(4);
  await j.input("move", other.x, other.y);
  await j.picture("arm-another");
  await j.input("tap", other.x, other.y);
  await j.until("two Arms", 'win.worksPieces("Arm").length === 2');
  await j.input("key", "Escape");
  await j.input("tap", other.x, other.y);
  await j.until("Another kept both ends and Gear", `${chosenPickup(4)} && ${chosenDrop(4)} && ${gear}`);
  await j.picture("arm-copy");
  await j.input("key", "Escape");
  await j.input("key", "z");
  await j.until("Undo removed only the copy", 'win.worksPieces("Arm").length === 1');
  // One grade for one press. Buying the next costs more.
  await j.input("tap", base.x, base.y);
  const raise = '[...document.querySelectorAll(".k-info.pinned button")].find(b => b.innerText.startsWith("Raise to"))';
  await j.until("Arm can be raised", raise);
  await j.press("Raise the Arm", raise);
  await j.until("the next grade is out from under the pointer", '!document.querySelector(".k-info.pinned")');
}

async function askAboutArm(j: Journey): Promise<void> {
  const tile = await j.point('(({x,y})=>win.worksYardAt(x,y))(win.worksPieces("Arm")[0])');
  await j.input("tap", tile.x, tile.y);
  await j.until("the Arm in the yard", chosenDrop(4));
  await j.press("Fika", 'document.querySelector("#cat")');
  await j.picture("arm-asks");
  await j.press("reach across a belt with an Arm?");
  await j.until("Fika can point to the Arm", button("Show me", "#catsay button"));
  await j.picture("arm-fika");
  await j.press("Show me", button("Show me", "#catsay button"));
  await j.until("Fika points out both ends", 'document.querySelectorAll(".k-info.pinned .cat-lit").length===2');
  await j.press("3 tiles ahead", armDrop(3));
  await j.until("the drop stays in reach", chosenDrop(3));
  await j.press("Clock 100%");
  await j.press("Back", button("Back", ".k-info.pinned button"));
  await j.until("the Arm after Clock", chosenDrop(3));
  await j.input("key", "Escape");
}

/** A press on the middle of a town's sign on the map opens that town's card: one over a home, where there is one. */
async function townSign(j: Journey): Promise<void> {
  // Every town is signed on the map's first view: none behind its line or a card, nor left off for want of room.
  await j.until(
    "every town's sign on the map",
    `win.worksSigns().filter(s => "town" in s.of).length === ${testWorld.towns.length}`,
  );
  const pick = `(() => { const all = win.worksSigns().filter(s => "town" in s.of); return all.find(s => s.over) ?? all[0] ?? null; })()`;
  const at = await j.point(pick);
  const name = String(await j.read(`${pick}.text`));
  await j.input("hoverAt", `({x:${at.x},y:${at.y}})`);
  await j.input("tap", at.x, at.y);
  await j.until(
    `${name}'s card`,
    `document.querySelector(".c-dock")?.innerText.trim().startsWith(${JSON.stringify(name)})`,
  );
  await j.press("Close", button("Close", ".c-dock button"));
}

async function hallSign(j: Journey): Promise<void> {
  const { title, plaques, from, secondSite } = await stageThanks(String(await j.read("win.location.origin")), true);
  const site = testWorld.sites.find((s) => s.id === secondSite);
  if (!site || plaques.length !== 9) throw Error("Missing staged neighbour");
  const capital = testWorld.towns.find((t) => t.kind === "capital");
  if (!capital) throw Error("No capital");
  await j.press("Map", button("Map", "#corner .map-out"));
  const sign = `win.worksSigns().find(s => s.of.town === ${capital.id})`;
  await j.until("Guild City on the map", sign);
  await steadyCamera(j, "Guild City on the map");
  await j.tap(capital.name, await j.point(sign));
  await j.press("Guild hall", button("Guild hall", ".c-dock button"));
  const atSign = "!!" + ink("Read the sign");
  const text = 'document.querySelector("#words [aria-live]")?.firstChild?.textContent';
  await j.until("through the door to the sign", atSign, 30000);
  await steadyCamera(j, "in Guild hall");
  await j.picture("town-hall");
  await j.input("key", "e");
  await j.until("start of the signed letter", text + "?.startsWith(" + JSON.stringify(title) + ")");
  let previous = "";
  for (const [i, plaque] of plaques.entries()) {
    const parts = [i === 0 ? title : "", plaque.name, plaque.text, i === plaques.length - 1 ? from : ""].filter(
      Boolean,
    );
    const inscription = parts.join("\n");
    const breaks = new Set(parts.slice(1).map((_, n) => parts.slice(0, n + 1).join("\n").length));
    let at = 0,
      pages = 0;
    while (at < inscription.length) {
      if (previous) {
        await streetChoice(j, "Next");
        await j.until("turn to the next page", text + " && " + text + "!==" + JSON.stringify(previous));
      }
      const page = await j.read(text);
      if (breaks.has(at)) at++;
      if (typeof page !== "string" || !page || !inscription.startsWith(page, at))
        throw Error("Wrong inscription on plaque " + (i + 1) + " at character " + at);
      at += page.length;
      pages++;
      if (i === 1 && pages === 1) await j.picture("thanks-sign");
      const link = Boolean(await j.read("!!" + ink("See their yard")));
      if (link !== !!plaque.player) throw Error("Wrong yard link on plaque " + (i + 1));
      previous = page;
    }
    if (i === 2 && (plaque.text.length !== 600 || pages < 2)) throw Error("The longest inscription should turn a page");
  }
  await j.until("end of the signed letter", "!" + ink("Next"));
  await j.input("key", "Escape");
  await j.until("still at the stand", atSign);
  await j.input("key", "e");
  await streetChoice(j, "Next");
  await streetChoice(j, "See their yard");
  await j.until(
    "the second neighbour's yard card",
    `document.querySelector(".c-dock")?.innerText.trim().startsWith(${JSON.stringify(site.name)}) && ${centre(button("Back", "#corner .map-out"))}`,
  );
  await steadyCamera(j, "the linked yard");
  await j.press("Close", button("Close", ".c-dock button"));
  await j.press("Back", button("Back", "#corner .map-out"));
  await j.until("back at the same sign", atSign);
  await steadyCamera(j, "back at the sign");
  await j.tap("Walk back outside", await j.point("win.worksScreenAt(2016,1812.875)"));
  await j.until("outside at the capital", "!!" + ink("Enter Guild hall"));
}

/** A member without docks can volunteer the depot's spares for just this order. */
async function townPickup(j: Journey): Promise<void> {
  const zoom = Number(await j.read(scale));
  await j.press("Fika", 'document.querySelector("#cat")');
  await j.press("fill a town order on my own?");
  await j.press("Show me", button("Show me", "#catsay button"));
  await j.until("Fika points to the map", 'document.querySelector(".map-out.cat-lit")');
  await map(j);
  const sign = 'win.worksSigns().find(s => s.text === "Guild City")';
  await j.until("the capital on the map", sign);
  await j.tap("Guild City", await j.point(sign));
  const pickup = 'document.querySelector(".c-collect")';
  const chosen = pickup + '.getAttribute("aria-pressed")';
  await j.until("send spare goods", centre(pickup));
  await j.press("Send spares", pickup);
  await j.until("a collection for this order", chosen + ' === "true"');
  await j.picture("town-pickup", 400);
  await j.press("Stop sending", pickup);
  await j.until("spare goods stay at home", chosen + ' === "false"');
  await j.press("Close", button("Close", ".c-dock button"));
  await j.press("Yard");
  await j.until("back at your yard", `!${onMap} && ${scale} === ${zoom}`);
  await steadyCamera(j, "the yard");
}

/** Start at a sign, without a route. Each name reaches its own ordinary card. */
async function townBuyers(j: Journey): Promise<void> {
  const zoom = Number(await j.read(scale));
  await map(j);
  const sign = 'win.worksSigns().find(s => s.text === "Saltby")';
  await j.until("Saltby on the map", sign);
  await j.tap("Saltby", await j.point(sign));
  const order = `document.querySelector('.c-goods [data-ref^="item:"]')`;
  const builds = `document.querySelector('.c-builds [data-ref^="item:"]')`;
  const loading = 'document.querySelector(".c-purpose [data-ref]")';
  await j.until("both buyers and the loading dock", [order, builds, loading].map((e) => centre(e)).join(" && "));
  await j.until(
    "the last building price in reach",
    centre('document.querySelector(".c-builds .c-offer:last-of-type [data-ref]")'),
  );
  await j.picture("town-buyers", 450);
  if (phone) {
    const sheet = 'document.querySelector(".c-dock .c-body")';
    const at = await j.point(centre(sheet));
    await j.input("wheel", at.x, at.y, 600);
    // At 412 the heading is visible even before Firefox starts the scroll.
    const bottom = centre('document.querySelector(".c-dock .c-body > :last-child")');
    await j.until(
      "the Post and the bottom of the card",
      bottom + " && " + centre('document.querySelector(".c-post-head")'),
    );
    await j.picture("town-post", 450);
    await j.input("wheel", at.x, at.y, -600);
    await j.until("back at the top of the prices", sheet + ".scrollTop === 0");
  }

  const visit = async (label: string, entry: string, ref: string, back = "Close") => {
    await j.press(label, entry);
    await j.until(label + " card", `document.querySelector('.k-info.pinned[data-kit-card="${ref}"]')`);
    await j.picture("town-" + label, 450);
    await j.press(back, button(back, ".k-info.pinned button"));
    await j.until("back to the buyers", `!document.querySelector(".k-info.pinned") && ${centre(entry)}`);
  };
  await explainHelp(j, "town");
  await j.until("the same folded order", 'document.querySelector(".c-order-toggle[aria-expanded=false]")');
  await visit("loading dock", loading, machineRef(F.LOADING));
  await visit("order good", order, String(await j.read(order + ".dataset.ref")));
  await visit("hull", builds, itemRef(F.item("hull")), "Saltby");
  await j.press("Order", 'document.querySelector(".c-order-toggle")');
  const study = `document.querySelector('.c-receipt [data-ref="${machineRef(F.STUDY)}"]')`;
  await j.until("one total and the town help at the Study", centre(study));
  await visit("Study", study, machineRef(F.STUDY));
  await j.picture("town-shares");
  await j.press("Close", button("Close", ".c-dock button"));
  for (const t of testWorld.towns) {
    if (t.name === "Saltby") continue;
    const other = `win.worksSigns().find(s => s.of.town === ${t.id})`;
    await steadyCamera(j, "the map");
    await j.until(t.name + " on the map", other);
    await j.tap(t.name, await j.point(other));
    await j.until(t.name + " open", `document.querySelector(".c-dock h2")?.textContent === ${JSON.stringify(t.name)}`);
    await j.picture("town-" + t.name, 240);
    await j.press("Close", button("Close", ".c-dock button"));
  }
  await j.press("Yard");
  await j.until("back at your yard", `!${onMap} && ${scale} === ${zoom}`);
  await steadyCamera(j, "the yard");
}

async function sendBack(j: Journey): Promise<void> {
  // Build on the belt's now empty tile. Come back by pressing the map's Back with the mouse.
  const x = Math.round(960 - Number(await j.read(scale)) * 3);
  await j.press("Loading dock");
  await j.input("tap", x, 520);
  await j.until("loading dock placed", button("Undo: Loading dock"));
  await j.input("key", "Escape");
  await j.input("tap", x, 520);
  await j.press("Send to…", button("Send to…", ".k-info.pinned button"));
  await j.until("destination map", "win.worksPicking().open");
  await j.press("Back", button("Back", ".c-status button"));
  await j.until("destination map closed", "!win.worksPicking().open");
}

/** Select taken up: the line over the dock shows a place for each blueprint the yard may keep, the plan room's twelve; put down again. */
async function blueprintPlaces(j: Journey): Promise<void> {
  await j.press("Select", `document.querySelector('#dock [aria-label="Select"]')`);
  await j.until("the twelve places", 'document.querySelectorAll("#hand .places > .place").length === 12');
  await j.input("key", "Escape");
}

/** Save must leave choosing a place to a separate press. */
async function saveArm(j: Journey): Promise<void> {
  await j.press("Select", `document.querySelector('#dock [aria-label="Select"]')`);
  const places = 'document.querySelectorAll("#hand .places > .place").length === 12';
  await j.until("the twelve places", places);
  await steadyCamera(j, "Select on the Arm");
  const at = await j.point('(({x,y})=>win.worksYardAt(x,y))(win.worksPieces("Arm")[0])');
  await j.input("move", at.x, at.y);
  await j.input("down", at.x, at.y);
  await j.input("up", at.x, at.y);
  await j.picture("save-selection");
  await j.until("one piece marked", line("Save"));
  await j.press("Save", line("Save"));
  await j.until("choose a place", `document.querySelector("#hand .saving") && ${places}`);
  await j.picture("save-places");
  await putAway(j);
}

async function map(j: Journey, n = false): Promise<void> {
  if (n) await j.input("key", "n");
  else await j.press("Map");
  await j.until("the whole map", `${onMap} && ${scale} < 0.25`, 12000);
  await steadyCamera(j, "the whole map");
}

async function wheel(j: Journey, px: number, delta: number): Promise<void> {
  await j.input("wheel", 960, 500, delta);
  await j.until(`zoom to ${px} px/tile`, `Math.abs(${scale}-${px})<0.0001`, 2000);
}

/** The page's rests as the wheel steps through them now, far to near, in pixels a tile (`worksRests`): what the map's line and card leave free decides the furthest. */
async function rests(j: Journey): Promise<number[]> {
  const read = await j.read("win.worksRests()");
  return Array.isArray(read) ? read.filter((x): x is number => typeof x === "number") : [];
}

async function zoom(j: Journey): Promise<void> {
  const rungs = (await rests(j)).slice(1);
  if (rungs.length === 0) throw Error("No rests on the map");
  for (const px of rungs) await wheel(j, px, -100);
  for (const px of rungs.slice(0, -1).toReversed()) await wheel(j, px, 100);
}

async function corners(j: Journey): Promise<void> {
  const steps = await rests(j);
  while (Number(await j.read(scale)) < 0.75) {
    const now = Number(await j.read(scale));
    await wheel(j, steps.find((x) => x > now + 0.0001) ?? 0.75, -100);
  }
  for (const [x, y] of [
    [0, 0],
    [4096, 0],
    [4096, 4096],
    [0, 4096],
  ] as const) {
    const at = `win.worksScreenAt(${x},${y})`;
    for (let n = 0; n < 10; n++) {
      const before = await j.point(at);
      const dx = Math.max(-680, Math.min(680, 960 - before.x));
      const dy = Math.max(-385, Math.min(385, 540 - before.y));
      await j.input("down", 960, 540);
      await j.input("move", 960 + Math.round(dx / 3), 540 + Math.round(dy / 3));
      await j.input("move", 960 + dx, 540 + dy);
      await j.input("up", 960 + dx, 540 + dy);
      const p = await j.point(at);
      if (p.x >= -2 && p.x <= 1922 && p.y >= -2 && p.y <= 1082) break;
      if (n === 9 || (p.x === before.x && p.y === before.y))
        throw Error(`Corner ${x},${y} out of reach at ${p.x},${p.y}`);
    }
  }
}

async function returnToYard(j: Journey): Promise<void> {
  await j.press("Yard");
  await j.until("yard close up", `${scale}>=96 && !${onMap}`, 12000);
}

async function post(j: Journey): Promise<void> {
  await j.press(POST_NAME);
  await j.until(
    "the letter and its destination",
    'document.querySelector(".c-envelope")?.innerText.includes("Saltby")',
  );
  await j.picture("post-map");
  const order = 'document.querySelector(".c-order-toggle")';
  await j.press("Order", order);
  await j.until(
    "the full order",
    'document.querySelector(".c-orders:has(.c-order-toggle[aria-expanded=true]) .c-goods")',
  );
  await j.press("Order", order);
  await j.picture("post-go");
  await j.press("Ride there", button("Ride there", dock));
  const takePost = button("Ride to Saltby", dock);
  await j.until("a passenger at Guild City", centre(takePost), 40000);
  await j.picture("post-start", 1250);
  await j.press("Ride to Saltby", takePost);
  await j.until("a letter for Saltby", button("Follow post", dock));
  await j.picture("post-road", 2300);
  const saltby = testWorld.towns.find((t) => t.name === "Saltby");
  if (!saltby) throw Error("No Saltby");
  const boxes = boxesAt(saltby);
  const showing = boxes.map((b) => "!!" + ink(b.name + " box")).join(" && ");
  const points = boxes.map(({ x, y, name }) => ({ name, at: `win.worksScreenAt(${x},${y - 14 / 16})` }));
  const postAt = async (name: string) => {
    const box = points.find((p) => p.name === name);
    if (!box) throw Error("No " + name + " box");
    await j.tap(name + " box", await j.point(box.at));
  };
  await j.until("three boxes in Saltby", showing, 35000);
  await j.picture("post-arrival", 1400);
  if (!phone) await j.input("size", 412, 915);
  await j.press("Show boxes", button("Show boxes", dock));
  await j.picture("post-phone", 1300);
  try {
    await j.until(
      "the three boxes are clear on a phone",
      `(${showing}) && [${points.map((p) => p.at).join(",")}].every(({x,y})=>document.elementFromPoint(x,y)?.id==="words")`,
    );
  } catch (error) {
    // Record only control geometry and what took the press on the synthetic visit.
    console.error(
      "Phone post targets",
      await j.read(`JSON.stringify({
      w: win.innerWidth, h: win.innerHeight, scale: ${scale}, view: document.body.className,
      boxes:[${points.map((p) => p.at).join(",")}].map(({x,y})=>[x,y,document.elementFromPoint(x,y)?.id]),
      dock: [...document.querySelectorAll(".c-dock,.c-buttons button")].map(b => {
        const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
        const stack = document.elementsFromPoint(x, y).slice(0, 5).map(e => [e.tagName,e.id,e.className]);
        return [b.className, b.ariaLabel, x, y, stack];
      })
    })`),
    );
    throw error;
  }
  await postAt("Star");
  await j.until("wrong box", 'document.querySelector(".c-dock [role=alert]")');
  await postAt("Moon");
  await j.until("the letter is still waiting", showing);
  await postAt("Sun");
  await j.until(
    "Saltby received the letter",
    `document.querySelector(".c-post [role=status]")?.innerText.includes("+${whole(POST_PAY)}") && ${boxes.map((b) => "!" + ink(b.name + " box")).join(" && ")}`,
  );
  await j.picture("post-delivered", 1300);
}

/** Follow the quoted or earned amount from either end of the road. */
async function explainHelp(j: Journey, from: "town" | "post"): Promise<void> {
  const word = `document.querySelector('.c-summary [data-ref="town-help:worth"]')`;
  await j.until("help beside the amount", centre(word));
  await opening(j, "town help", () => j.press("help", word));
  await j.until("the explanation of help", pinned("town-help:worth"));
  await j.until("the Study from the explanation", centre(link(machineRef(F.STUDY), ".k-info-blocks")));
  await j.picture(from + "-help");
  await j.press("Close", button("Close", ".k-info.pinned button"));
  await j.until("back at the same receipt", `!document.querySelector(".k-info.pinned") && ${centre(word)}`);
}

async function cartPay(j: Journey): Promise<void> {
  const order = 'document.querySelector(".c-order-toggle")';
  await j.press("Order", order);
  await j.until(
    "the full order",
    'document.querySelector(".c-orders:has(.c-order-toggle[aria-expanded=true]) .c-goods")',
  );
  const scroll = "document.querySelector('.c-dock .c-body').scrollTop";
  const receipt = `document.querySelector('.c-orders:has(.c-order-toggle[aria-expanded=true]) [data-cart-pay="20"]')`;
  await j.until("the cart's 20 goods on the order", receipt);
  const body = await j.point(centre("document.querySelector('.c-dock .c-body')"));
  await j.input("wheel", body.x, body.y, 160);
  await j.until("the order scrolled down", `${scroll} >= 140`);
  await j.until("the receipt for 20 goods is in view before the order fills", centre(receipt));
  await j.picture("cart-pay");
}

async function postHelp(j: Journey): Promise<void> {
  const order = 'document.querySelector(".c-order-toggle")';
  const scroll = "document.querySelector('.c-dock .c-body').scrollTop";
  const body = await j.point(centre("document.querySelector('.c-dock .c-body')"));
  await explainHelp(j, "post");
  // Firefox scrolls smoothly. Bring the header back and let the sheet settle before aiming at Order.
  await j.input("wheel", body.x, body.y, -400);
  await j.until("back at the top of the order", `${scroll} === 0`);
  await j.press("Order", order);
  await j.until("order folded", 'document.querySelector(".c-order-toggle[aria-expanded=false]")');
}

const kiteNumber = (n: number) => `document.querySelector(".c-kite-number strong")?.innerText.endsWith(" ${n}")`;
async function kites(j: Journey): Promise<void> {
  const tabs = ".c-post button";
  await j.press("Kites", button("Kites", tabs));
  await j.until("Saltby’s fifteenth kite", kiteNumber(15));
  await j.picture("kite");
  await j.press("Previous kite");
  await j.until("an earlier flight", kiteNumber(14));
  await j.press("Next kite");
  await j.until("the whale back in the sky", kiteNumber(15));
  const trace = async (stars: number[]) => {
    for (const n of stars) await j.press("Star " + n);
  };
  await trace([15]);
  await j.until("the way out of the first star", 'document.querySelector(".c-sky.c-hint .c-reach")');
  await j.picture("kite-hint");
  await trace([2, 8, 2]);
  await j.until(
    "a choice of unflown lines at the fork",
    'document.querySelectorAll(".c-sky.c-hint .c-reach").length === 3',
  );
  await j.picture("kite-fork");
  await trace([9, 15]);
  await j.until(
    "a dead end with lines to fly",
    'document.querySelector(".c-flight [role=status]")?.innerText.includes("Undo")',
  );
  if (process.env.LEAF_JOURNEY_PICTURES) await Bun.sleep(240);
  await j.picture("kite-knot");
  await j.press("Undo", button("Undo", ".c-tools button"));
  await j.until("a way back", 'document.querySelector(".c-reach:enabled")');
  await j.press("Redo", button("Redo", ".c-tools button:enabled"));
  await j.until("back at the dead end", '!document.querySelector(".c-reach:enabled")');
  await j.press("Reset", button("Reset", ".c-tools button"));
  await trace([2, 8, 13, 14, 8, 9, 4, 3, 9, 15]);
  const save = button("Save picture", ".c-tools button");
  await j.until("a postcard to keep", `${save}?.disabled === false`);
  await j.picture("kite-print");
  await j.press("Save picture", save);
  await j.press("Post", button("Post", tabs));
  await j.until("the same receipt after flying", 'document.querySelector(".c-post [role=status]")');
}

async function market(j: Journey): Promise<void> {
  const tabs = ".c-post button";
  await j.until("a new shop on the delivery receipt", 'document.querySelector(".c-opening[role=status] canvas")');
  await j.press("Market", button("Market", tabs));
  await j.until("the shop the letter opened", 'document.querySelector(".c-post")?.innerText.includes("Ice cream")');
  await j.until(
    "Guild City stamp on the first page",
    'document.querySelector(".c-album [data-ink=colour] figcaption")?.innerText === "Guild City" && document.querySelectorAll(".c-album [data-ink=colour]").length === 1',
  );
  await j.picture("market-phone", 600);
  await j.press("Next shop", button("Next shop", tabs));
  await j.until(
    "the printer at the start of the street",
    'document.querySelector(".c-post")?.innerText.includes("Print shop")',
  );
  await j.press("Next shop", button("Next shop", tabs));
  await j.until("the bakery next to the printer", 'document.querySelector(".c-post")?.innerText.includes("Bakery")');
  await j.picture("market-bakery", 500);
  await j.press("Post", button("Post", tabs));
  await j.until("back at the square", centre(button("Market", tabs)));
  await j.picture("post-return");
  await j.press("Market", button("Market", tabs));
  await j.press("Next shop", button("Next shop", tabs));
  await j.until("the print shop", 'document.querySelector(".c-post")?.innerText.includes("Print shop")');
}

async function keepers(j: Journey): Promise<void> {
  const tabs = ".c-post button";
  const jobs = [
    ["printer", "Left", "Middle", "Right", "Right"],
    ["bakery", "2 oz", "8 oz"],
    ["clocks", "Both +3", "Left +1", "Left +1", "Right +1"],
    ["ducks", "Yellow", "Red", "Blue", "Yellow", "Red", "Blue"],
    ["trees", "1 ft", "2 ft", "3 ft", "4 ft"],
    ["lights", "2", "3", "5"],
    ["music", "Mi", "So", "La", "So", "Do", "Mi"],
    ["cone", "Cream", "Berry", "Mint"],
  ] as const;
  await j.input("phone", 360, 800);
  await j.until("the small phone", "win.innerWidth === 360 && win.innerHeight === 800");
  await j.press("Help out", button("Help out", tabs));
  for (const [shop, ...keys] of jobs) {
    if (shop !== "printer") await j.press("Next shop", button("Next shop", tabs));
    await j.until(shop + " tools", centre(button(keys[0], ".c-tools button")));
    await j.until(
      shop + " tools clear of the sheet edge",
      `[...document.querySelectorAll(".c-tools button")].every(b => {
        const r = b.getBoundingClientRect();
        return r.height >= 44 && [r.y + 2, r.bottom - 2].every(y => b.contains(document.elementFromPoint(r.x + r.width / 2, y)));
      })`,
    );
    await j.picture("counter-" + shop);
    for (const key of keys) await j.press(key, button(key, ".c-tools button"));
    const hang = button("Hang at depot", ".c-buttons button:not(:disabled)");
    await j.until(shop + " sign from Leaf", centre(hang));
    if (shop === "bakery") {
      await j.press("Hang at depot", hang);
      await j.until("the loaf on the depot", button("On depot", ".c-buttons button"));
      await j.picture("counter-reward");
    }
  }
  await j.press("Market", button("Market", tabs));
  await j.until("the stamp book again", 'document.querySelector(".c-album")');
  await j.input("size", 1920, 1080);
  await j.picture("market-desktop", 550);
  await j.press("Post", button("Post", tabs));
  await j.until("the next letter", centre(button("Ride to Stonebridge", dock)));
  await j.press("Close", button("Close", ".c-dock button"));
  await map(j, true);
}

async function signs(j: Journey): Promise<void> {
  const p = await j.point('(({x,y})=>win.worksYardAt(x,y))(win.worksPieces("Depot")[0])');
  await j.picture("loaf-at-home");
  await j.input("tap", p.x, p.y);
  await j.until("depot open", button("Items", ".k-info.pinned button"));
  await j.picture("depot-actions");
  await j.press("Signs", button("Signs", ".k-info.pinned button"));
  const home = (what: string) => button("Saltby " + what, ".depot-signs [aria-pressed=true]");
  await j.until("the depot rack open", 'document.querySelector(".depot-signs")');
  await j.until("all 8 earned signs", 'document.querySelectorAll(".depot-signs button").length === 8');
  await j.until("the baker's loaf still on the depot", home("Golden loaf"));
  await j.picture("sign-rack");
  await j.press("Saltby Purple duck");
  await j.until("duck on the depot", home("Purple duck"));
  await j.press("Take down");
  await j.until(
    "no sign on the depot",
    'document.querySelector(".depot-signs") && !document.querySelector(".depot-signs [aria-pressed=true]")',
  );
  await j.press("Saltby Sealed letter");
  await j.until("letter on the depot", home("Sealed letter"));
  await j.press("Close", button("Close", ".k-info.pinned button"));
  await j.until("signs closed", '!document.querySelector(".depot-signs")');

  // On a phone the two sheets share a foot. Another tap on Signs must never take down the letter.
  for (const [w, h] of [
    [360, 800],
    [412, 915],
  ] as const) {
    await j.input("phone", w, h);
    await j.until("phone yard", `win.innerWidth === ${w} && win.innerHeight === ${h}`);
    const depot = await j.point('(({x,y})=>win.worksYardAt(x,y))(win.worksPieces("Depot")[0])');
    await j.input("tap", depot.x, depot.y);
    await j.until("depot sheet", centre(button("Signs", ".k-info.sheet button")));
    await j.picture("depot-" + w);
    // The invisible touch target extends past the frame. Measure the label itself.
    await j.until(
      "Headquarters fits alongside the sign controls",
      `((b) => {
        if (!b) return false;
        const range = document.createRange(), box = b.getBoundingClientRect();
        range.selectNodeContents(b);
        const text = range.getBoundingClientRect();
        return text.width > 0 && text.left >= box.left && text.right <= box.right;
      })(${button("Headquarters", ".k-info.sheet button")})`,
    );
    await j.press("Signs", button("Signs", ".k-info.sheet button"));
    await j.until("letter still on the depot", home("Sealed letter"));
    await j.picture("sign-rack-" + w);
    await j.press("Close", button("Close", ".k-info.sheet button"));
    await j.until("shelf closed", '!document.querySelector(".depot-signs")');
  }
  await j.input("size", 1920, 1080);
  await j.until("yard restored", "win.innerWidth === 1920");
}

async function picker(j: Journey): Promise<void> {
  await j.press("tier", 'document.querySelector("button[data-book=tier]")');
  await j.press("Find an outpost");
  // This can now be the first map opened in the browser. Check both legs of
  // the flight, out of the yard to the plan and from the plan to the gates.
  await j.until("picker open and camera out to the plan", `win.worksPicking?.().open && ${scale} <= 8`);
  await j.until("gate map", `win.worksPicking?.().open && ${scale}<=0.375`);
  // The phone has more zoom steps after 0.375. A sign can appear while
  // the camera is still moving. Aim only once it holds still on screen.
  await steadyCamera(j, "gate map");
}

async function steadyCamera(j: Journey, view: string): Promise<void> {
  await j.read(
    `new Promise(resolve => {
      let last, frames = 0;
      function check() {
        const p = win.worksScreenAt(0, 0);
        const here = [Math.round(p.x), Math.round(p.y), ${scale}].join();
        frames = here === last ? frames + 1 : 0;
        last = here;
        if (frames >= 6) resolve(true);
        else win.requestAnimationFrame(check);
      }
      check();
    })`,
    6000,
    `${view} still moving`,
  );
}

/** The first tap must select the sign that was under the finger when it went down. */
async function tapGate(j: Journey): Promise<void> {
  await picker(j);
  const sign = 'win.worksPicking().signs.find(s => s.name === "Green Field")';
  await j.until("Green Field sign", sign);
  await j.picture("phone-picker");
  const touches = 'win.performance.getEntriesByName("yard-touch").length';
  const before = Number(await j.read(touches));
  const at = await j.point(sign);
  await j.input("tap", at.x, at.y);
  const touched = `${touches} === ${before + 1}`;
  const selected = 'win.worksPicking().shown === "Green Field"';
  const offered = `${take}?.innerText.startsWith("Take") && ${centre(take)}`;
  try {
    await j.until("Take at the gate tapped", `${touched} && ${selected} && ${offered}`);
  } catch (error) {
    console.error("First touch", {
      at,
      now: await j.read(sign),
      touched: await j.read(touched),
      selected: await j.read(selected),
    });
    throw error;
  }
  await j.picture("phone-gate");
}

/** The Arm sits beyond the first screenful of tools. Pick it by its key,
 * then aim and build by touch with the gear line from the yard visit. */
async function phoneArm(j: Journey): Promise<void> {
  const tile = (dx: number) => `(({x,y})=>win.worksYardAt(x+${dx},y+3))(win.worksPieces("Depot")[0])`;
  await j.input("key", "9");
  await setLongArm(j);
  await j.picture("arm-touch-reach");
  await j.press("Close", button("Close", ".k-info.pinned button"));
  const at = await j.point(tile(0));
  await j.tap("Aim across the mill", at);
  const uncovered = (dx: number) => `(({x,y})=>document.elementFromPoint(x,y)?.id==="words")(${tile(dx)})`;
  await j.until("the two ends clear of the books", `${uncovered(-4)} && ${uncovered(4)}`);
  await steadyCamera(j, "the Arm preview");
  const aimed = await j.point(tile(0));
  const next = await j.point(tile(1));
  if (Math.max(Math.abs(at.x - aimed.x), Math.abs(at.y - aimed.y)) * 2 >= next.x - aimed.x)
    j.fail("The Arm moved away from a second tap on its base");
  await j.picture("arm-touch-aim");
  await j.press("Build", button("Build", "#hand button"));
  await j.until("Arm built by touch", button("Undo: Arm"));
  await j.until("ready for another Arm", button("Put away", "#hand button"));
  await j.picture("arm-touch-built");
  await j.press("Put away");
  await j.tap("The Arm just placed", await j.point(tile(0)));
  await sameArmRate(j, 4, "21.43");
  await steadyCamera(j, "the Arm beside the sheet");
  await j.until("both ends and the base clear of the sheet", `${uncovered(-4)} && ${uncovered(0)} && ${uncovered(4)}`);
  await j.picture("arm-touch-sheet");
  await j.press("Close", button("Close", ".k-info.pinned button"));
}

/** On a phone Map shares its column with the door out. It must turn into Yard in place. */
async function mapButton(j: Journey): Promise<void> {
  const at = await j.point(centre(button("Map")));
  const zoom = Number(await j.read(scale));
  await j.picture("phone-before-map");
  await map(j);
  await j.picture("phone-map-" + process.env.LEAF_JOURNEY_ENGINE, 450);
  const capital = testWorld.towns.find((t) => t.kind === "capital");
  if (!capital) throw Error("No capital on the map");
  const sign = `win.worksSigns().find(s => s.of.town === ${capital.id})`;
  await j.until("the capital on the map", sign);
  await j.tap(capital.name, await j.point(sign));
  await j.until(
    "the capital’s card",
    `document.querySelector(".c-dock h2")?.textContent === ${JSON.stringify(capital.name)}`,
  );
  await j.picture("capital-" + process.env.LEAF_JOURNEY_ENGINE, 800);
  await j.press("Close", button("Close", ".c-dock button"));
  const back = await j.point(centre(button("Yard")));
  if (back.x !== at.x || back.y !== at.y) throw Error("Yard moved away from Map");
  await j.tap("Yard", at);
  await j.until("back at the yard", `!${onMap} && ${scale} === ${zoom}`);
  await steadyCamera(j, "the yard");
}

async function phoneMap(j: Journey): Promise<void> {
  // Only the combined visit arrives from a desktop and goes on to another one.
  if (!phoneVisit) await j.input("phone", 360, 800);
  const zoom = Number(await j.read(scale));
  await tapGate(j);
  await j.press("Back", button("Back", ".c-status button"));
  // The picker closes synchronously. Firefox can still be painting the yard
  // when the second-press check tries to hit-test it.
  await j.until("Back restored the yard zoom", `!win.worksPicking().open && ${scale} === ${zoom}`);
  await steadyCamera(j, "restored yard");
  if (!phoneVisit) await j.input("size", 1920, 1080);
}

async function find(j: Journey, held = 0): Promise<void> {
  await picker(j);
  // The card is reachable from the gate itself, including on pages without the sign probe.
  const start = await j.point(gate);
  const hover = (x: number, y: number) => j.input("hoverAt", `({x:${Math.round(x)},y:${Math.round(y)}})`);
  await hover(start.x, start.y);
  const price = coinsText(F.outpostPrice(held));
  await j.until(
    `Green Field offered for ${price}`,
    `win.worksPicking().shown === "Green Field" && ${take}?.innerText.includes("${price}") && ${centre(take)}`,
  );
  const end = await j.point(centre(take));
  // One continuous move. Waiting for a frame at every waypoint can park the
  // mouse on another sign for 250 ms, which deliberately selects that gate.
  await j.input("glide", start.x, start.y, end.x, end.y);
  await j.until(
    "Green Field's Take button under the mouse",
    `win.worksPicking().shown === "Green Field" && ${take}?.matches(":enabled:hover") &&
     ${take}.innerText.includes("${price}") && ${take}.contains(document.elementFromPoint(${end.x},${end.y}))`,
  );
  await takeGate(j, end);
}

async function takeGate(j: Journey, end: { x: number; y: number }): Promise<void> {
  await j.tap("Take", end);
  // The press sends the request synchronously. A miss, a refusal and a slow answer are different things.
  const status = await j.read("win.gateAnswer ?? null", "request");
  if (typeof status !== "number") throw Error("Pressing Take sent no request");
  if (status !== 200) throw Error(`Take returned ${status || "no response"}`);
  await j.until(
    "the new gate drawn with Build here",
    `!win.worksPicking().open && document.body.classList.contains("at-gate") && ${buildHere}`,
  );
  const ms = Number(await j.read('win.performance.getEntriesByName("gate-to-build").at(-1)?.duration'));
  await j.picture("ui-taken");
  if (!Number.isFinite(ms) || !(await j.read(`Boolean(${buildHere})`)))
    throw Error("Build here did not stay reachable after Take");
  if (j.timed && ms > 1000) throw Error(`Build here took ${Math.round(ms)} ms after Take, expected at most 1 second`);
  // Build here is already live. Pressing it cancels the flight to the gate and
  // frames the chosen yard, so check that view after the press.
  const took = Math.round(Number(await j.read('win.performance.getEntriesByName("take-request").at(-1).duration')));
  console.log(`Take answered in ${took} ms, Build here reachable ${Math.round(ms)} ms later`);
}

async function switchYard(j: Journey, label: "Build here" | "Build at home"): Promise<void> {
  const old = await j.point(box);
  // Move from the point on the map across to the button before pressing it.
  const to = await j.point(centre(button(label, dock)));
  if (!phone) await j.input("hoverAt", `({x:${to.x},y:${to.y}})`);
  await j.press(label, button(label, dock));
  await j.until(
    `${label} framed the new yard`,
    `(({x,y,w,h})=>{
    if ((x === ${old.x} && y === ${old.y}) || ${scale} < 16) return false;
    const a=win.worksScreenAt(x,y), b=win.worksScreenAt(x+w,y+h);
    return Math.min(innerWidth,b.x)-Math.max(0,a.x)>32 && Math.min(innerHeight,b.y)-Math.max(0,a.y)>32;
  })(${box})`,
  );
}

/** A second tap in the same place must never press a yard tool or a book. */
async function phoneYards(j: Journey): Promise<void> {
  const taps = [await j.point(centre(button("Walk there", ".c-dock button")))];
  for (const label of ["Build here", "Build at home", "Close"] as const) {
    await j.picture(label === "Build here" ? "phone-owned" : label === "Build at home" ? "phone-there" : "phone-back");
    const target = button(label, ".c-dock button");
    taps.push(await j.point(centre(target)));
    if (label === "Close") await j.press(label, target);
    else await switchYard(j, label);
  }
  await j.until("yard tools back", '!document.body.classList.contains("carded")');
  await j.picture("phone-clear");
  if (
    await j.read(`${JSON.stringify(taps)}.some(({x,y}) =>
    document.elementFromPoint(x,y)?.closest("#hand button,#dock button,#side button,#books button"))`)
  )
    j.fail("A map action left a yard button under the finger");
}

/** From the house to the depot and back, then the cart dock in Fika's five steps. */
async function houseHow(j: Journey, touch = !!phone): Promise<void> {
  const house = await j.point('(({x,y})=>win.worksYardTileAt(x+1,y+1))(win.worksPieces("Outpost house")[0])');
  if (!touch) await j.input("hoverAt", `({x:${house.x},y:${house.y}})`);
  await opening(j, "Outpost house", () => j.tap("Outpost house", house));
  await j.until("the house on this outpost", placed(F.HOUSE));
  await j.picture("outpost-house");
  if (touch) {
    const giveUp = button("Give up outpost", ".k-info.pinned button");
    await reveal(j, giveUp);
    await j.press("Give up outpost", giveUp);
    await j.until("a second press needed", centre('document.querySelector(".k-info.pinned .asking")'));
    await j.picture("house-confirm");
  }
  const depot = machineRef(F.DEPOT);
  await j.press("Depot", link(depot, ".k-info-glance"));
  await j.until("how a depot works", pinned(depot));
  await j.press("Back", button("Back", ".k-info.pinned button"));
  await j.until("the house again", placed(F.HOUSE));
  const how = button("Show me how", ".k-info.pinned button");
  await reveal(j, how);
  await j.picture("house-again");
  await j.press("Show me how", how);
  await j.until("the way in five steps", 'document.querySelectorAll("#catsay .cat-step").length === 5');
  await j.picture("house-how");
  const show = 'document.querySelectorAll("#catsay .cat-step")[1]?.querySelector("button")';
  if (!(await j.read(centre(show)))) {
    const body = await j.point(centre('document.querySelector("#catsay .cat-body")'));
    await j.input("wheel", body.x, body.y, 100);
  }
  await j.press("Show me", show);
  await j.until("Fika put away", 'document.querySelector("#catsay").hidden');
  await j.input("key", "Escape");
  await j.until("card closed", '!document.querySelector(".k-info.pinned")');
}

async function selectGate(j: Journey): Promise<void> {
  // Aim at the gate only once the map holds still after N or a resize.
  await steadyCamera(j, "outpost map");
  const at = await j.point(gate);
  await j.input("tap", at.x, at.y);
  await j.until("your outpost", `(${button("Build at home", dock)})||(${button("Build here", dock)})`);
}

async function walkToGate(j: Journey): Promise<void> {
  await j.press("Walk there", button("Walk there", dock));
  await j.until(
    "following the walk through the gate",
    `!${onMap} && ${scale}>=16 && document.body.classList.contains("on-foot")`,
  );
  const start = await j.point(gate);
  await j.until(
    "following the walker along the road",
    `(({x,y})=>Math.hypot(x-(${start.x}), y-(${start.y}))>2*${scale})(${gate})`,
  );
  await map(j);
  await selectGate(j);
  await j.until("Build here on the way", centre(button("Build here", dock)));
  await switchYard(j, "Build here");
  await switchYard(j, "Build at home");
}

const roadTier = (t: number) => `document.querySelector('[data-road-tier="${t}"]')`;
const selectedStudy = (id: string) => `document.querySelector('.study-step[data-step="${id}"][aria-pressed=true]')`;

/** A path from a piece to its study, to a recipe and back, without changing the line by accident. */
async function research(j: Journey): Promise<void> {
  const view = 'document.querySelector(".study-chart")';
  if (phone) await pressBook(j, "Research", 'document.querySelector("button[data-book=research]")');
  else await j.input("key", "l");
  await j.until("the research tree", `${view} && !document.querySelector("#panel").getAnimations().length`);
  if (await j.read(`document.querySelector(".study-tier option[value='8'], [data-step=launchpad]") !== null`))
    throw Error("Research of a later tier was shown");
  const opening = 'document.querySelector(".study-menu")';
  const details = 'document.querySelector(".study-more")';
  if (phone) {
    await j.until(
      "room to pan below a single row of controls",
      `(() => {
        const bar = document.querySelector("#panel > .k-head");
        const paper = ${view}.getBoundingClientRect();
        return paper.height >= win.innerHeight * 0.7 &&
          [...bar.querySelectorAll("button")].filter(b=>b.offsetWidth).every(b=>{
           const r=b.getBoundingClientRect();
           return r.width>=44 && r.height>=44 && Math.abs(r.y-${opening}.getBoundingClientRect().y)<2;
          });
      })()`,
    );
    await j.press("Find", opening);
  }
  await j.press("Find a study or unlock", 'document.querySelector(".study-find")');
  for (const key of "crystal feed") await j.input("key", key);
  await j.until("the study for crystal feed", selectedStudy("grower"));
  if (phone) {
    await j.until(
      "the study fits a thumb at reading size",
      `(({width,height}) => width >= 44 && height >= 44)(${selectedStudy("grower")}.getBoundingClientRect())`,
    );
    await j.press("Find", opening);
  }
  await j.press("Study", button("Study", ".study-detail button"));
  await j.until("the grower in line", 'document.querySelector(".study-now[data-line=grower]")');
  await j.press("Take out", button("Take out", ".study-detail button"));
  await j.until("the line empty", '!document.querySelector(".study-line button")');
  await j.press("Lattice", 'document.querySelector("[data-step=lattices]")');
  await j.until(
    "the path through the grower",
    `${selectedStudy("lattices")} && document.querySelector(".along[data-step=grower]")`,
  );
  const node = selectedStudy("lattices");
  const pitch = `(() => {
    const a=${node}.getBoundingClientRect();
    const b=document.querySelector('[data-step=grower]').getBoundingClientRect();
    return Math.hypot(a.left-b.left,a.top-b.top);
  })()`;
  const anchor = await j.point(centre(node));
  const size = Number(await j.read(pitch));
  if (phone) await j.input("pinch", anchor.x, anchor.y, 64, 100);
  else await j.input("wheel", anchor.x, anchor.y, -105);
  await j.until("a closer look", `${pitch} > ${size} * 1.08`);
  const after = await j.point(centre(node));
  if (Math.hypot(anchor.x - after.x, anchor.y - after.y) > 3) throw new Error("Zoom left the study under the pointer");

  async function measured(title: string, run: () => Promise<void>) {
    if (!process.env.SAY_FPS) return run();
    const [stats] = await Promise.all([
      j.read(
        `new Promise(done => {
        const dt = [];
        let last = 0;
        const frame = t => {
          if (last) dt.push(t - last);
          last = t;
          if (dt.length < 90) win.requestAnimationFrame(frame);
          else done(Math.round(1000 * dt.length / dt.reduce((a,b) => a+b, 0)) +
            " fps, 95% within " + dt.sort((a,b) => a-b)[85].toFixed(1) + " ms");
        };
        win.requestAnimationFrame(frame);
      })`,
        8000,
      ),
      run(),
    ]);
    console.log("Research", title, stats);
  }
  const { x, y } = await j.point(centre(view));
  // The desktop visit covers panning. A flick just before Fit can eat the tap on a phone.
  if (!phone || process.env.SAY_FPS) {
    const pos = node + ".getBoundingClientRect().left";
    const from = Number(await j.read(pos));
    await measured("pan", async () => {
      await j.input("down", x, y);
      const count = process.env.SAY_FPS ? 95 : 4;
      for (let i = 1; i <= count; i++) await j.input("move", x - Math.round((104 * i) / count), y);
      await j.input("up", x - 104, y);
    });
    await j.until("panned without changing the selection", `${node} && ${pos} < ${from}-80`);
  }
  await j.press("Fit the whole tree");
  if (await j.read(`${roadTier(8)} !== null || document.querySelector("[data-step=launchpad]") !== null`))
    throw Error("The overview named a tier still to come");
  if (phone || process.env.LEAF_JOURNEY_PICTURES) {
    const study = 'document.querySelector("[data-step=clockmaking]")';
    await j.press("Clock", study);
    const at = await j.point(centre(study));
    for (let shot = 0; shot < 5; shot++) {
      if (shot && phone) await j.input("pinch", at.x, at.y, 56, 128);
      else if (shot) for (let n = 0; n < 3; n++) await j.input("wheel", at.x, at.y, -92);
      await j.picture("zoom-" + shot + "-" + process.env.LEAF_JOURNEY_ENGINE, 200);
    }
    if (phone)
      await j.until(
        "the whole study and its purpose under the pinch",
        `(() => {
          const step = ${study}.getBoundingClientRect();
          const chart = ${view}.getBoundingClientRect();
          return step.left >= chart.left && step.right <= chart.right &&
            ${study}.querySelector(".study-use").offsetHeight &&
            !document.querySelector(".study-selected").offsetHeight &&
            !document.querySelector(".study-detail .k-chip")?.offsetHeight;
        })()`,
      );
    await j.press("Fit the whole tree");
  }
  if (process.env.SAY_FPS) {
    await measured("zoom", async () => {
      if (phone) {
        for (let i = 0; i < 12; i++) {
          const closer = i % 6 < 3;
          await j.input("pinch", x, y, closer ? 64 : 128, closer ? 128 : 64);
        }
        return;
      }
      for (let i = 0; i < 80; i++) await j.input("wheel", x, y, i % 40 < 20 ? -54 : 54);
    });
    await j.press("Fit the whole tree");
  }
  await j.press("The lesson", roadTier(0));
  await j.until(
    "the first four lessons",
    `${selectedStudy("gears")} && document.querySelector(".along[data-step=planks]")`,
  );
  if (phone) await j.press("Find", opening);
  await j.press("Zoom out");
  await j.press("Zoom in");
  await j.press("Find my place");
  await j.until("the current tier", `${roadTier(7)}.getAttribute("aria-pressed") === "true"`);
  await j.press("Lattice", 'document.querySelector("[data-step=lattices]")');
  const lattice = F.item("lattice");
  const ingredient = F.RECIPE[lattice]?.from[0];
  if (ingredient === undefined) throw Error("No first ingredient");
  if (phone) await j.press("Study details", details);
  await j.press("Lattice recipe", `document.querySelector('.study-detail [data-ref="${recipeRef(lattice)}"]')`);
  const first = `document.querySelector('.k-info.pinned [data-ref="${itemRef(ingredient)}"]')`;
  await j.press("First ingredient", first);
  await j.until("the ingredient's card", cardNamed(F.ITEM_INFO[ingredient]?.name ?? ""));
  await j.press("Back", button("Back", ".k-info.pinned button"));
  await j.until("back to the recipe", first);
  await j.input("key", "Escape");
  await j.until("recipe closed", '!document.querySelector(".k-info.pinned")');
  if (phone) await j.press("Study details", details);
  await j.press("List", button("List", "#panel .k-head button"));
  await j.until("the research list", 'document.querySelector("#panel .plan")');
  await j.press("Grower", 'document.querySelector(".plan[data-research=grower] .gh-what")');
  await j.press("Show in tree", button("Show in tree", ".k-info.pinned button"));
  await j.until("back at the grower on the tree", centre(selectedStudy("grower")));
  // The drawing board also unlocks a tool called Clock. An exact study
  // name still takes us to the recipe and its use.
  if (phone) await j.press("Find", opening);
  await j.press("Find a study or unlock", 'document.querySelector(".study-find")');
  for (const key of F.GOALS[F.goal("clockmaking")]?.title.toLowerCase() ?? "") await j.input("key", key);
  const found = selectedStudy("clockmaking");
  await j.until("the exact study", centre(found));
  for (let i = 0; i < 5; i++) await j.press("Zoom in");
  await j.until("the use of the clock", `${found}?.querySelector(".study-use")?.offsetHeight > 0`);
  if (phone) await j.press("Close", button("Close", "#panel .k-head button"));
  else await j.input("key", "Escape");
  await j.until("research closed", 'document.querySelector("#panel").hidden');
}

// ---------- designs and Factories ----------

/**
 * Tester's yard: tier 6's commission done, so the rules let it keep designs; the Clock's down side open; and a bench
 * making gears between its belts on the yard's own ground, for a block to save. Leaf lays the yard on its home's
 * land, so where its pieces stand is asked of the page (`worksPieces`).
 */
function testerYard(): F.Yard {
  const y = F.create({ tier: 7, seed: 3 });
  const under = F.clockOpenedBy("underclock");
  if (under !== null && !y.done.includes(under)) y.done.push(under);
  F.reopen(y);
  const { w, h } = y.land;
  const clear = (x: number, z: number): boolean => {
    const i = z * w + x;
    const plot = y.land.plots[y.land.plot[i] ?? -1]?.plot;
    const mine = x >= 0 && z >= 0 && x < w && z < h && plot !== undefined && y.plots.includes(plot);
    return mine && y.kind[i] === F.NONE && y.land.deposit[i] === F.NONE && y.land.water[i] === 0;
  };
  const all = (x0: number, z0: number, wide: number, high: number): boolean =>
    Array.from({ length: wide * high }, (_, k) => clear(x0 + (k % wide), z0 + Math.floor(k / wide))).every(Boolean);
  const tiles = Array.from({ length: w * h }, (_, i): [number, number] => [i % w, Math.floor(i / w)]);
  // The bench, the two belts into its back, the two into its side and the two out of its front (`benchBlock`).
  const bench = tiles.find(([x, z]) => all(x - 2, z, 5, 1) && all(x, z - 2, 1, 2));
  if (!bench) throw Error("No clear ground for the bench");
  // Built beside the pieces the yard has to hand, not from them: the other rows find those as they were.
  const toHand = Uint8Array.from(y.spare);
  y.spare.fill(0);
  benchBlock(y, ...bench);
  y.spare.set(toHand);
  y.history = [];
  return y;
}
const TESTER = testerYard();

interface Tile {
  readonly x: number;
  readonly y: number;
}
const isTile = (v: unknown): v is Tile =>
  typeof v === "object" && v !== null && "x" in v && "y" in v && typeof v.x === "number" && typeof v.y === "number";
/** A tile of the yard, where it lies on the screen, the camera left as it is. */
const tileAt = (t: Tile, dx = 0, dz = 0): string => `win.worksYardAt(${t.x + dx}, ${t.y + dz})`;
/** The bench's own tile, as the page has the yard. */
async function benchTile(j: Journey): Promise<Tile> {
  const bench = await j.read('win.worksPieces("Bench")[0]');
  if (!isTile(bench)) throw Error("No bench in the yard");
  return bench;
}
/** Where a Factory goes: the middle of three clear tiles by three with nothing beside them, the nearest the depot. Or where one stands. */
async function factoryTile(j: Journey, standing = false): Promise<Tile> {
  const spot = await j.read(standing ? 'win.worksPieces("Modular Machine")[0]' : "win.worksFreeTiles(1)[0]");
  if (!isTile(spot)) throw Error(standing ? "No Modular Machine in the yard" : "No clear ground for a Modular Machine");
  return spot;
}
const SLOT = `document.querySelector('#dock [aria-label="Modular Machine"]')`;
const said = 'document.querySelector("#hand .say")?.innerText.trim()';
const line = (label: string): string => button(label, "#hand button");
const cardNamed = (name: string): string =>
  `document.querySelector(".k-info.pinned .k-name")?.innerText.trim() === ${JSON.stringify(name)}`;
const inHand = (tool: string): string => `${button(tool)}?.getAttribute("aria-pressed") === "true"`;

/** Drags the yard, nothing in hand, until a tile is near the middle of what the interface leaves clear. */
async function bring(j: Journey, t: Tile): Promise<void> {
  for (let n = 0; n < 8; n++) {
    const p = await j.point(tileAt(t));
    const [dx, dy] = [960 - p.x, 460 - p.y];
    if (Math.abs(dx) <= 220 && Math.abs(dy) <= 130) return;
    const [mx, my] = [Math.max(-600, Math.min(600, dx)), Math.max(-300, Math.min(300, dy))];
    await j.input("down", 960, 460);
    await j.input("move", 960 + Math.round(mx / 3), 460 + Math.round(my / 3));
    await j.input("move", 960 + mx, 460 + my);
    await j.input("up", 960 + mx, 460 + my);
    await steadyCamera(j, "yard after drag");
  }
  throw Error(`Tile ${t.x}, ${t.y} never came into view`);
}

/** Show me can leave the next piece off the screen. Drag the yard to bring it back. */
async function nearDepot(j: Journey, dx: number, dy: number): Promise<Tile> {
  await steadyCamera(j, "the yard");
  const depot = await j.read('win.worksPieces("Depot")[0]');
  if (!isTile(depot)) throw Error("No depot in the yard");
  const t = { x: depot.x + dx, y: depot.y + dy };
  const tile = tileAt(t);
  if (phone) return bringOnPhone(j, tile, steadyCamera);
  await bring(j, t);
  return j.point(tile);
}

/** Select taken and the bench's block marked by a drag across it. */
async function markBlock(j: Journey): Promise<void> {
  const bench = await benchTile(j);
  await bring(j, bench);
  await j.press("Select");
  await j.until("Select in hand", inHand("Select"));
  const from = await j.point(tileAt(bench, -1, -1));
  const to = await j.point(tileAt(bench, 1, 0));
  await j.input("down", from.x, from.y);
  await j.input("move", Math.round((from.x + to.x) / 2), Math.round((from.y + to.y) / 2));
  await j.input("move", to.x, to.y);
  await j.input("up", to.x, to.y);
  await j.until("the block marked: 4 pieces", `${said}?.startsWith("4 pieces")`);
}

/** Escape until Select has nothing marked and is put away: a card first, then the mark, then the tool. */
async function putAway(j: Journey): Promise<void> {
  for (let n = 0; n < 3; n++) {
    if (!(await j.read(inHand("Select")))) return;
    await j.input("key", "Escape");
  }
  await j.until("Select put away", `!(${inHand("Select")})`);
}

/** Fika asked for her questions: whether the one about Factories is among them; then put away. */
async function fikaAsks(j: Journey): Promise<boolean> {
  await j.press("Fika", 'document.querySelector("#cat")');
  await j.until("Fika's questions", 'document.querySelector("#catsay button")');
  const more = button("More", "#catsay button");
  if (await j.read(`Boolean(${more})`)) {
    await j.press("More", more);
    await j.until("every question", `!(${more})`);
  }
  const asks = await j.read(
    '[...document.querySelectorAll("#catsay button")].some(b => /inside a Modular Machine/.test(b.innerText))',
  );
  await j.press("Never mind");
  await j.until("Fika put away", '!document.querySelector("#catsay button")');
  return asks === true;
}

/** A member enters from Town with the commission finished and no special URL. */
async function factorySlot(j: Journey): Promise<void> {
  const close = button("Close", ".c-dock button");
  if (await j.read(`Boolean(${close})`)) await j.press("Close", close);
  await j.until("the Modular Machine's slot in the dock", SLOT);
  await markBlock(j);
  if (await j.read(`Boolean(${line("Save as a design")})`)) throw Error("Modular Machine belongs in the dock");
  await j.input("key", "Escape");
  await j.until("the mark put away", `!(${said}?.startsWith("4 pieces"))`);
  if (await j.read(`Boolean(${line("Designs")})`)) throw Error("Select offers old designs");
  await putAway(j);
  if (!(await fikaAsks(j))) throw Error("Fika has no question about Modular Machines");
}

/** Place the ordinary Factory tool on open ground, exactly like a bench. */
async function placeFactory(j: Journey): Promise<void> {
  const spot = await factoryTile(j);
  await bring(j, spot);
  await j.press("Modular Machine", SLOT);
  await j.until("a Modular Machine in hand", inHand("Modular Machine"));
  const at = await j.point(tileAt(spot));
  await j.input("hoverAt", `({x:${at.x},y:${at.y}})`);
  await j.until(
    "a Modular Machine aimed on clear ground",
    `${inHand("Modular Machine")} && ${said}?.startsWith("Modular Machine")`,
  );
  await j.picture("factory-ghost", 400);
  await j.input("tap", at.x, at.y);
  await j.until("the Modular Machine set down", 'win.worksPieces("Modular Machine").length === 1');
  await j.input("key", "Escape");
  await j.until("nothing in hand", `!(${inHand("Modular Machine")})`);
}

/** The Factory's card by a press on it, and its Clock, which goes down only, dragged to 50%. */
async function clockDown(j: Journey): Promise<void> {
  const at = await j.point(tileAt(await factoryTile(j, true)));
  await j.input("tap", at.x, at.y);
  await j.until(
    "the Modular Machine card and both ends of each connection",
    `${cardNamed("Modular Machine")} && document.querySelector(".k-info.pinned .mill-locator")`,
  );
  await j.picture("factory-card");
  await j.press("Clock", 'document.querySelector(".k-info.pinned .clk-open")');
  const slide = 'document.querySelector("#clock .clk-slide")';
  await j.until(
    "its Clock, to 100% and no further",
    `${slide}?.getAttribute("aria-valuemax") === "100" && document.querySelector("#clock.slotless")`,
  );
  const rail =
    '(() => { const r = document.querySelector("#clock .clk-rail").getBoundingClientRect(); return { x: r.x, y: r.y + r.height / 2, w: r.width }; })()';
  const r = await j.read(rail);
  if (typeof r !== "object" || r === null || !("w" in r) || typeof r.w !== "number") throw Error("No Clock rail");
  const from = await j.point(rail);
  await j.input("down", from.x + Math.round(r.w), from.y);
  await j.input("move", from.x + Math.round(r.w * 0.75), from.y);
  await j.input("move", from.x + Math.round(r.w / 2), from.y);
  await j.input("up", from.x + Math.round(r.w / 2), from.y);
  await j.until("the Clock at 50%", 'document.querySelector("#clock-percent")?.value === "50"');
  await j.picture("factory-clock");
  await j.input("key", "Escape");
  await j.until("the Clock put away", '!document.querySelector("#clock")');
}

const enterFloor = button("Step inside", ".k-info.pinned button");
const outside = button("Outside", ".mill-bar button");

async function enterFactory(j: Journey, spot: Tile): Promise<void> {
  if (!(await j.read(`Boolean(${enterFloor})`))) await j.tap("Modular Machine", await j.point(tileAt(spot)));
  await j.press("Step inside", enterFloor);
  await j.until("the floor and its four wall openings", `(${outside}) && win.worksPieces("Wall opening").length === 4`);
  if (await j.read(`Boolean(${SLOT})`)) throw Error("A Modular Machine cannot be nested");
  await steadyCamera(j, "Modular Machine floor");
}

async function floorCamera(j: Journey): Promise<void> {
  await enterFactory(j, await factoryTile(j, true));
  await j.picture("factory-empty");
  const wall = { x: 0, y: 7 };
  const fit = Number(await j.read(scale));
  const fitted = await j.point(tileAt(wall));
  await bring(j, wall);
  const here = await j.point(tileAt(wall));
  if (here.x - fitted.x < 100) throw Error("The floor is pinned at its edge");
  await j.input("wheel", here.x, here.y, -100);
  await j.until("a closer look", `${scale} > ${fit}`);
  await steadyCamera(j, "Modular Machine zoom");
  const close = Number(await j.read(scale));
  const aimed = await j.point(tileAt(wall));
  if (close > fit * 1.126 || Math.hypot(aimed.x - here.x, aimed.y - here.y) > 4)
    throw Error("One wheel step skipped past the wall opening");
  await j.press("Outside", outside);
  await j.until("back at the shell", `(${SLOT}) && !(${outside})`);
  await j.press("Inside", button("Inside", ".mill-bar button"));
  await j.until("the same close-up", `(${outside}) && Math.abs(${scale}-${close}) < 0.001`);
  await steadyCamera(j, "return inside");
  const back = await j.point(tileAt(wall));
  if (Math.hypot(aimed.x - back.x, aimed.y - back.y) > 2) throw Error("Lost the opening on return");
  await j.press("Fit", button("Fit", ".mill-bar button"));
  await j.until("the whole floor", `Math.abs(${scale}-${fit}) < 0.001`);
  const reset = await j.point(tileAt(wall));
  if (Math.hypot(fitted.x - reset.x, fitted.y - reset.y) > 2) throw Error("Fit missed the floor");
}

async function stopInside(j: Journey): Promise<void> {
  const slot = button("Cart stop", "#dock button");
  const count = `Number.parseInt(${slot}?.querySelector(".k-dim")?.textContent)`;
  const before = Number(await j.read(count));
  if (!Number.isFinite(before)) throw Error("No Cart stop count");
  await j.press("Cart stop", slot);
  await j.tap("a stop on the floor", await j.point(tileAt({ x: 7, y: 5 })));
  await j.until("one more Cart stop", `win.worksPieces("Cart stop").length===1 && ${count}===${before + 1}`);
  await j.input("key", "Escape");
  await j.press("Outside", outside);
  await j.until("the same count outside", `(${SLOT}) && ${count}===${before + 1}`);
  await j.press("Inside", button("Inside", ".mill-bar button"));
  await j.until("back at the stop", `(${outside}) && win.worksPieces("Cart stop").length===1`);
  await j.press("Undo", button("Undo", "#yard-history button:enabled"));
  await j.until("the slot is free again", `!win.worksPieces("Cart stop").length && ${count}===${before}`);
  await steadyCamera(j, "back on the empty floor");
}

/** Follow a fresh Factory from the dock to its floor and back with a reusable line. */
async function buildInside(j: Journey): Promise<void> {
  const belts = 'win.worksPieces("Belt").length';
  await j.press("Belt", button("Belt", "#dock button"));
  const start = await j.point(tileAt({ x: 1, y: 7 }));
  const mid = await j.point(tileAt({ x: 9, y: 7 }));
  const end = await j.point(tileAt({ x: 17, y: 7 }));
  await j.input("down", start.x, start.y);
  await j.input("move", mid.x, mid.y);
  await j.input("move", end.x, end.y);
  await j.input("up", end.x, end.y);
  await j.until("the belt reaches the opposite opening", `${belts} === 17`);
  await j.input("key", "Escape");
  const history = "#yard-history button:enabled";
  await j.press("Undo", button("Undo", history));
  await j.until("the belt run undone inside", `${belts} === 0`);
  await j.press("Redo", button("Redo", history));
  await j.until("the run restored", `${belts} === 17`);
  await j.picture("factory-through");
  await j.press("Save layout", button("Save layout", ".mill-bar button"));
  await j.until("a layout name and preview", `document.querySelector('#code input[aria-label="Layout name"]')?.value`);
  await j.picture("factory-save");
  await j.press("Save", button("Save", "#code button:enabled"));
  await j.until("layout saved", 'document.querySelector("#code").hidden');
  await j.press("Outside", outside);
  await j.until("back at the shell", `(${SLOT}) && !(${outside}) && win.worksPieces("Modular Machine").length === 1`);
  await steadyCamera(j, "yard");
  await j.press("Inside", button("Inside", ".mill-bar button"));
  await j.until("straight back to the same line", `(${outside}) && ${belts} === 17`);
  await j.press("Outside", outside);
  await j.until("the same yard again", `(${SLOT}) && !(${outside})`);
  await steadyCamera(j, "yard");
}

/** Rates read the open machine. Pricing belongs only at placement. */
async function readRates(j: Journey): Promise<void> {
  const spot = await factoryTile(j, true);
  await j.tap("Modular Machine", await j.point(tileAt(spot)));
  await j.press("Rates", button("Rates", ".k-info.pinned button"));
  await j.until(
    "the machine's live and planned power with no quantity or price to change",
    `["Live", "Plan", "Power draw"].every(label => [...document.querySelectorAll("#code .mill-rates th")].some(h => h.textContent === label))
      && !document.querySelector('#code [aria-label="Total copies"]')
      && !/Next shell|Coins|×[0-9]/.test(document.querySelector("#code").textContent)`,
  );
  await j.press("Close", button("Close", "#code button"));
  await j.until(
    "back to the machine",
    'document.querySelector("#code").hidden && win.worksPieces("Modular Machine").length === 1',
  );
}

/** A second placement must contain the actual floor. Editing it leaves the first running as it was. */
async function copyFactory(j: Journey): Promise<void> {
  const original = await factoryTile(j, true);
  const target = await factoryTile(j);
  await bring(j, target);
  await j.press("Modular Machine", SLOT);
  await j.press("Saved layouts", line("Saved layouts"));
  await j.until("the saved line", 'document.querySelector("#code .mill-plans button")');
  await j.picture("factory-plans");
  await j.press("Place", button("Place", "#code button:enabled"));
  await j.until("copy in hand", `document.querySelector("#code").hidden && ${inHand("Modular Machine")}`);
  await j.tap("place a copy", await j.point(tileAt(target)));
  await j.until("two Modular Machines", 'win.worksPieces("Modular Machine").length === 2');
  await j.input("key", "Escape");
  await enterFactory(j, target);
  await j.until("the copied belts", 'win.worksPieces("Belt").length === 17');
  await j.press("Bench", button("Bench", "#dock button"));
  await j.tap("a local edit", await j.point(tileAt({ x: 7, y: 5 })));
  await j.until("a new bench", 'win.worksPieces("Bench").length === 1');
  await j.input("key", "Escape");
  await j.press("Save layout", button("Save layout", ".mill-bar button"));
  await j.until(
    "the first copy stays as it is unless selected",
    'document.querySelector("#code .mill-copies:not([hidden]) input")?.checked === false',
  );
  await j.press("Save", button("Save", "#code button:enabled"));
  await j.until("saved the revision", 'document.querySelector("#code").hidden');
  await j.press("Outside", outside);
  await j.until("back at both Modular Machines", 'win.worksPieces("Modular Machine").length === 2');
  await bring(j, original);
  await enterFactory(j, original);
  await j.until(
    "the original kept its line",
    'win.worksPieces("Belt").length === 17 && !win.worksPieces("Bench").length',
  );
  for (const [width, height] of [
    [360, 640],
    [390, 664],
  ] as const) {
    await j.input("size", width, height);
    for (const action of ["Outside", "Fit", "Rates", "Save layout"])
      await j.until(action + " reachable on the phone", centre(button(action, ".mill-bar button")));
    await j.press("Fit", button("Fit", ".mill-bar button"));
    await steadyCamera(j, "phone floor");
    await j.until(
      "both wall openings clear of the books",
      `[0,18].every(x => {
      const p = win.worksYardAt(x,7);
      return document.elementFromPoint(p.x,p.y)?.tagName === "CANVAS";
    })`,
    );
  }
  await j.picture("factory-phone");
  await j.press("Outside", outside);
  await j.until("returned to the yard on a phone", 'win.worksPieces("Modular Machine").length === 2');
  await j.input("size", 1920, 1080);
}

async function dismantleFactory(j: Journey): Promise<void> {
  const count = 'win.worksPieces("Modular Machine").length';
  const spot = await factoryTile(j, true);
  await bring(j, spot);
  await j.tap("Modular Machine", await j.point(tileAt(spot)));
  const remove = 'document.querySelector(".k-info.pinned .remove-piece")';
  const confirm = button("Remove anyway", ".dock-shade button");
  await j.until("the machine card", remove);
  await reveal(j, remove);
  await j.press("Remove", remove);
  await j.until("warn before losing goods", confirm);
  await j.press("Cancel", button("Cancel", ".dock-shade button"));
  await j.until("both machines stayed", `!${confirm} && ${count} === 2`);
  if (!(await j.read(`Boolean(${remove})`))) await j.tap("Modular Machine", await j.point(tileAt(spot)));
  await j.until("the machine card", remove);
  await reveal(j, remove);
  await j.press("Remove", remove);
  await j.press("Remove anyway", confirm);
  await j.until("one machine removed", `${count} === 1`);
  await j.press("Undo", button("Undo", "#yard-history button:enabled"));
  await j.until("the machine returned", `${count} === 2`);
  await enterFactory(j, spot);
  await j.until("the belts came back", 'win.worksPieces("Belt").length === 17');
  await j.press("Outside", outside);
  await j.until("back in the yard", `${count} === 2`);
}

/** A key opens the same building on a second visit. Door, repair and furniture
 * targets use the live canvas and the same art pixels as a pointer. */
async function interiors(j: Journey, own: boolean): Promise<void> {
  await putAway(j);
  // A ride leaves the outpost card above the yard while the desktop frame resizes.
  const close = button("Close", ".c-dock button");
  if (await j.read(`Boolean(${close})`)) await j.press("Close", close);
  await j.until("back at the home yard", `win.innerWidth===1920 && !${onMap} && win.worksPieces("Bench").length`);
  const depot = await j.read('win.worksPieces("Depot")[0]');
  if (!isTile(depot)) throw Error("No Depot in the yard");
  const bookPositions = `[...document.querySelectorAll('#purse,#power,[data-book="orders"],[data-book="research"],[data-book="notices"],#corner .way-out')].map(b=>{
    const r=b.getBoundingClientRect();
    return [r.x,r.y,r.width,r.height].map(Math.round).join();
  }).join(";")`;
  const enterHQ = async () => {
    await bring(j, depot);
    const p = await j.point(tileAt(depot));
    await j.input("tap", p.x, p.y);
    await j.until("Depot open", button("Headquarters", ".k-info.pinned button"));
    await j.picture("hq-depot");
    const books = await j.read(bookPositions);
    await j.press("Headquarters", button("Headquarters", ".k-info.pinned button"));
    await j.until(
      "the office and the Works books in place",
      `document.querySelector(".hq-canvas") && ${bookPositions}===${JSON.stringify(books)}`,
    );
  };
  const floorPoint = (x: number, y: number) =>
    j.point(
      `(()=>{const c=document.querySelector(".hq-canvas"),r=c.getBoundingClientRect();return {x:r.x+r.width*(16*(${x})-Number(c.dataset.left))/c.width,y:r.y+r.height*(16*(${y})-Number(c.dataset.top))/c.height}})()`,
    );
  const walk = async (x: number, y: number) => {
    const p = await floorPoint(x, y);
    await j.input("tap", p.x, p.y);
  };
  const closeItem = () => j.press("Close", button("Close", ".k-info.pinned button"));
  const clearBooks = () =>
    j.until(
      "room name and book buttons clear of the hand",
      `(() => {
    const title=document.querySelector(".hq-name"), top=document.querySelector("#hand").getBoundingClientRect().top;
    return title.scrollWidth<=title.clientWidth && [...document.querySelectorAll("#side button")].every(b=>{
      const r=b.getBoundingClientRect();
      if (!r.width) return true;
      return r.bottom<=top && (b.disabled || b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)));
    });
  })()`,
    );
  // A control can change what it says, but the same tile and the same tool
  // must still lie under the pointer afterwards. Include camera movement.
  const layout = `(() => {
    const c=document.querySelector(".hq-canvas"), r=c.getBoundingClientRect();
    const tool=document.querySelector("#tools button"), t=tool.getBoundingClientRect();
    return [r.x-r.width*Number(c.dataset.left)/c.width,r.y-r.height*Number(c.dataset.top)/c.height,
      r.width/c.width,r.height/c.height,t.x,t.y,t.width,t.height].map(n=>Math.round(n*10)).join();
  })()`;
  const stationary = async (before: unknown, action: string) => {
    const after = await j.read(layout);
    if (before !== after) throw Error(action + " moved the floor or tools: " + String(before) + " to " + String(after));
  };
  const ready = "document.querySelector('.hq[aria-busy=\"false\"] .hq-canvas')";
  const room = async (label: string) => {
    await j.until(label, `${ready}&&document.querySelector(".hq-name")?.innerText===${JSON.stringify(label)}`);
    await j.until("clear view", `${ready}.getAnimations().length===0`);
    await j.read(
      `new Promise(resolve=>{
      let last,rest=0;
      function frame(){
        const c=${ready};
        const pos=c&&[c.dataset.top,c.dataset.left,c.clientWidth,c.clientHeight].join();
        rest=pos&&pos===last?rest+1:0;
        last=pos;
        if(rest>=5)resolve(true);
        else win.requestAnimationFrame(frame);
      }
      frame();
    })`,
      6000,
      label + " still moving",
    );
  };
  const pressTwice = async (question: string, answer: string) => {
    const aim = centre(button(question, ".hq-sheet button:enabled"));
    await j.until("reachable " + question, aim);
    const { x, y } = await j.point(aim);
    await j.input("tap", x, y);
    await j.input("tap", x, y);
    await j.until(
      "a second press still needs a decision to " + question,
      `${ready} && ${button(question, ".hq-sheet button:disabled")} && ${centre(button(answer, ".hq-sheet button:enabled"))}`,
    );
  };
  if (own)
    await j.rows([
      [
        "Open my own office on the plot and check the yard’s orders at the desk",
        async () => {
          await enterHQ();
          await room("Office");
          await j.picture("hq-office");
          const before = await j.read(layout);
          await walk(8.5, 3.5);
          await j.until("desk on a Works card", button("Orders", ".k-info.pinned button"));
          await stationary(before, "Inspecting a desk");
          await j.picture("hq-terminal");
          await j.press("Orders", button("Orders", ".k-info.pinned button"));
          await bookInPlace(j, "orders");
          await j.picture("hq-desk");
          await j.press("Close", button("Close", "#panel button"));
          await stationary(before, "Opening and closing Orders");
          await walk(8.5, 3.5);
          await j.until("desk reopened", button("Orders", ".k-info.pinned button"));
          if (await j.read("Boolean(" + button("Research", ".k-info.pinned button") + ")")) {
            await j.press("Research", button("Research", ".k-info.pinned button"));
            await bookInPlace(j, "research");
            await j.input("key", "Escape");
          } else await closeItem();
        },
      ],
      [
        "Pick and rotate a chair, place another, copy it with Q, and remove all three with the yard spade",
        async () => {
          const before = await j.read(layout);
          const held = (label: string) => button(label, '#tools button[aria-pressed="true"]');
          const chair = button("Oak chair", "#tools button");
          const slot = await j.point(centre(chair));
          await j.input("move", slot.x, slot.y);
          await j.until(
            "hover shows the chair’s footprint before picking it up",
            'document.querySelector(".k-info .k-info-tag")?.innerText.includes("1 × 1")',
          );
          await j.picture("hq-slot");
          await j.press("Oak chair", chair);
          await j.until("rotation in the action line", button("Rotate", "#hand button"));
          await j.input("key", "r");
          await walk(4.5, 6.5);
          await j.until("same chair ready for another placement", `${ready} && ${held("Oak chair")}`);
          await walk(5.5, 6.5);
          await j.until("second chair set down", ready);
          await j.input("key", "Escape");
          const p = await floorPoint(4.5, 6.5);
          await j.input("move", p.x, p.y);
          await j.input("key", "q");
          await j.until("picked the chair under the pointer", held("Oak chair"));
          await walk(6.5, 6.5);
          await j.until("third chair set down", ready);
          await j.picture("hq-seats");
          await j.input("key", "e");
          await j.until("Remove in hand", held("Remove"));
          for (const x of [6.5, 5.5, 4.5]) {
            await walk(x, 6.5);
            await j.until("ready to remove another", `${ready} && ${held("Remove")}`);
          }
          await j.input("key", "Escape");
          await j.until("spade put away", `!document.querySelector('#tools [aria-pressed="true"]')`);
          await stationary(before, "Building, copying and removing furniture");
        },
      ],
      [
        "Draw a floor, undo a whole mirrored stroke and hang a light in the office",
        async () => {
          const before = await j.read(layout);
          await j.press("Rooms", button("Rooms", "#books button"));
          await j.until("room plans settled", 'document.querySelector("#panel").getAnimations().length===0');
          await j.picture("hq-layout");
          await j.press("Finish", button("Finish", "#panel button"));
          await j.press("Birch", button("Birch", ".hq-tools button"));
          await j.press("Floor", button("Floor", ".hq-modes button"));
          await j.input("key", "ArrowRight");
          await j.until("one arrow key selected the Wall tab", button("Wall", '.hq-modes [aria-selected="true"]'));
          await j.input("key", "ArrowLeft");
          await j.until("back to Floor", button("Floor", '.hq-modes [aria-selected="true"]'));
          await stationary(before, "Choosing a floor finish");
          await j.press("Wool", button("Wool", ".hq-tools button"));
          await j.press("Mirror");
          const a = await floorPoint(3.5, 2.5),
            b = await floorPoint(7.5, 2.5);
          await j.input("down", a.x, a.y);
          await j.input("move", b.x, b.y);
          await j.input("up", b.x, b.y);
          await j.press("Undo", button("Undo", "#hand button"));
          await j.press("Redo", button("Redo", "#hand button"));
          await j.press("Box", button("Box", ".hq-tools button"));
          const c = await floorPoint(3.5, 3.5),
            d = await floorPoint(3.5, 5.5);
          await j.input("down", c.x, c.y);
          await j.input("move", d.x, d.y);
          await j.input("up", d.x, d.y);
          await j.press("Walnut", button("Walnut", ".hq-tools button"));
          await walk(3.5, 2.5);
          await j.picture("hq-mosaic");
          await j.press("Wall", button("Wall", ".hq-modes button"));
          await j.input("phone", 360, 800);
          await j.until(
            "a phone palette",
            "win.innerWidth===360 && document.querySelector('.hq-finish')?.offsetWidth<=360",
          );
          await j.press("Hanging lamp");
          await walk(4.5, -2.5);
          await j.press("Wall shelves");
          await walk(13.5, -2.5);
          await j.picture("hq-rail");
          await clearBooks();
          await j.press("Save look");
          await j.until("my floor saved", `${ready}&&!document.querySelector(".hq-tools")`);
          await j.input("size", 1920, 1080);
          await j.until("office desktop", "win.innerWidth===1920");
          await room("Office");
          await j.picture("hq-my-floor");
          await j.press("Leave", button("Leave", "#visit button"));
          await j.until("back in my yard", '!document.querySelector(".hq")');
          await j.until("yard tools restored", centre(button("Belt", "#tools button")));
          await j.until(
            "the office controls have gone",
            '!document.querySelector("#books .indoor") && document.querySelector("#visit").hidden',
          );
          await enterHQ();
          await room("Office");
          await j.press("Rooms", button("Rooms", "#books button"));
          await j.press("Finish");
          await j.until("my own floor persisted", button("Birch", '.hq-tools [aria-pressed="true"]'));
          await j.press("Cancel", button("Cancel", "#hand button"));
        },
      ],
      [
        "Extend my plot with an empty study and move the working desk across the threshold",
        async () => {
          await j.press("Build", button("Build", "#tools button"));
          await j.until("a later room plan is still locked", button("Build Room", ".hq-samples button:disabled"));
          await j.picture("hq-personal-plans");
          await j.press("Build Study");
          await j.press("East", button("East", ".hq-sides button"));
          await j.press("Furnished", button("Furnished", "#hand button"));
          await j.press("Full", button("Full", ".hq-tools button"));
          await j.press("Place room");
          await room("Study");
          await j.press("Map", button("Map", "#corner [data-toggle=floor]"));
          await room("Study");
          await walk(8.5, 3.5);
          await j.press("Move", button("Move", ".k-info.pinned button"));
          await walk(23.5, 4.5);
          await j.until("desk in the study", `${ready}&&document.querySelector(".hq-hint").innerText==="Moved."`);
          await j.picture("hq-study");
          await walk(23.5, 4.5);
          await j.press("Orders", button("Orders", ".k-info.pinned button"));
          await bookInPlace(j, "orders");
          await j.input("key", "Escape");
        },
      ],
      [
        "Pack the study and reopen it against the other wall with the same desk",
        async () => {
          await j.press("Rooms", button("Rooms", "#books button"));
          await j.press("Store", button("Store", ".hq-sheet button"));
          await room("Office");
          await j.press("Leave", button("Leave", "#visit button"));
          await j.until("back in my yard", '!document.querySelector(".hq")');
          await enterHQ();
          await room("Office");
          await j.press("Build", button("Build", "#tools button"));
          await j.press("Stored", button("Stored", "#panel button"));
          await j.picture("hq-packed");
          await j.press("Unpack Study");
          await j.press("West", button("West", ".hq-sides button"));
          await j.press("Place room");
          await room("Study");
          await j.press("Map", button("Map", "#corner [data-toggle=floor]"));
          await room("Study");
          await j.picture("hq-west-study");
          await walk(-6.5, 4.5);
          await j.until("the desk came along", button("Orders", ".k-info.pinned button"));
          await closeItem();
        },
      ],
      [
        "Look for a forgotten wing on the plot, clear its boards and get the water running",
        async () => {
          await j.press("Back", button("Back", "#visit button"));
          await room("Office");
          await j.press("Build", button("Build", "#tools button"));
          await j.press("Old wings", button("Old wings", "#panel button"));
          await j.picture("hq-old-wings");
          await j.input("phone", 360, 800);
          await j.until(
            "the restoration choices on a phone",
            `win.innerWidth===360 && document.querySelector('.hq-sheet')?.offsetWidth<=360 &&
            [...document.querySelectorAll(".hq-samples button")].every(b=>{
              const {top,bottom}=b.getBoundingClientRect();
              return b.querySelector("canvas").getBoundingClientRect().top>=top &&
                b.querySelector("small").getBoundingClientRect().bottom<=bottom;
            })`,
          );
          await j.picture("hq-project-phone");
          await j.press("Find Overgrown glasshouse");
          await j.picture("hq-uncover-plan");
          await j.press("East", button("East", ".hq-sides button"));
          await j.press("Uncover", button("Uncover", "#hand button"));
          await j.until("the wing is mine", `${ready}&&!document.querySelector(".hq-tools")`);
          await j.input("size", 1920, 1080);
          await j.until("the desktop again", "win.innerWidth===1920");
          await room("Office");
          await j.until(
            "the whole floor stayed in view",
            button("Map", '#corner [data-toggle=floor][aria-pressed="true"]'),
          );
          await room("Office");
          await j.picture("hq-uncovered");
          await walk(18.5, 5.5);
          await j.press("Clear boards");
          await room("Glasshouse");
          await walk(31, 5);
          await j.press("Fix pump");
          await j.until(
            "two repairs remain",
            `${ready} && document.querySelector(".hq-hint").innerText.startsWith("2 repairs")`,
          );
          await j.press("Leave", button("Leave", "#visit button"));
          await j.until("home after building", '!document.querySelector(".hq")');
        },
      ],
    ]);
  else
    await j.rows([
      [
        "Enter a separate company building by invitation and decorate together",
        async () => {
          await enterHQ();
          await room("Office");
          await j.press("Companies", button("Companies", "#books button"));
          await j.press("Join", button("Join", "#panel button"));
          await room("Great hall");
          await walk(5.5, 6.5);
          await j.press("Pet", button("Pet", ".k-info.pinned button"));
          await j.until("the employee can change the company floor", button("Tuck in", ".k-info.pinned button"));
          await j.picture("hq-hall");
          const width = Number(await j.read("document.querySelector('.hq-canvas').width"));
          await j.press("Map", button("Map", "#corner [data-toggle=floor]"));
          await j.until("the full floor", `document.querySelector('.hq-canvas').width>${width}`);
          await j.picture("hq-plan");
          await j.press("Map", button("Map", "#corner [data-toggle=floor]"));
          await j.until("a closer look", `document.querySelector('.hq-canvas').width<${width}`);
          await j.press("Map", button("Map", "#corner [data-toggle=floor]"));
        },
      ],
      [
        "Open the library and find the boarded observatory behind it",
        async () => {
          await walk(-0.5, 4.5);
          await j.press("Open Library");
          await room("Library");
          await walk(-9.5, -2);
          await j.press("Pull the book");
          await j.until("the boards", `${ready}&&document.querySelector(".hq-hint").innerText.includes("boards")`);
          await j.picture("hq-boarded");
          await walk(-9.5, -2);
          await j.press("Clear boards");
          await room("Observatory");
          await j.picture("hq-observatory");
          await walk(-10.5, -8.5);
          await j.press("Wind stars");
          await j.until("the orrery turns", button("Stop stars", ".k-info.pinned button"));
          await closeItem();
          await j.picture("hq-stars");
          await j.press("Back", button("Back", "#visit button"));
          await room("Library");
          await j.press("Back", button("Back", "#visit button"));
          await room("Great hall");
        },
      ],
      [
        "Climb the stairs and walk straight from the landing into the bedroom",
        async () => {
          await walk(12.5, 0.5);
          await room("Corridor");
          await j.picture("hq-upstairs");
          await walk(2.5, 2.5);
          await room("Bedroom");
          await j.picture("hq-bedroom");
          await j.press("Back", button("Back", "#visit button"));
          await room("Corridor");
        },
      ],
      [
        "Copy the company bedroom and turn down its own bed",
        async () => {
          await j.press("Build", button("Build", "#tools button"));
          await j.press("Our rooms");
          await j.picture("hq-copies");
          await j.press("Copy Bedroom");
          await j.press("East", button("East", ".hq-sides button"));
          await j.input("phone", 360, 800);
          await j.until(
            "a phone plan",
            "win.innerWidth===360 && document.querySelector('.hq-tools')?.offsetWidth<=360",
          );
          await j.picture("hq-draft-phone");
          await clearBooks();
          await j.press("Place room");
          await room("Bedroom");
          await j.picture("hq-copy-phone");
          await walk(23.5, -1.5);
          await j.press("Turn down");
          await j.until("the other quilt", button("Make bed", ".k-info.pinned button"));
          await closeItem();
          await j.input("size", 1920, 1080);
          await j.until("the upstairs row", "win.innerWidth===1920");
          await j.press("Map", button("Map", "#corner [data-toggle=floor]"));
          await j.picture("hq-cabins");
          await walk(-3.5, 0.5);
          await j.until("the first quilt stayed tucked in", button("Turn down", ".k-info.pinned button"));
          await closeItem();
          await j.press("Back", button("Back", "#visit button"));
          await room("Corridor");
          await j.press("Back", button("Back", "#visit button"));
          await room("Great hall");
        },
      ],
      [
        "Walk into the broken glasshouse, repair it and light a lamp on a phone",
        async () => {
          await walk(18.5, 4.5);
          await room("Glasshouse");
          await j.picture("hq-broken");
          for (const [x, y, fix] of [
            [4, 3, "Replace panes"],
            [8, 7, "Clear roots"],
            [12, 5, "Fix pump"],
          ] as const) {
            await walk(19 + x, y - 1);
            await j.press(fix);
            await j.until("repair saved", `${ready}&&!document.querySelector(".k-info.pinned")`);
          }
          await j.until("the glasshouse in bloom", 'document.querySelector(".hq-stage")?.getAnimations().length===0');
          await j.picture("hq-bloom");
          await j.press("Decorate");
          const labelsFit = () =>
            j.until(
              "legible furniture names",
              `document.querySelector(".hq-catalogue button") && document.querySelector(".hq-sheet").offsetWidth<=win.innerWidth &&
      [...document.querySelectorAll(".hq-catalogue button")].every(b=>{
        const area=b.getBoundingClientRect(),label=b.querySelector(".hq-label").getBoundingClientRect();
        return label.width>0 && label.left>=area.left && label.right<=area.right && label.bottom<=area.bottom;
      })`,
            );
          await labelsFit();
          await j.picture("hq-decorate");
          await j.input("phone", 360, 800);
          await j.until(
            "phone catalogue",
            "win.innerWidth===360 && document.querySelector('.hq-catalogue')?.offsetWidth<360",
          );
          await j.picture("hq-catalogue-phone");
          await labelsFit();
          const before = await j.read(layout);
          await j.press("Reading lamp", button("Reading lamp", ".hq-catalogue button"));
          await walk(27.5, 6.5);
          await j.until("preview before building", button("Build", "#hand button"));
          await stationary(before, "Aiming a reading lamp");
          await j.picture("hq-aim");
          await clearBooks();
          await j.press("Build", button("Build", "#hand button"));
          await j.until("furniture set down", `${ready}&&${button("Put away", "#hand button")}`);
          await j.press("Put away", button("Put away", "#hand button"));
          await stationary(before, "Building and putting the lamp away");
          await walk(27.5, 6.5);
          await j.press("Light", button("Light", ".k-info.pinned button"));
          await j.until("a reading lamp lit", button("Dim", ".k-info.pinned button"));
          await j.picture("hq-lit-phone");
          await j.input("size", 1920, 1080);
          await j.until("full width for the next wing", "win.innerWidth===1920");
          await j.picture("hq-lit");
          await closeItem();
          await j.press("Back", button("Back", "#visit button"));
          await room("Great hall");
        },
      ],
      [
        "Draft a furnished kitchen, change its size and slide its opening",
        async () => {
          await j.press("Build", button("Build", "#tools button"));
          await j.picture("hq-kits");
          await j.press("Build Kitchen");
          await j.until("a kitchen on the plan", button("Place room", "#hand button"));
          await j.picture("hq-draft");
          await j.press("Increase width");
          await j.press("Decrease depth");
          await j.press("Increase gap");
          const a = await floorPoint(8.5, -2),
            b = await floorPoint(7.5, -2);
          await j.input("down", a.x, a.y);
          await j.input("move", b.x, b.y);
          await j.input("up", b.x, b.y);
          await j.press("Place room");

          await room("Kitchen");
          await j.picture("hq-kitchen");
        },
      ],
      [
        "Refinish the kitchen on a phone and revisit the floor",
        async () => {
          await j.press("Rooms", button("Rooms", "#books button"));
          await j.press("Finish", button("Finish", "#panel button"));
          await j.until("a choice of materials", button("Terracotta", "#hand button"));
          await j.input("phone", 360, 800);
          await j.until("phone materials", "win.innerWidth===360");
          await j.picture("hq-finishes-phone");
          await j.press("Terracotta", button("Terracotta", "#hand button"));
          await j.press("Wallpaper", button("Wallpaper", "#hand button"));
          await j.picture("hq-wallpaper");
          await j.press("Save look");
          await j.until("saved the look", `${ready}&&!document.querySelector(".hq-tools")`);
          await j.input("size", 1920, 1080);
          await j.until("desktop after finishing", "win.innerWidth===1920");
          await room("Kitchen");
          await j.picture("hq-new-look");
          await j.press("Back", button("Back", "#visit button"));
          await room("Great hall");
          await j.press("Leave", button("Leave", "#visit button"));
          await j.until("left headquarters", '!document.querySelector(".hq")');
          await enterHQ();
          await room("Office");
          await j.press("Companies", button("Companies", "#books button"));
          await j.press("Enter", button("Enter", "#panel button"));
          await room("Great hall");
          await j.press("Rooms", button("Rooms", "#books button"));
          await j.picture("hq-rooms");
          await j.until("a new wing", button("Walk to Kitchen"));
          await j.until("library still open", button("Walk to Library"));
          await j.press("Walk to Glasshouse");
          await room("Glasshouse");
          await walk(27.5, 6.5);
          await j.until("a lamp still lit where the roots used to be", button("Dim", ".k-info.pinned button"));
          await closeItem();
        },
      ],
      [
        "Slide a corridor against the kitchen and walk through a new shortcut",
        async () => {
          await j.press("Build", button("Build", "#tools button"));
          await j.press("Build Corridor");
          await j.until("corridor preview", button("Place room", "#hand button"));
          const a = await floorPoint(24.5, -7.5),
            b = await floorPoint(22.5, -7.5);
          await j.input("down", a.x, a.y);
          await j.input("move", b.x, b.y);
          await j.input("up", b.x, b.y);
          await j.picture("hq-corridor");
          await j.press("Place room");
          await room("Corridor");
          await j.press("Rooms", button("Rooms", "#books button"));
          await j.picture("hq-west");
          await j.press("Shape", button("Shape", "#panel button"));
          await j.press("Increase depth");
          await j.press("Save shape");
          await j.until("corridor enlarged", `${ready}&&!document.querySelector(".hq-tools")`);
          await j.press("Rooms", button("Rooms", "#books button"));
          await j.press("Join · West · Kitchen");
          await j.press("Open full wall");
          await j.until("the whole shared side", button("Open full wall", '.hq-tools [aria-pressed="true"]'));
          await j.picture("hq-join");
          await j.press("Join rooms");
          await j.until("open shortcut", `${ready}&&!document.querySelector(".hq-tools")`);
          await j.press("Map", button("Map", "#corner [data-toggle=floor]"));
          await j.picture("hq-loop");
          await walk(17.5, -8.5);
          await room("Kitchen");
          await j.press("Back", button("Back", "#visit button"));
          await room("Great hall");
        },
      ],
      [
        "Leave the team, then found a company and manage its invitations",
        async () => {
          await j.press("Company");
          await j.until("an employee can leave", button("Leave company", "#panel button"));
          if (await j.read("Boolean(" + button("Invite", "#panel button") + ")"))
            throw Error("An employee could invite someone");
          await pressTwice("Leave company", "Leave now");
          await j.picture("hq-leave");
          await j.press("Cancel", button("Cancel", ".hq-sheet button"));
          await j.input("phone", 360, 800);
          await j.until("phone roster", "win.innerWidth===360");
          await pressTwice("Leave company", "Leave now");
          await j.picture("hq-leave-phone");
          await j.press("Leave now");
          await j.until("back at the company keys", button("Found company", "#panel button"));
          await j.input("size", 1920, 1080);
          await j.until("desktop company keys", "win.innerWidth===1920");
          await j.press("Found company");
          await room("Office");
          await j.press("Company");
          await j.press("Invite");
          await j.until("a roster search", 'document.querySelector(".hq-search")');
          await j.press("Invite", button("Invite", ".hq-neighbours .hq-row:first-child button"));
          await j.until(
            "the invited neighbour stayed put",
            button("Invited", ".hq-neighbours .hq-row:first-child button:disabled"),
          );
          await j.press("Roster", button("Roster", "#panel [role=tab]"));
          await j.until("pending invitation", button("Withdraw", "#panel button"));
          await pressTwice("Withdraw", "Withdraw now");
          await j.picture("hq-withdraw");
          await j.press("Withdraw now");
          await j.until("invitation withdrawn", `${ready}&&!${button("Withdraw", "#panel button")}`);
          await j.press("Close", button("Close", "#panel button"));
          await j.press("Leave", button("Leave", "#visit button"));
          await j.until("back in the yard", '!document.querySelector(".hq")');
        },
      ],
    ]);
}

// ---------- the reactor ----------

/**
 * Tester's reactor: the reactor's research done, and a reactor holding fuel rods on clear ground of its own plots nearest
 * the depot, with room along its bottom for a generator. It burns, and runs hot until one is laid.
 */
function reactorBlock(y: F.Yard): void {
  // The reactor's nine tiles and the generator's six below them, clear of the bar along the top of the view.
  const [x, z] = reactorGround(y, 3, 5, 1, 1);
  const built = F.build(y, F.REACTOR, x, z, 0, Infinity);
  if (!built.ok) throw Error(`No ground for the reactor: ${built.why}`);
  for (let n = 0; n < 4; n++) F.put(y.holders, F.holderOf(y, F.at(y, x, z)), F.ROD);
}

/** For a live visit (`steer`): the reactor's research done and a crate of 20 fuel rods by the depot, to build the rest by hand. */
function liveRods(y: F.Yard): void {
  const [x, z] = reactorGround(y, 3, 3, 1, 1);
  const built = F.build(y, F.CRATE, x, z, 0, Infinity);
  if (!built.ok) throw Error(`No ground for the crate: ${built.why}`);
  for (let n = 0; n < 20; n++) F.put(y.holders, F.holderOf(y, F.at(y, x, z)), F.ROD);
}

/**
 * The reactor's research done, and the tile nearest the depot with clear ground of its own plots `wide` by `high` round
 * it, from `left` tiles left of it and `up` tiles above.
 */
function reactorGround(y: F.Yard, wide: number, high: number, left: number, up: number): [number, number] {
  y.done = [...y.done, F.goal("reactor")];
  F.reopen(y);
  const { w, h, depot } = y.land;
  const clear = (x: number, z: number): boolean => {
    // sendBack builds a loading dock three tiles west of the depot.
    if (x === depot[0] - 3 && z === depot[1]) return false;
    const i = z * w + x;
    const plot = y.land.plots[y.land.plot[i] ?? -1]?.plot;
    const mine = x >= 0 && z >= 0 && x < w && z < h && plot !== undefined && y.plots.includes(plot);
    return mine && y.kind[i] === F.NONE && y.land.deposit[i] === F.NONE && y.land.water[i] === 0;
  };
  const room = (x: number, z: number): boolean =>
    Array.from({ length: wide * high }, (_, k) => clear(x - left + (k % wide), z - up + Math.floor(k / wide))).every(
      Boolean,
    );
  const near = Array.from({ length: w * h }, (_, i): [number, number] => [i % w, Math.floor(i / w)])
    .filter(([x, z]) => room(x, z))
    .toSorted(
      ([ax, az], [bx, bz]) => Math.hypot(ax - depot[0], az - depot[1]) - Math.hypot(bx - depot[0], bz - depot[1]),
    );
  return near[0] ?? [-1, -1];
}

/**
 * A live visit, steered from outside (`LEAF_JOURNEY_LIVE`, a folder): it runs the steps of `1.json`, writes what they
 * read to `1.done.json`, then waits for `2.json`, and so on, till a step says `quit` or `leave` (walk back in Town).
 * `press` a button by its words (optionally with its selector as in the rows above); `tile` (x, y of the yard) or `piece` (a kind's name, dx, dy) to tap; `move`, `down`
 * and `up` at a tile, for a drag; `key`; `sign` (a town); `wheel` (delta at the middle or a selector); `read` an expression of the page (`win`); `picture`; `wait` in ms.
 * Start it with `LEAF_JOURNEY_LIVE=DIR ./leaf journeys --part reactor --browser chromium`, for ten minutes' play before a piece opens.
 */
async function steer(j: Journey, dir: string): Promise<void> {
  const tileOf = async (x: number, y: number) => j.point(`win.worksYardAt(${x},${y})`);
  const pieceTile = async (name: string, dx: number, dy: number) => {
    const p = await j.read(`win.worksPieces(${JSON.stringify(name)})[0]`);
    if (!isTile(p)) throw Error(`No ${name} in the yard`);
    return tileOf(p.x + dx, p.y + dy);
  };
  for (let n = 1; ; n++) {
    const path = join(dir, `${n}.json`);
    let steps: unknown = null;
    // Read once it is whole: a file being written does not parse yet.
    while (steps === null) {
      steps = await Bun.file(path)
        .json()
        .catch(() => null);
      if (steps === null) await Bun.sleep(200);
    }
    const read: unknown[] = [];
    for (const step of Array.isArray(steps) ? steps : []) {
      const [kind, a, b, c] = Array.isArray(step) ? step : [];
      console.log(`live ${n}: ${JSON.stringify(step)}`);
      try {
        if (kind === "quit") return;
        if (kind === "leave") return leave(j);
        if (kind === "press") await j.press(String(a), typeof b === "string" ? b : undefined);
        else if (kind === "tile" || kind === "move" || kind === "down" || kind === "up") {
          const at = await tileOf(Number(a), Number(b));
          await j.input(kind === "tile" ? "tap" : kind, at.x, at.y);
        } else if (kind === "piece") {
          const at = await pieceTile(String(a), Number(b), Number(c));
          await j.input("tap", at.x, at.y);
        } else if (kind === "key") await j.input("key", String(a));
        else if (kind === "sign") {
          await steadyCamera(j, "the map");
          await j.tap(String(a), await j.point(`win.worksSigns().find(s => s.text === ${JSON.stringify(a)})`));
        } else if (kind === "wheel") {
          const at = typeof b === "string" ? await j.point(centre(b)) : { x: 960, y: 540 };
          await j.input("wheel", at.x, at.y, Number(a));
        } else if (kind === "read") read.push(await j.read(String(a)));
        else if (kind === "picture") await j.picture(String(a));
        else if (kind === "wait") await Bun.sleep(Number(a));
      } catch (error) {
        read.push(`${String(kind)}: ${String(error)}`);
      }
    }
    await Bun.write(join(dir, `${n}.done.json`), JSON.stringify(read));
  }
}

/** A generator laid along the bottom of the burning reactor takes its heat: its card says the power it makes. */
async function reactor(j: Journey): Promise<void> {
  const r = await j.read('win.worksPieces("Reactor")[0]');
  if (!isTile(r)) throw Error("No reactor in the yard");
  await bring(j, { x: r.x, y: r.y + 2 });
  const at = await j.point(tileAt(r, 0, 2));
  await j.press("Generator");
  await j.input("move", at.x, at.y);
  await j.picture("generator-aim", 200);
  await j.input("tap", at.x, at.y);
  await j.until("generator placed", button("Undo: Generator"));
  await j.input("key", "Escape");
  await j.input("tap", at.x, at.y);
  await j.until(
    "making power from the reactor",
    'document.body.innerText.includes("Making") && document.body.innerText.includes(" power")',
    8000,
  );
  await j.picture("reactor");
  await j.input("key", "Escape");
}

// The books slide in from the right, or up on a phone. Aim once the requested
// book is visible where it was laid out, even if the browser retains a finished animation.
function bookInPlace(j: Journey, book: "board" | "orders" | "research" | "orbit" | "tier"): Promise<void> {
  return j.until(
    `${book} in place`,
    `(() => {
      const panel = document.querySelector('#panel[data-panel="${book}"]:not([hidden])');
      if (!panel?.offsetWidth) return false;
      const r = panel.getBoundingClientRect();
      return win.getComputedStyle(panel).opacity === "1"
        && Math.abs(r.x - panel.offsetLeft) < 1 && Math.abs(r.y - panel.offsetTop) < 1;
    })()`,
  );
}

async function visitLeader(j: Journey): Promise<void> {
  await pressBook(j, "Top yards", 'document.querySelector("[data-book=board]")');
  await bookInPlace(j, "board");
  await j.press("The leading yard", 'document.querySelector(".board-row .member")');
  // Visit navigates the frame. Wait for the next animation frame in Town, as on leaving.
  const aim = await j.point(centre(button("Visit yard")));
  j.inside = false;
  await j.tap("Visit yard", aim);
  await j.until("the visit loaded", `${frame}?.contentWindow.document.body?.classList.contains("visiting")`);
  j.inside = true;
  await j.until(
    "the other member's yard",
    'document.body?.classList.contains("visiting") && win.worksPieces && document.querySelector("#visit .who")',
    12000,
  );
}

function orbitBook(j: Journey) {
  const close = () => j.press("Close", button("Close", "#panel button"));
  const tier = () => j.press("Tier", 'document.querySelector("button[data-book=tier]")');
  const panel = 'document.querySelector("#panel:not([hidden]) .orbit-book")';
  const inspect = async () => {
    await tier();
    await bookInPlace(j, "tier");
    await j.press("High Dock", 'document.querySelector(".orbit-link")');
    await bookInPlace(j, "orbit");
  };
  return { close, tier, panel, inspect };
}

async function keel(j: Journey): Promise<void> {
  const { close, panel, inspect } = orbitBook(j);
  await inspect();
  await j.press("Fund Keel");
  await j.picture("keel-price");
  await j.press("Cancel", button("Cancel", ".orbit-plan button"));
  await j.press("Fund Keel");
  const pay = 'document.querySelector(".orbit-confirm button")';
  await j.point(centre(pay));
  await j.until("the quoted price lights up", `${pay}?.getAttribute("aria-disabled") === null`);
  await j.press("Pay for the Keel", pay);
  await j.until("the Keel is funded", `${panel}?.innerText.includes("Funded")`);
  await j.picture("keel-funded");
  await close();
  await leave(j);
  await door(j);
  await inspect();
  await j.until("funded after reopening", `${panel}?.innerText.includes("Funded")`);
  await close();
  await visitLeader(j);
  await j.press("High Dock", button("High Dock", "#visit button"));
  await bookInPlace(j, "orbit");
  await j.until(
    "the other member's work, read only",
    `${panel}?.innerText.includes("12 / 34") && !${panel}.querySelector("button")`,
  );
  await j.picture("keel-visit");
  await close();
}

async function highDock(j: Journey): Promise<void> {
  const { close, tier, panel, inspect } = orbitBook(j);
  if (!process.env.LEAF_JOURNEY_PART) {
    await tier();
    await j.until(
      "projects stay dark",
      'document.querySelector("#panel:not([hidden])") && !document.querySelector(".orbit-link")',
    );
    await close();
    return;
  }
  await inspect();
  await j.until("one flight short", `${panel}?.innerText.includes("33 / 34")`);
  await j.picture("dock-last");
  await close();

  const tap = async (target: string) => {
    const p = await j.point(target);
    await j.input("tap", p.x, p.y);
  };
  await tap('(({x,y})=>win.worksYardAt(x,y))(win.worksPieces("Launch pad")[0])');
  await j.until("pad card", button("Road rocket", ".k-info.pinned button"));
  await j.picture("dock-pad");
  await j.press("Road rocket", button("Road rocket", ".k-info.pinned button"));
  await j.press("High Dock", button("High Dock", ".k-info.pinned button"));
  await bookInPlace(j, "orbit");
  await j.until("the final delivery", `${panel}?.innerText.includes("34 / 34")`);
  await j.press("Build on High Dock");
  await j.until(
    "a new deck",
    'win.worksPieces("Outpost house").length === 1 && !document.querySelector("#panel:not([hidden])")',
  );
  await j.picture("dock-builder");
  await j.press("Gatherer");
  await tap("win.worksYardAt(9,9)");
  const gatherer = 'win.worksPieces("Gatherer").length === 1';
  await j.until("gatherer on meteor iron", gatherer);
  await j.input("key", "Escape");
  const home = () => pressBook(j, "Build at home", button("Build at home", "#books button"));
  await home();
  await j.until("back home", 'win.worksPieces("Depot").length === 1');
  await j.press("Cart dock");
  await tap('(({x,y})=>win.worksYardAt(x-2,y))(win.worksPieces("Depot")[0])');
  await j.until("a landing for the hoist", 'win.worksPieces("Cart dock").length === 1');
  await j.input("key", "Escape");
  await inspect();
  await j.press("Build on High Dock");
  await j.until("the gatherer is still there", gatherer);
  await j.press("Loading dock");
  const loader = "win.worksYardAt(10,9)";
  await tap(loader);
  await j.until("a loading dock beside the gatherer", 'win.worksPieces("Loading dock").length === 1');
  await j.input("key", "Escape");
  await tap(loader);
  await j.press("Send home", button("Send home", ".k-info.pinned button"));
  await tap(loader);
  await j.until("a route down the hoist", button("Change cart dock", ".k-info.pinned button"));
  await j.until(
    "a new route queues loads",
    'document.querySelector(".k-info.pinned")?.innerText.includes("Waiting to unload") && !document.querySelector(".k-info.pinned")?.innerText.includes("Queue off")',
  );
  await j.picture("dock-hoist");
}

/** The brand new hoist is empty, with no income to mask a wrong charge. */
async function buyCarts(j: Journey): Promise<void> {
  const length = F.PROJECTS.flatMap((p) => p.stages).find((s) => s.key === "high-dock")?.deck?.distance;
  if (!length) throw Error("No hoist");
  const most = F.cartsMost(length);
  const coins = 'Number(document.querySelector("#purse .k-cur:not(.leaf) span")?.textContent.replaceAll(",", ""))';
  const buy = 'document.querySelector(".k-info.pinned .cart-buy")';
  const order = async (label: string, carts: number, count: number) => {
    const price = F.cartTotal({ length, carts }, count);
    if (!price) throw Error("No room for carts");
    const before = Number(await j.read(coins));
    await j.press(label, button(label, ".cart-count button"));
    await j.until(
      "the whole price and the new interval",
      `${buy}?.innerText.includes("Buy ${count} carts") && ${buy}.innerText.includes("${whole(price)}") &&
        document.querySelector(".cart-times")?.innerText.includes("Every ${timeText(F.cartEvery(length, carts + count))}")`,
    );
    await j.press("Buy carts", buy);
    await j.until(
      "confirm at the same price before spending",
      `${buy}?.classList.contains("asking") && ${buy}.getAttribute("aria-disabled") === null &&
        ${buy}.innerText.includes("${coinsText(price)}") && ${coins} === ${before}`,
    );
    await j.picture("dock-confirm-" + count);
    await j.press("Confirm", buy);
    await j.until(
      "one charge and the new fleet",
      `${coins} === ${before - price} && document.querySelector(".cart-times")?.innerText.includes("${carts + count} carts")
        && document.querySelector(".cart-order + button")?.disabled`,
    );
  };
  // The purse still counts down from placing the dock. It moves at least one Coin
  // per draw until it reaches the actual balance.
  await j.until(
    "the dock paid for",
    `(async () => {
    const balance = ${coins};
    await new Promise(ok => win.requestAnimationFrame(ok));
    return balance === ${coins};
  })()`,
  );
  await order("+5", F.CARTS_FIRST, 6);
  await j.picture("dock-receipt");
  await order("Max", F.CARTS_FIRST + 6, most - F.CARTS_FIRST - 6);
  await j.picture("dock-full");
  await j.input("key", "Escape");
  await pressBook(j, "Build at home", button("Build at home", "#books button"));
  await j.until("the pad is still there", 'win.worksPieces("Launch pad").length === 1');
}

async function joinAndSplit(j: Journey): Promise<void> {
  const spot = await nearDepot(j, -2, 2);
  await j.input("tap", spot.x, spot.y);
  const join = button("Join", ".k-info.pinned button");
  const split = button("Split", ".k-info.pinned button");
  await j.until("Join on the Mill", centre(join));
  const point = await j.point(centre(join));
  const underPress = (control: string) => `${control}?.contains(document.elementFromPoint(${point.x},${point.y}))`;
  await j.tap("Join", point);
  await j.until("Split under the same press", underPress(split));
  await j.tap("Split", point);
  await j.until("Join back under the same press", underPress(join));
}

const joining = (j: Journey) =>
  joiningVisit ? j.rows([["Join six Mills and split them in place", () => joinAndSplit(j)]]) : Promise.resolve();

// Each key gets a fresh Town, yard and browser in its own CI job. Add an independent
// visit here. Only put rows together when they need what the earlier presses did.
const visits = {
  joining,
  "joining-desktop": joining,
  hunt: (j: Journey) =>
    huntVisit
      ? j.rows([["Follow a trail and take a burr to a maker for Research", () => firstHunt(j)]])
      : Promise.resolve(),
  hall: (j: Journey) =>
    hallVisit ? j.rows([["Step inside Guild City’s hall and read the sign", () => hallSign(j)]]) : Promise.resolve(),
  city: (j: Journey) =>
    cityVisit
      ? j.rows([["Walk into the Nightjar, talk, climb the stairs and go home", () => cityWalk(j)]])
      : Promise.resolve(),
  frames: (j: Journey) =>
    framesVisit
      ? frameVisit(
          j,
          (dx, dy) => nearDepot(j, dx, dy),
          () => turnPiece(j, "Splitter"),
        )
      : Promise.resolve(),
  "side-orders": (j: Journey) =>
    sideOrdersVisit ? j.rows([["Follow the goods on a side order", () => inspectSideOrders(j)]]) : Promise.resolve(),
  commissions: (j: Journey) =>
    commissionsVisit
      ? j.rows([
          ["Follow a commission to its tier, depot and goods", () => inspectCommission(j)],
          ["Finish it and follow the receipt", () => finishCommission(j, (dx, dy) => nearDepot(j, dx, dy))],
        ])
      : Promise.resolve(),
  plots: (j: Journey) =>
    plotsVisit ? j.rows([["Check a plot's ground and what to build there", () => inspectPlot(j)]]) : Promise.resolve(),
  charge: (j: Journey) => (charging ? chargeVisit(j, (dx, dy) => nearDepot(j, dx, dy)) : Promise.resolve()),
  grower: (j: Journey) =>
    growerVisit
      ? j.rows([
          ["Follow both supplies and the outlet at a Grower", () => inspectGrower(j, (dx, dy) => nearDepot(j, dx, dy))],
        ])
      : Promise.resolve(),
  heat: (j: Journey) => (heatLines ? heatVisit(j, (dx, dy) => nearDepot(j, dx, dy)) : Promise.resolve()),
  tunnel: (j: Journey) =>
    tunnelVisit
      ? j.rows([
          ["Follow both mouths and switch their inputs", () => inspectTunnel(j, (dx, dy) => nearDepot(j, dx, dy))],
        ])
      : Promise.resolve(),
  power: (j: Journey) => (powerLines ? powerVisit(j, (dx, dy) => nearDepot(j, dx, dy)) : Promise.resolve()),
  joiner: (j: Journey) =>
    joinerVisit
      ? j.rows([["Follow each belt at the Joiner", () => joiner(j, (dx, dy) => nearDepot(j, dx, dy))]])
      : Promise.resolve(),
  "cart-stop": (j: Journey) =>
    cartStopVisit
      ? j.rows([
          ["Follow a Cart stop to its depot and suppliers", () => followCartStop(j, (dx, dy) => nearDepot(j, dx, dy))],
          [
            "Queue loads on an older route and reopen the receiving dock",
            () => dockQueue(j, (dx, dy) => nearDepot(j, dx, dy)),
          ],
        ])
      : Promise.resolve(),
  routing: (j: Journey) => (routingVisit ? routing(j, (dx, dy) => nearDepot(j, dx, dy)) : Promise.resolve()),
  goods: (j: Journey) => (goodsVisit ? goods(j, (dx, dy) => nearDepot(j, dx, dy)) : Promise.resolve()),
  makers: (j: Journey) => (makersVisit ? makers(j, (dx, dy) => nearDepot(j, dx, dy)) : Promise.resolve()),
  stalls: (j: Journey) => (stallsVisit ? stalls(j, (dx, dy) => nearDepot(j, dx, dy)) : Promise.resolve()),
  "town-pickup": (j: Journey) =>
    pickupVisit
      ? j.rows([["Send spare goods for one town order before docks open", () => townPickup(j)]])
      : Promise.resolve(),
  buyers: (j: Journey) =>
    buyersVisit
      ? j.rows([["Follow a town’s prices to its goods and loading dock", () => townBuyers(j)]])
      : Promise.resolve(),
  lesson: (j: Journey) => (lessonVisit ? lesson(j, steadyCamera) : Promise.resolve()),
  study: (j: Journey) =>
    studyVisit
      ? j.rows([["Follow the Study's supply and research", () => inspectStudy(j, (dx, dy) => nearDepot(j, dx, dy))]])
      : Promise.resolve(),
  mill: (j: Journey) =>
    millVisit ? j.rows([["Build a Mill and set its clock to half speed", () => buildAndClock(j)]]) : Promise.resolve(),
  crate: (j: Journey) =>
    crateVisit
      ? j.rows([
          ["Open a crate, let its last gear out and shut it in place", () => crateLid(j)],
          [
            "Follow the next crate's last gear to the backed-up belt",
            () => followCrate(j, (dx, dy) => nearDepot(j, dx, dy)),
          ],
        ])
      : Promise.resolve(),
  research: (j: Journey) => j.rows([["Find, study, pan and follow a recipe", () => research(j)]]),
  "phone-tree": (j: Journey) =>
    phoneTree ? j.rows([["Find, study, pinch and read the tree by touch", () => research(j)]]) : Promise.resolve(),
  keel: (j: Journey) =>
    process.env.LEAF_JOURNEY_PART
      ? j.rows([["Fund a stage, reopen it and inspect a neighbour's work", () => keel(j)]])
      : Promise.resolve(),
  orbit: (j: Journey) =>
    process.env.LEAF_JOURNEY_PART
      ? j.rows([
          ["Launch the final load and build in orbit", () => highDock(j)],
          ["Buy a full hoist of carts at the quoted price and return home", () => buyCarts(j)],
        ])
      : j.rows([["Check the locked High Dock", () => highDock(j)]]),
  yard: (j: Journey) =>
    j.rows([
      ["Place a belt, rotate it and remove it", () => turnPiece(j, "Belt")],
      ["Undo removing the belt, then Redo", () => beltHistory(j)],
      ["Turn a splitter four times in place", () => turnPiece(j, "Splitter")],
      ["Set both ends in hand and take gears across two lines and a mill", () => armAcross(j)],
      ["Follow the Arm to both ends of the crossing", () => followArm(j)],
      ["Undo the pickup and feed a mill over a second belt", () => leapfrog(j)],
      ["Set both ends to the neighbouring belts at full speed", () => armBeside(j)],
      ["Set reach and Only this item, Undo and take Another Arm", () => armSettings(j)],
      ["Save the marked Arm without picking a place for it", () => saveArm(j)],
      // The crossing has delivered its gear. This tile puts Remove directly above Cart stop.
      ["Remove a Splitter over the tools after four turns", () => turnPiece(j, "Splitter", 3)],
      ["Ask Fika about taking goods at a distance", () => askAboutArm(j)],
      ["Loading dock, Send to and Back", () => sendBack(j)],
    ]),
  map: (j: Journey) =>
    j.rows([
      ["Map", () => map(j)],
      ["Every step of the wheel", () => zoom(j)],
      ["Drag to four corners from home", () => corners(j)],
      ["Yard", () => returnToYard(j)],
      ["The map again, as it first opens", () => map(j)],
      ["Press the middle of a town's sign", () => townSign(j)],
      ["Back to the yard from the map", () => returnToYard(j)],
      ["Select shows the plan room's twelve places", () => blueprintPlaces(j)],
    ]),
  post: (j: Journey) =>
    j.rows([
      [
        "Read the Outposts notice, then open the map with N",
        async () => {
          if (await j.read('!!document.querySelector("[data-book=notices]")')) {
            await j.press("Notices", 'document.querySelector("[data-book=notices]")');
            await j.until("outposts in Notices", button("Find an outpost", "#panel button"));
          }
          await map(j, true);
          await j.until("yard book closed on the map", 'document.querySelector("#panel").hidden');
        },
      ],
      ["Ride the post from Guild City to Saltby and match the seal", () => post(j)],
      ["Read the receipt for the first cart at Saltby", () => cartPay(j)],
      ["Open town help from the cart receipt and return to the same order", () => postHelp(j)],
      ["Fly Saltby’s whale through the stars and save its postcard", () => kites(j)],
      ["Open Saltby’s ice cream shop with the letter and walk back past its printer and bakery", () => market(j)],
      ["Help all 8 keepers and hang the baker’s sign", () => keepers(j)],
      ["Back to the yard", () => returnToYard(j)],
      ["Change, take down and hang a sign at the depot", () => signs(j)],
    ]),
  phone: async (j: Journey) => {
    if (phoneVisit)
      await j.rows([
        ["Find the capital beside home and return to the yard in the same place", () => mapButton(j)],
        ["Open the other books and close them in place", () => phoneBooks(j)],
        ["Reach both ends of the build strip by key", () => phoneTools(j)],
        ["Undo five belts in six taps, stop for each warning and price, then Redo", () => phoneHistory(j)],
        [
          "Close Research with Undo still available",
          async () => {
            await pressBook(j, "Research", 'document.querySelector("button[data-book=research]")');
            await bookInPlace(j, "research");
            await j.press("Close", button("Close", "#panel .k-head button"));
            await j.until(
              "back at the belts",
              'document.querySelector("#panel").hidden && document.querySelector("#yard-history button:enabled")',
            );
          },
        ],
      ]);
    await j.rows([["First touch on a phone gate", () => phoneMap(j)]]);
    // The full visit has already built on this spot in the yard row.
    if (phoneVisit)
      await j.rows([
        ["Aim and build a long Arm by touch", () => phoneArm(j)],
        ["Buy a plot after the price lights up", () => buyPlot(j)],
      ]);
  },
  tenth: (j: Journey) =>
    j.rows([
      [
        "Take a tenth outpost at the flat price even if the reply is lost",
        async () => {
          const coins =
            'Number(document.querySelector("#purse .k-cur:not(.leaf) span")?.textContent.replaceAll(",", ""))';
          const before = Number(await j.read(coins));
          const price = F.outpostPrice(F.OUTPOST_FLAT - 1);
          if (!(before >= price)) throw Error("The tenth gate is out of reach");
          await find(j, F.OUTPOST_FLAT - 1);
          await j.until("the price paid", `${coins} === ${before - price}`);
          if ((await j.read("win.gateRequests")) !== 1) throw Error("The page repeated the purchase");
        },
      ],
      ["Build at the tenth gate", () => switchYard(j, "Build here")],
    ]),
  outposts: (j: Journey) =>
    j.rows([
      ["Move from a gate to its card and take it", () => find(j)],
      ["Build here", () => switchYard(j, "Build here")],
      ["Close the card", () => j.press("Close", button("Close", ".c-dock button"))],
      ["The house's Show me how, and a step's Show me", () => houseHow(j)],
      [
        "Follow the house links on a phone",
        async () => {
          await j.input("phone", 360, 800);
          await steadyCamera(j, "the outpost on a phone");
          await houseHow(j, true);
          await j.input("size", 1920, 1080);
          await steadyCamera(j, "the outpost again");
        },
      ],
      ["Map from the outpost", () => map(j)],
      ["Drag to four corners from the outpost", () => corners(j)],
      ["N frames the country", () => map(j, true)],
      ["Select the gate", () => selectGate(j)],
      ["Build at home", () => switchYard(j, "Build at home")],
      ["Laptop viewport for the walk", () => j.input("size", 1440, 900)],
      ["Map again", () => map(j, true)],
      ["Select the gate to walk there", () => selectGate(j)],
      ["Walk, Build here and Home on the way", () => walkToGate(j)],
      ["Restore desktop before closing the frame", () => j.input("size", 1920, 1080)],
    ]),
  office: (j: Journey) => interiors(j, true),
  headquarters: (j: Journey) => interiors(j, false),
  // Place the generator before the Factories pick the nearest empty 3 by 3 blocks.
  reactor: (j: Journey) => j.rows([["Lay a generator by a burning reactor and read its power", () => reactor(j)]]),
  factory: (j: Journey) =>
    j.rows([
      ["Modular Machine in the dock at the normal Town address, Fika explains the walls", () => factorySlot(j)],
      ["Place a blank Modular Machine from its slot", () => placeFactory(j)],
      ["The Modular Machine's clock only goes down", () => clockDown(j)],
      ["Step inside, pull a wall close, return to it and fit the floor", () => floorCamera(j)],
      ["Build a Cart stop inside and check the same limit outside", () => stopInside(j)],
      ["Run a belt across, Undo, Redo and save the line", () => buildInside(j)],
      ["Read power and hourly rates for the open machine", () => readRates(j)],
      ["Place a copy, revise it and check the first on a phone", () => copyFactory(j)],
      ["Cancel removal, confirm it and undo with the floor intact", () => dismantleFactory(j)],
    ]),
};

export async function visit(j: Journey): Promise<void> {
  const part = process.env.LEAF_JOURNEY_PART;
  if (streetVisit) {
    await j.rows([
      [
        "Open the Guild City link",
        async () => {
          await j.until(
            "the West Gate in view",
            `document.querySelector("#view")?.checkVisibility({ visibilityProperty: true }) && ${ink("Enter The Nightjar")}`,
            20000,
          );
          await steadyCamera(j, "the West Gate");
          startup?.stop();
        },
      ],
    ]);
  } else {
    await j.rows([
      ["Enter Town", () => enter(j)],
      ["Go in opens my yard on the first playable picture", () => enterYard(j)],
    ]);
  }
  const roll = process.env.LEAF_JOURNEY_ROLL;
  if (roll === "town" || roll === "visit") {
    await j.rows([
      [
        roll === "town" ? "Walk out of the Works" : "Visit the leading yard",
        async () => {
          if (roll === "town") return leave(j);
          await visitLeader(j);
        },
      ],
      ["Stay together while the writer changes", () => crossTogether(j, roll)],
    ]);
    if (roll === "visit") await leave(j);
    return;
  }
  if (roll) {
    await j.rows([
      [
        "Stay in a running yard while Leaf is replaced",
        async () => {
          const expected = await crossRelease(j);
          await leave(j);
          await door(j);
          // The door can open before the country has finished fetching its claims.
          await j.until("both belts after a fresh open", `win.worksPieces?.("Belt").length === ${expected}`);
        },
      ],
      ["Back in Town and walking", () => leave(j)],
    ]);
    return;
  }
  const live = process.env.LEAF_JOURNEY_LIVE;
  if (live) return steer(j, live);
  if (phone && !part && !process.env.LEAF_JOURNEY_HOME) {
    await j.rows([
      ["Build a Mill and set its clock to half speed", () => buildAndClock(j)],
      ["Buy a plot by its sign", () => buyPlot(j)],
      ["Tap Green Field on the phone map", () => tapGate(j)],
      ["Take it and reach Build here", async () => takeGate(j, await j.point(centre(take)))],
      ["Build here and at home, clear of the tools", () => phoneYards(j)],
      ["Open the map", () => map(j)],
      [`Deliver a letter for ${POST_NAME}`, () => post(j)],
      ["Leave the square", () => j.press("Close", button("Close", ".c-dock button"))],
      ["Back to town by touch", () => leave(j)],
    ]);
    return;
  }
  // The full local visit also checks transitions between routes in the same frame.
  if (!process.env.LEAF_JOURNEY_HOME) {
    for (const [name, play] of Object.entries(visits)) {
      // The shared visit takes its first gate after the phone. Only the separate
      // tenth visit starts with nine gates and enough Coins for the flat price.
      if (part ? part === name : name !== "tenth") await play(j);
    }
  }
  if (!streetVisit) await j.rows([["Back in Town and walking", () => leave(j)]]);
}

/** A switch such as 1 or yes is never a directory. Only an absolute path outside Git can override scratch. */
export function journeyPictures(value: string | undefined, engine: string): string | undefined {
  if (!value || /^(0|no|off|false)$/i.test(value)) return;
  const custom = isAbsolute(value);
  const base = custom ? resolve(value) : join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "leaf-pictures");
  // Check the nearest existing parent before creating anything. Follow symlinks, including a link back into a worktree.
  let dir = base;
  while (!existsSync(dir)) dir = dirname(dir);
  dir = realpathSync(dir);
  for (;;) {
    if (existsSync(join(dir, ".git")))
      throw Error("Choose a picture directory outside Git or use LEAF_JOURNEY_PICTURES=1");
    if (dirname(dir) === dir) break;
    dir = dirname(dir);
  }
  mkdirSync(base, { recursive: true });
  return custom ? base : mkdtempSync(join(base, `journey-${engine}-`));
}

if (import.meta.main) {
  if (process.argv[2] === "--list") {
    console.log(JSON.stringify(Object.keys(visits)));
    process.exit(0);
  }
  const part = process.env.LEAF_JOURNEY_PART;
  if (part && !Object.hasOwn(visits, part)) throw Error(`Unknown Works journey: ${part}`);
  const [repo = "", site = "", engine = ""] = process.argv.slice(2);
  const pictures = journeyPictures(process.env.LEAF_JOURNEY_PICTURES, engine);
  if (pictures) console.log(`Journey pictures in ${pictures}`);
  console.log(`Works journey in ${engine}`);
  const world = readWorld(await Bun.file(join(repo, "packages/world/data/world.json")).text());
  const visiting = process.env.LEAF_JOURNEY_ROLL === "visit";
  const tmp = process.env.LEAF_JOURNEY_ROLL ? mkdtempSync(join(tmpdir(), "works-change-")) : null;
  const writer = tmp ? { port: freePort(), database: join(tmp, "play.db") } : undefined;
  const start = () =>
    serve(
      repo,
      site,
      "/play/town/",
      hallVisit
        ? ["--admin", "--crowd", String(neighbours)]
        : neighbours
          ? ["--crowd", String(neighbours)]
          : visiting || part === "keel"
            ? ["--crowd", "2"]
            : [],
      true,
      writer,
    );
  let server: Awaited<ReturnType<typeof start>> | undefined;
  const rollout: { pending?: Promise<void> } = {};
  async function replace() {
    const began = Date.now();
    await server?.stop();
    console.log("Writer stopped in", Date.now() - began);
    await Bun.sleep(4450); // Keep the address down through several retries.
    server = await start();
    console.log("New writer ready after", Date.now() - began);
  }
  async function launch() {
    // Let the new land arrive after the yard response, as it does on a real connection.
    const init = join(site, `journey-init-${engine}.js`);
    await Bun.write(
      init,
      `${writer ? (visiting || process.env.LEAF_JOURNEY_ROLL === "town" ? togetherRecording : recording) : ""}
      ${framesVisit ? watchGaps : ""}
      (${watchPresses.toString()})();
      {
      const request = window.fetch;
      window.addEventListener("message", (e) => {
        const frame = document.querySelector("iframe.door-frame");
        if (e.data?.town !== "ready" || e.source !== frame?.contentWindow) return;
        const doc = frame.contentDocument;
        window.firstYard ??= !doc.body.matches(".on-foot, .on-map, .visiting, .off-site") &&
          doc.querySelector("#view")?.checkVisibility({ visibilityProperty: true }) && !!doc.querySelector("#dock button");
      });
      window.addEventListener("pointerdown", (e) => {
        if (e.isTrusted && e.pointerType === "touch" && e.target.id === "words")
          performance.mark("yard-touch");
      }, true);
      window.fetch = async (...args) => {
        const taking = args[0] === "/v1/game/world/outposts" && args[1]?.method === "POST";
        const sent = taking && performance.now();
        const response = request(...args);
        if (taking) {
          window.gateRequests = (window.gateRequests ?? 0) + 1;
          window.gateAnswer = response.then(r => r.status, () => 0);
        }
        const reply = await response;
        const path = new URL(reply.url).pathname;
        if (taking && reply.ok) {
          const start = performance.now();
          performance.measure("take-request", { start: sent, end: start });
          // Hit-test as soon as the card changes. A busy renderer can delay
          // the next animation frame past the deadline for an already live button.
          const observer = new MutationObserver(check);
          function check() {
            if (!(${buildHere})) return;
            observer.disconnect();
            cancelAnimationFrame(frame);
            performance.measure("gate-to-build", { start });
          }
          function paint() {
            frame = requestAnimationFrame(paint);
            check();
          }
          let frame = requestAnimationFrame(paint);
          observer.observe(document.body, { childList: true, subtree: true });
          // The visit still requires a real 200. Only the page loses this reply.
          if (${part === "tenth"}) throw new TypeError("Lost Take reply");
        }
        ${framesVisit ? frameTraffic(world) : ""}
        if (path.startsWith("/land/")) await new Promise(done => setTimeout(done, 350));
        return reply;
      };
    }`,
    );
    const output = pictures ?? process.env.LEAF_JOURNEY_EVIDENCE ?? site;
    const screen = framesVisit ? frameScreen(engine) : null;
    const size = screen?.size ?? viewport;
    const args =
      engine === "firefox"
        ? [join(import.meta.dir, "real-firefox.ts"), "-", "yard", size, "1", output]
        : ["packages/kit/tools/drive.ts", "-", output, import.meta.path];
    return Bun.spawn([process.execPath, ...args], {
      ...(writer
        ? {
            ipc(message: unknown) {
              if (message === "replace" && !rollout.pending) rollout.pending = replace();
            },
          }
        : {}),
      stdin: "pipe",
      stdout: "inherit",
      stderr: "inherit",
      env: {
        ...process.env,
        LEAF_JOURNEY: "1",
        LEAF_JOURNEY_ENGINE: engine,
        LEAF_JOURNEY_PICTURES: pictures ? "1" : "",
        LEAF_JOURNEY_OUTPUT: pictures ?? "",
        ...(phone ? { LEAF_JOURNEY_PHONE: String(phone) } : {}),
        DRIVE_PACED: "1",
        DRIVE_INIT: init,
        DRIVE_SIZE: size,
        DRIVE_DPR: screen ? String(screen.dpr) : phone ? "2" : "1",
        ...(screen && { REFRESH: String(screen.hz) }),
        PATH: `${process.env.HOME}/.cache/sequoia-rig/sway-local/bin:${process.env.PATH}`,
        ...(process.env.GITHUB_ACTIONS ? { DRIVE_ANGLE: "swiftshader" } : {}),
      },
    });
  }
  // Start cold browsers alongside the play server. Send the sign-in URL only
  // once the yard is complete, before either browser navigates away from blank.
  const child = await launch();
  try {
    starting("starting the play server");
    server = await start();
    starting("staging the yard and its world");
    const base = server.base;
    const tier =
      part === "tenth"
        ? 9
        : streetVisit
          ? 8
          : part === "outposts"
            ? 5
            : joiningVisit
              ? 4
              : plotsVisit || tunnelVisit
                ? 7
                : commissionsVisit
                  ? 1
                  : null;
    const early = lessonVisit || studyVisit || pickupVisit;
    const yard = early
      ? staged(studyVisit ? "study" : "small")
      : stallsVisit || framesVisit
        ? banks(framesVisit)
        : cartStopVisit
          ? olderHoist()
          : routingVisit || growerVisit
            ? routesYard()
            : charging
              ? chargeYard()
              : heatLines
                ? heatYard()
                : powerLines
                  ? powerYard()
                  : goodsVisit
                    ? goodsYard()
                    : makersVisit
                      ? makingThings()
                      : joinerVisit
                        ? joinerYard()
                        : part === "keel"
                          ? orbitalYard("keel")
                          : part === "orbit"
                            ? orbitalYard("last")
                            : sideOrdersVisit
                              ? sideOrders()
                              : tier === null
                                ? TESTER
                                : F.create({ tier, seed: 3 });
    if (joiningVisit) {
      const [x, z] = yard.land.depot;
      for (const dx of [-3, -2, -1])
        for (const dz of [2, 3]) {
          const built = F.build(yard, F.MILL, x + dx, z + dz, 0, Infinity);
          if (!built.ok) throw Error(built.why);
        }
    }
    if (yard === TESTER) crossing(yard);
    if (growerVisit) growerLine(yard);
    if (commissionsVisit) oneBeltShort(yard);
    if (cartStopVisit) cartStopLine(yard);
    if (!part || part === "reactor") (process.env.LEAF_JOURNEY_LIVE ? liveRods : reactorBlock)(yard);
    if (tunnelVisit) layTunnel(yard);
    if (cityVisit) supplied(yard, "buggy");
    await stage(base, "works", [{ text: F.encode(yard) }]);
    const home = await placeHome(base, world, yard);
    if (neighbours) {
      const yards = [yard, staged("mid"), staged("small")].map((y) => ({ y, text: F.encode(y) }));
      const free = { ...world, sites: world.sites.filter((s) => s.id !== home.id) };
      for (let n = 0; n < neighbours; n++) {
        const next = yards[n % yards.length];
        if (!next) throw Error("No neighbour to stage");
        await stage(base, "works", [{ text: next.text }], crowdName(n));
        const at = await placeHome(base, free, next.y, crowdName(n));
        free.sites = free.sites.filter((s) => s.id !== at.id);
        starting(`placed home ${n + 1} of ${neighbours}`);
      }
    }
    if (
      (part === "headquarters" || (!part && !phone && !process.env.LEAF_JOURNEY_HOME)) &&
      !(await stage(base, "company", []))
    )
      throw Error("The neighbouring company did not send an invitation");
    // Only the post visit needs an incoming cart. Leave the other yards and their timetables alone.
    const receipt = part === "post" || (!part && !phone && !process.env.LEAF_JOURNEY_HOME);
    const orders = await stage(base, "orders", receipt ? [{ cart: true }] : []);
    if (receipt) {
      // Leave the last shop one good short after the cart. The letter should open it.
      if (!orders || typeof orders !== "object" || !("onArrival" in orders) || typeof orders.onArrival !== "number")
        throw Error("No order staged for Market Street");
      const town = world.towns.findIndex((t) => t.name === "Saltby");
      await stage(base, "world", [{ built: { town, sold: { glass: postGoods(FULL_STREET) - 1 - orders.onArrival } } }]);
    }
    if (part === "tenth" || framesVisit) await beforeTenth(base, world);
    else await stage(base, "town", [{ coins: part === "keel" ? 25_000_000 : 1_000_000 }]);
    if (visiting) {
      await stage(base, "works", [{ text: F.encode({ ...yard, sold: 1_123_456_789 * F.MILLI }) }], crowdName(0));
    } else if (part === "keel") {
      const relay = orbitalYard("relay");
      relay.sold = 1_123_456_789 * F.MILLI;
      await stage(base, "works", [{ text: F.encode(relay) }], crowdName(0));
    }
    const path = streetVisit ? "/play/works/?at=city" : "/play/town/";
    const url = base + "/sign-in?return_to=" + encodeURIComponent(base + path);
    await child.stdin.write(url);
    await child.stdin.end();
    starting("yard ready");
    process.exitCode = await child.exited;
  } finally {
    if (child.exitCode === null) {
      child.kill();
      await child.exited;
    }
    await rollout.pending;
    await server?.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }
}
