/** ./leaf journeys. Stage once before opening Town. From here on only the browser delivers input. */
/* oxlint-disable no-await-in-loop -- a visit is ordered */
import { join } from "node:path";

import * as F from "@sequoia-leaf/factory";
import { readWorld } from "@sequoia-leaf/world";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef } from "../src/ui/refs.ts";
import { countryRests, mapFar, natural, ZOOM } from "../src/zoom.ts";
import { placeHome, serve, stage } from "./stage.ts";

const frame = 'document.querySelector("iframe.door-frame")';
const phone = Number(process.env.LEAF_JOURNEY_PHONE);
const viewport = phone ? (phone === 360 ? "360x800" : "412x915") : "1920x1080";
async function enter(j: Journey): Promise<void> {
  await j.press("Into town");
  await Bun.sleep(500);
  await j.press("The Works");
  await Bun.sleep(400);
  await j.press("Go in");
  await j.until("the Town door", frame, 4000);
  await j.until(
    "Works ready inside Town",
    `window.town.door()==="inside" && ${frame}?.contentWindow.worksScreenAt`,
    20000,
  );
  await Bun.sleep(550);
  j.inside = true;
  if (await j.read('!document.querySelector("#letter").hidden')) await j.press("Back to work");
  if (await j.read('document.getElementById("banner") !== null')) await j.press("Back to work");
  else await j.until("Outposts notice delivered", 'document.querySelector("[data-book=notices]")?.dataset.n');
}

async function leave(j: Journey): Promise<void> {
  const aim = await j.point(centre(button("Back to town")));
  j.inside = false;
  await j.input("tap", aim.x, aim.y);
  await j.until("the closed door", `!${frame} && window.town.door() === "town"`);
  // The door frame disappears before Town accepts keys, especially when several browsers share a GPU.
  if (await j.read("!!window.town.mayAct")) await j.until("Town accepts keys", "window.town.mayAct()");
  else await Bun.sleep(800); // --ref against an older Town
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
const take = 'document.querySelector(".c-buttons button")';
const green = readWorld(
  await Bun.file(join(import.meta.dir, "../../../packages/world/data/world.json")).text(),
).sites.find((s) => s.kind === "outpost" && s.name === "Green Field");
if (!green) throw Error("No Green Field on the test map");
const gate = `win.worksScreenAt(${green.x + green.w / 2},${green.y + green.h / 2})`;

async function belt(j: Journey): Promise<void> {
  const size = Number(await j.read(scale));
  const x = Math.round(960 - size * 3);
  await j.press("Belt");
  await j.input("tap", x, 520);
  await j.until("piece placed", button("Undo: Belt"));
  await j.input("key", "Escape");
  await j.input("tap", x, 520);
  const remove = button("Remove", "button:not(.k-slot)");
  await j.until("belt card", remove);
  await j.press("Remove", remove);
  await j.until("piece removed", `!(${remove})`);
}

const sources = [
  [1, "ingot"],
  [-1, "deadfall"],
] as const;

/** Two independent lines leave a gap between them. The third, to the mill, goes over one. */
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
    for (let n = 0; n < 80; n++) F.put(y.holders, r, F.item(item));
    lay(dx, 3, F.BELT, 3);
    lay(dx, 2, F.BELT, 3);
  }
  lay(2, 3, F.MILL, 3);
  lay(2, 2, F.CRATE, 3);
  F.setOpen(y, x + 2, z + 2, false);
}

async function leapfrog(j: Journey): Promise<void> {
  const tile = (dx: number, dy: number) => j.point(`(({x,y,w,h})=>win.worksScreenAt(x+w/2+${dx},y+h/2+${dy}))(${box})`);
  const held = (n: F.Item) => `document.querySelector('.k-info.pinned .k-info-rows [data-ref="${itemRef(n)}"]')`;
  const close = async () => {
    await j.input("key", "Escape");
    await j.until("card closed", '!document.querySelector(".k-info.pinned")');
  };
  for (const [dx, item] of sources) {
    const source = await tile(dx, 4);
    await j.input("tap", source.x, source.y);
    await j.until(`${item} in the source crate`, held(F.item(item)));
    await j.press("Open it");
    await j.until("crate open", button("Shut it"));
    await close();
  }
  await j.press("Leapfrog");
  const at = await tile(0, 3);
  await j.input("move", at.x, at.y);
  await j.picture("leapfrog-aim");
  await j.input("tap", at.x, at.y);
  await j.until("spring placed", button("Undo: Leapfrog"));
  await j.input("key", "Escape");
  await j.until("empty hand", button("Leapfrog", 'button[aria-pressed="false"]'));

  // The mill has no other feed. Its first plank stays in the shut crate, even between hops.
  const output = await tile(2, 2);
  await j.input("tap", output.x, output.y);
  await j.until("the mill's crate", button("Open it"));
  await j.until("a plank from the mill", held(F.item("plank")));
  await j.picture("leapfrog");
  await close();
}

async function workshop(j: Journey): Promise<void> {
  await j.press("Select");
  await j.until("the Designs review flag", 'new URL(win.location.href).searchParams.has("designs")');
  await j.press("Designs");
  await j.press("New factory");
  await j.until("working floor", button("Try a gear line"));
  await j.until("doors fully open", 'document.querySelector(".workshop")?.getAnimations().length === 0');
  await j.picture("ui-workshop-empty");
  await j.press("Try a gear line");
  await j.until("a gear leaving the test line", 'document.querySelector(".ws-count canvas")');
  await j.picture("ui-workshop");
  await j.press("Pause test");
  await j.press("Resume test");
  await j.press("Save design");
  const place = '[...document.querySelectorAll(".ws-finish button")].find(b => b.innerText.startsWith("Place"))';
  await j.until("Leaf measured the design", place, 30000);
  await j.picture("ui-workshop-ready");
  await j.press("Place", place);
  const x = Math.round(960 - Number(await j.read(scale)) * 4);
  await j.input("tap", x, 520);
  await j.input("key", "Escape");
  await j.input("tap", x, 520);
  await j.press("Step inside", button("Step inside", ".k-info-acts button"));
  await j.until(
    "live yard status in the workshop",
    'document.querySelector(".ws-hint")?.innerText.startsWith("Outside")',
  );
  await j.press("Test line", button("Test line", ".ws-options button"));
  await j.until("a trial can run without connecting the yard", 'document.querySelector(".ws-count canvas")');
  await j.press("Back to live", button("Back to live", ".ws-options button"));
  await j.until(
    "the original Factory has no exit stock",
    'document.querySelector(".ws-count")?.innerText.trim() === "0"',
  );
  await j.press("Fit", button("Fit", ".ws-zoom button"));
  await j.press("Line", button("Line", ".ws-zoom button"));
  await j.press("More", button("More", ".ws-dock button"));
  await j.until("workshop drawer", button("Mill", ".ws-more button"));
  await j.input("key", "Escape");
  await j.press("Belt", button("Belt", ".ws-tools button"));
  const at = await j.point(centre('document.querySelector(".ws-stage")'));
  await j.input("down", at.x - 260, at.y + 180);
  await j.input("move", at.x - 160, at.y + 180);
  await j.input("move", at.x + 120, at.y + 245);
  await j.picture("ui-workshop-run");
  await j.input("up", at.x + 120, at.y + 245);
  await j.until("edit can be undone", button("Undo", ".workshop button:enabled"));
  await j.until("the original is kept", button("Save copy", ".ws-head button:enabled"));
  await j.press("Undo", button("Undo", ".workshop button"));
  await j.until("one undo returns to the saved design", button("Place", ".ws-head button:enabled"));
  await j.press("Leave");
  await j.until("returned to the yard", '!document.querySelector(".workshop")');
}

async function map(j: Journey, n = false): Promise<void> {
  if (n) await j.input("key", "n");
  else await j.press("Map");
  await j.until("the whole map", `${onMap} && ${scale} < 0.25`, 12000);
  await Bun.sleep(350);
}

async function wheel(j: Journey, px: number, delta: number): Promise<void> {
  await j.input("wheel", 960, 500, delta);
  await j.until(`zoom to ${px} px/tile`, `Math.abs(${scale}-${px})<0.0001`, 2000);
}

async function zoom(j: Journey): Promise<void> {
  const rungs = countryRests(mapFar(1920, 1008), natural(1920, 1080) + ZOOM.in)
    .slice(1)
    .map((z) => 16 * z);
  for (const px of rungs) await wheel(j, px, -100);
  for (const px of rungs.slice(0, -1).toReversed()) await wheel(j, px, 100);
}

async function corners(j: Journey): Promise<void> {
  while (Number(await j.read(scale)) < 0.75) {
    const now = Number(await j.read(scale));
    await wheel(j, [0.25, 0.375, 0.5, 0.75].find((x) => x > now) ?? 0.75, -100);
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
  await j.press("Crab Post");
  await j.picture("post-map");
  const order = 'document.querySelector(".c-orders > summary")';
  await j.press("Order", order);
  await j.until("the full order", 'document.querySelector(".c-orders[open] .c-goods")');
  await j.press("Order", order);
  await j.picture("post-go");
  await j.press("Go to the square", button("Go to the square", dock));
  const takePost = button("Ride to Saltby", dock);
  await j.until("a passenger at Guild Town", centre(takePost), 40000);
  await Bun.sleep(1250);
  await j.picture("post-start");
  await j.press("Ride to Saltby", takePost);
  await j.until("a letter for Saltby", button("Follow post", dock));
  await Bun.sleep(2300);
  await j.picture("post-road");
  await j.until("three boxes in Saltby", 'document.querySelectorAll(".c-box").length === 3', 35000);
  await Bun.sleep(1400);
  await j.picture("post-arrival");
  await j.input("size", 412, 915);
  await Bun.sleep(450);
  await j.press("Show boxes", button("Show boxes", dock));
  await Bun.sleep(1300);
  await j.picture("post-phone");
  try {
    await j.until(
      "the three boxes are clear on a phone",
      ["Sun", "Moon", "Star"].map((name) => centre(button(name + " box"))).join(" && "),
    );
  } catch (error) {
    // Record only control geometry and what took the press on the synthetic visit.
    console.error(
      "Phone post targets",
      await j.read(`JSON.stringify({
      w: win.innerWidth, h: win.innerHeight, scale: ${scale}, view: document.body.className,
      boxes: [...document.querySelectorAll(".c-box,.c-dock,.c-buttons button")].map(b => {
        const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
        const stack = document.elementsFromPoint(x, y).slice(0, 5).map(e => [e.tagName,e.id,e.className]);
        return [b.className, b.ariaLabel, x, y, stack];
      })
    })`),
    );
    throw error;
  }
  await j.press("Star box");
  await j.until("wrong box", 'document.querySelector(".c-dock [role=alert]")');
  await j.press("Moon box");
  await j.until("the letter is still waiting", 'document.querySelectorAll(".c-box").length === 3');
  await j.press("Sun box");
  await j.until(
    "Saltby received the letter",
    'document.querySelector(".c-post")?.innerText.includes("Arrivals 1") && !document.querySelector(".c-box")',
  );
  await j.until("the delivery receipt", 'document.querySelector(".c-post [role=status]")');
  await Bun.sleep(1300);
  await j.picture("post-delivered");
  await j.input("size", 1920, 1080);
  await Bun.sleep(350);
  await j.press("Close", button("Close", ".c-dock button"));
  await map(j, true);
}

async function picker(j: Journey): Promise<void> {
  await j.press("tier", 'document.querySelector("button[data-book=tier]")');
  await Bun.sleep(350);
  await j.press("Find an outpost");
  await j.until("gate map", `win.worksPicking?.().open && ${scale}<=0.375`);
  await Bun.sleep(1100);
}

/** The first tap must select the sign that was under the finger when it went down. */
async function tapGate(j: Journey): Promise<void> {
  await picker(j);
  const sign = 'win.worksPicking().signs.find(s => s.name === "Green Field")';
  await j.until("Green Field sign", sign);
  const at = await j.point(sign);
  await j.picture("phone-picker");
  const touches = 'win.performance.getEntriesByName("yard-touch").length';
  const before = Number(await j.read(touches));
  await j.input("tap", at.x, at.y);
  await j.until(
    "Take at the gate tapped",
    `${touches} === ${before + 1} && win.worksPicking().shown === "Green Field" && ${take}?.innerText.startsWith("Take") && ${centre(take)}`,
  );
  await j.picture("phone-gate");
}

async function phoneMap(j: Journey): Promise<void> {
  await j.input("phone", 360, 800);
  await tapGate(j);
  await j.press("Back", button("Back", ".c-status button"));
  await j.until("gate map closed", "!win.worksPicking().open");
  await j.input("size", 1920, 1080);
}

async function find(j: Journey): Promise<void> {
  await picker(j);
  // The card is reachable from the gate itself, including on pages without the sign probe.
  const start = await j.point(gate);
  const hover = (x: number, y: number) => j.input("hoverAt", `({x:${Math.round(x)},y:${Math.round(y)}})`);
  await hover(start.x, start.y);
  await j.until(
    "Take on Green Field",
    `win.worksPicking().shown === "Green Field" && ${take}?.innerText.startsWith("Take")`,
  );
  const end = await j.point(centre(take));
  for (let i = 1; i <= 6; i++)
    await hover(start.x + ((end.x - start.x) * i) / 6, start.y + ((end.y - start.y) * i) / 6);
  await Bun.sleep(350);
  if (
    !(await j.read(
      `win.worksPicking().shown === "Green Field" && document.elementFromPoint(${end.x},${end.y})?.closest("button")?.innerText.startsWith("Take")`,
    ))
  )
    throw Error("Lost the selected gate card on the way to Take");
  await takeGate(j, end);
}

async function takeGate(j: Journey, end: { x: number; y: number }): Promise<void> {
  await j.input("tap", end.x, end.y);
  const since = 'win.performance.getEntriesByName("gate-taken").at(-1)?.startTime';
  await j.until("gate taken", since);
  const build = centre(button("Build here", dock));
  await j.until("Build here or its deadline", `(${build}) || win.performance.now() - ${since} >= 1000`);
  const ms = Number(await j.read(`Math.round(win.performance.now() - ${since})`));
  const reached = await j.read(`Boolean(${build})`);
  await j.picture("ui-taken");
  if (!reached || ms > 1000) throw Error("No reachable Build here within 1 second of taking the gate");
  console.log(`Build here reachable ${ms} ms after Take`);
  await j.until("gate in view", `${scale}>=16`);
}

async function switchYard(j: Journey, label: "Build here" | "Build at home"): Promise<void> {
  const old = await j.point(box);
  // Move from the point on the map across to the button before pressing it.
  const to = await j.point(centre(button(label, dock)));
  if (!phone) await j.input("hoverAt", `({x:${to.x},y:${to.y}})`);
  await j.press(label, button(label, dock));
  await j.until("yard changed", `${box}.x !== ${old.x} || ${box}.y !== ${old.y}`);
  const visible = `(({x,y,w,h})=>{
    const a=win.worksScreenAt(x,y), b=win.worksScreenAt(x+w,y+h);
    return Math.min(innerWidth,b.x)-Math.max(0,a.x)>32 && Math.min(innerHeight,b.y)-Math.max(0,a.y)>32;
  })(${box})`;
  await Bun.sleep(2200);
  const at = await j.point(`(({x,y,w,h})=>win.worksScreenAt(x+w/2,y+h/2))(${box})`);
  console.log(label, at, await j.read(scale));
  if (!(await j.read(visible))) j.fail(`${label} changed the yard but left it at ${at.x},${at.y} outside the view`);
}

async function selectGate(j: Journey): Promise<void> {
  const at = await j.point(gate);
  await j.input("tap", at.x, at.y);
  await j.until("your outpost", `(${button("Build at home", dock)})||(${button("Build here", dock)})`);
}

async function ride(j: Journey): Promise<void> {
  await j.press("Go", button("Go", dock));
  await j.until("trap on the road", 'document.querySelector(".c-status").textContent.includes("Riding")');
  await j.until("view followed the trap", `${scale}>=16`);
  await Bun.sleep(800);
  await switchYard(j, "Build here");
  await switchYard(j, "Build at home");
}

export async function visit(j: Journey): Promise<void> {
  await j.rows([["Enter the Works through Town", () => enter(j)]]);
  if (phone && !process.env.LEAF_JOURNEY_HOME) {
    await j.rows([
      ["Tap Green Field on the phone map", () => tapGate(j)],
      ["Take it and reach Build here", async () => takeGate(j, await j.point(centre(take)))],
      ["Build here", () => switchYard(j, "Build here")],
      ["Build at home", () => switchYard(j, "Build at home")],
      ["Close the card", () => j.press("Close", button("Close", ".c-dock button"))],
      ["Back to town by touch", () => leave(j)],
    ]);
    return;
  }
  if (!process.env.LEAF_JOURNEY_HOME)
    await j.rows([
      ["Place a belt, open its card and remove it", () => belt(j)],
      ["Feed a mill over a second belt with a Leapfrog", () => leapfrog(j)],
      ["Build, save, place and step inside a Factory", () => workshop(j)],
      ["Map", () => map(j)],
      ["Every step of the wheel", () => zoom(j)],
      ["Drag to four corners from home", () => corners(j)],
      ["Yard", () => returnToYard(j)],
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
      ["Ride the post from Guild Town to Saltby and match the seal", () => post(j)],
      ["Back to the yard", () => returnToYard(j)],
      ["First touch on a phone gate", () => phoneMap(j)],
      ["Move from a gate to its card and take it", () => find(j)],
      ["Build here", () => switchYard(j, "Build here")],
      ["Close the card", () => j.press("Close", button("Close", ".c-dock button"))],
      ["Map from the outpost", () => map(j)],
      ["Drag to four corners from the outpost", () => corners(j)],
      ["N frames the country", () => map(j, true)],
      ["Select the gate", () => selectGate(j)],
      ["Build at home", () => switchYard(j, "Build at home")],
      ["Laptop viewport for the ride", () => j.input("size", 1440, 900)],
      ["Map again", () => map(j, true)],
      ["Select the gate to ride there", () => selectGate(j)],
      ["Go, Build here and Home during the ride", () => ride(j)],
      ["Restore desktop before closing the frame", () => j.input("size", 1920, 1080)],
    ]);
  await j.rows([["Back in Town and walking", () => leave(j)]]);
}

if (import.meta.main) {
  const [repo = "", site = "", engine = ""] = process.argv.slice(2);
  console.log(`Works journey in ${engine}`);
  const world = readWorld(await Bun.file(join(repo, "packages/world/data/world.json")).text());
  const { base, stop } = await serve(repo, site, "/play/town/", [], true);
  try {
    const yard = F.create({ tier: 7, seed: 3 });
    crossing(yard);
    await stage(base, "works", [{ text: F.encode(yard) }]);
    await placeHome(base, world, yard);
    await stage(base, "town", [{ coins: 1_000_000 }]);
    const url = base + "/sign-in?return_to=" + encodeURIComponent(base + "/play/town/");
    // Let the new land arrive after the yard response, as it does on a real connection.
    const init = join(site, "journey-init.js");
    await Bun.write(
      init,
      `{
      // Set the review flag from Town once its same-origin door has finished navigating.
      // Firefox can restore the original address after an iframe preload.
      document.addEventListener("load", (e) => {
        if (!(e.target instanceof HTMLIFrameElement) || !e.target.matches(".door-frame")) return;
        const game = e.target.contentWindow;
        const url = new URL(game.location.href);
        if (!url.pathname.startsWith("/play/works/")) return;
        url.searchParams.set("designs", "");
        game.history.replaceState(game.history.state, "", url);
      }, true);
      const request = window.fetch;
      window.addEventListener("pointerdown", (e) => {
        if (e.isTrusted && e.pointerType === "touch" && e.target.id === "words")
          performance.mark("yard-touch");
      }, true);
      window.fetch = async (...args) => {
        const reply = await request(...args);
        const path = new URL(reply.url).pathname;
        if (path === "/v1/game/world/outposts" && reply.ok) performance.mark("gate-taken");
        if (path.startsWith("/land/")) await new Promise(done => setTimeout(done, 350));
        return reply;
      };
    }`,
    );
    const output = process.env.LEAF_JOURNEY_PICTURES ?? site;
    const args =
      engine === "firefox"
        ? [join(import.meta.dir, "real-firefox.ts"), url, "drive-home", viewport, "1", output]
        : ["packages/kit/tools/drive.ts", url, output, import.meta.path];
    const child = Bun.spawn([process.execPath, ...args], {
      stdout: "inherit",
      stderr: "inherit",
      env: {
        ...process.env,
        LEAF_JOURNEY: "1",
        DRIVE_PACED: "1",
        DRIVE_INIT: init,
        DRIVE_SIZE: viewport,
        DRIVE_DPR: phone ? "2" : "1",
        PATH: `${process.env.HOME}/.cache/sequoia-rig/sway-local/bin:${process.env.PATH}`,
        ...(process.env.GITHUB_ACTIONS ? { DRIVE_ANGLE: "swiftshader" } : {}),
      },
    });
    process.exitCode = await child.exited;
  } finally {
    await stop();
  }
}
