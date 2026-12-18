/** A continuous visit with the web game inside its normal town frame.
 * All setup ends before sign-in. Only visible controls, keys and touch after that. */
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { encode, outpostPrice } from "@sequoia-leaf/factory";
import { readWorld } from "@sequoia-leaf/world";

import { button, centre, type Input, type Journey } from "../../../packages/kit/tools/journey.ts";
import { estate, estateSize } from "./estate.ts";
import { placeHome, serve, stage } from "./stage.ts";

type Screen = Pick<Journey, "read" | "until" | "inside">;
type InputDevice = (press: Input) => Promise<void>;
const point = (p: unknown): p is { x: number; y: number } =>
  !!p && typeof p === "object" && "x" in p && typeof p.x === "number" && "y" in p && typeof p.y === "number";
const pause = (ms = 510) => Bun.sleep(ms);

export async function play(view: Screen, input: InputDevice) {
  const phone = await view.read("innerWidth===390");
  const started = Date.now();
  const say = (...s: unknown[]) => console.log("+" + ((Date.now() - started) / 1000).toFixed(2), ...s);
  async function look(name: string, delay = 450) {
    await pause(delay);
    if (process.env.DRIVE_MOVIE || /^(street|yard|pack|drawing|tree|studying|after-study)$/.test(name)) return;
    await input(["shot", "ui-" + name]);
    say(
      name,
      await view.read(
        `[...document.querySelectorAll('button')].filter(e=>e.offsetWidth&&e.getBoundingClientRect().bottom>=0&&e.getBoundingClientRect().top<innerHeight).map(e=>e.getAttribute("aria-label")||e.innerText.trim()).slice(-22).join("|").slice(-500)`,
      ),
    );
  }
  async function tap(label: string, x: number, y: number) {
    say(label, Math.round(x), Math.round(y));
    await input(["tap", Math.round(x), Math.round(y)]);
    await pause(410);
  }
  async function press(label: string, control = button(label)) {
    const at = centre(control);
    await view.until("visible " + label, at, 9000);
    await pause(220);
    const p = await view.read(at);
    if (!point(p)) throw Error("Moved before I could press " + label);
    await tap(label, p.x, p.y);
  }
  /* oxlint-disable no-await-in-loop -- each finger move and scroll uses the last visible position */
  async function drag(x: number, y: number, u: number, v: number, t = 300) {
    await input(["down", x, y]);
    const n = Math.floor(t / 24);
    for (let i = 1; i <= n; i++) {
      await pause(t / n);
      await input(["move", Math.round(x + ((u - x) * i) / n), Math.round(y + ((v - y) * i) / n)]);
    }
    await pause(135);
    await input(["up", u, v]);
  }
  async function rollTo(target: string) {
    for (let n = 0; n < 12; n++) {
      if (await view.read(centre(target))) return;
      if (phone) await drag(192, 522, 192, 270);
      else await input(["wheel", 1150, 600, 344]);
      await pause(445);
    }
    throw Error("No control on this page " + target);
  }
  /* oxlint-enable no-await-in-loop */
  async function book(title: string) {
    if (phone && !(await view.read(centre(button(title))))) await press("More");
    await press(title);
  }
  try {
    say(phone ? "Phone" : "Desktop");
    await view.until("the letter", 'document.querySelector("#arrival .letter")?.getAnimations().length===0');
    await pause(740);
    await press("Into town");
    await view.until("outside", '!document.querySelector("#arrival")');
    await pause(670);
    await press("The Works");
    await press("Go in");
    await view.until(
      "town doorway",
      `document.querySelector("iframe.door-frame")?.contentDocument?.querySelector("#corner .way-home")`,
      18000,
    );
    view.inside = true;
    await look("street", 1800);
    await press("My yard", button("My yard", "#corner .way-home"));
    await pause(1000);
    if (await view.read(centre(button("Back to work")))) await press("Back to work");
    await look("yard", 1100);
    await book("Equipment");
    await look("pack");
    const drawing = `[...document.querySelectorAll('#panel .k-card.goal')].find(e=>e.innerText.includes("Twin bore"))?.querySelector("button")`;
    await rollTo(drawing);
    await look("drawing");
    await press("Research Twin bore", drawing);
    await look("tree");
    const study = button("Study", ".study-detail button");
    if (phone && !(await view.read(centre(study))))
      await press("Study details", 'document.querySelector(".study-more")');
    await press("Study", study);
    await look("studying", 1400);
    await view.until(
      "the finished drawing",
      `document.querySelector('.study-step[aria-pressed=true]')?.getAttribute("aria-label")?.includes("Known")`,
      9000,
    );
    await pause(500);
    await press("Close");
    await look("after-study");
    await tap("Bench", phone ? 68 : 400, phone ? 349 : 321);
    await look("bench");
    const recipe = button("Make one · Twin bore");
    if (phone && !(await view.read(centre(recipe)))) {
      await drag(114, 342, 114, 213);
      await look("order-choice");
    }
    await press("Make a Twin bore", recipe);
    await look("order", 570);
    await press("Close");
    await look("dispatch", 2100);
    await book("Equipment");
    await look("equipped", 1100);
    await press("Hunts");
    await look("trails");
    const hollow = '[...document.querySelectorAll("#panel button")].find(b=>b.innerText.startsWith("Briar Hollow"))';
    if (phone && !(await view.read(centre(hollow)))) await rollTo(hollow);
    await press("Briar Hollow", hollow);
    await look("towards-gate", 2700);
    await look("road", 11200);
    await look("country", 10400);
    await view.until(
      "Briar Hollow sign",
      `[...document.querySelectorAll('#words button')].some(b=>b.textContent.includes("Read the Briar Hollow sign"))`,
      106000,
    );
    await look("trail-sign");
    if (!phone) {
      await input(["key", "e"]);
      await look("clearing");
      const key = await view.read(
        `[...document.querySelectorAll('#words button')].find(e=>e.textContent.includes("Enter clearing"))?.getAttribute("aria-keyshortcuts")`,
      );
      if (typeof key !== "string") throw Error("No entry on this sign");
      await input(["key", key.toLowerCase()]);
      await view.until(
        "Fire the Twin bore",
        `[...document.querySelectorAll('#words button')].some(b=>b.textContent.includes("Fire"))`,
        6000,
      );
      await input(["keyDown", "f"]);
      try {
        await look("hunt", 990);
        await view.until("a maker", `document.querySelector('#words [aria-keyshortcuts="V"]')`, 13500);
      } finally {
        await input(["keyUp", "f"]);
      }
      await look("trophy");
    }
  } catch (error) {
    await input(["shot", "ui-stop"]);
    throw error;
  }
}

if (import.meta.main) {
  const [root, device, film] = process.argv.slice(2);
  if (!root || !["desktop", "phone"].includes(device ?? ""))
    throw Error("expedition.play.ts OUTPUT desktop|phone [film]");
  const phone = device === "phone";
  const repo = resolve(import.meta.dir, "../../..");
  const dir = resolve(root, String(device));
  mkdirSync(dir, { recursive: true });
  const site = resolve(root, "site");
  const built = await Bun.spawn(["bun", "packages/kit/tools/build-pages.ts", site], {
    cwd: repo,
    stdout: "inherit",
    stderr: "inherit",
  }).exited;
  if (built !== 0) throw Error("The release pages did not build");
  const { base, stop } = await serve(repo, site, "/play/town/", [], true);
  try {
    const yard = estate();
    const world = readWorld(await Bun.file(join(repo, "packages/world/data/world.json")).text());
    console.log("Home", estateSize(yard));
    await stage(base, "works", [{ text: encode(yard) }]);
    const home = await placeHome(base, world, yard);
    await stage(base, "town", [{ coins: 5_000_000 }]);
    const buys = world.sites
      .filter((s) => s.kind === "outpost")
      .slice(0, 4)
      .map((s, held) => ({ outpost: s.id, price: outpostPrice(held) }));
    const last = await stage(base, "world", buys);
    if (!last || typeof last !== "object" || !("is" in last) || last.is !== "done")
      throw Error("Missing outposts " + JSON.stringify(last));
    console.log("Home site", home.id, "and four outposts");
    const url = base + "/sign-in?return_to=" + encodeURIComponent(base + "/play/town/");
    const { exited } = Bun.spawn(["bun", "packages/kit/tools/drive.ts", url, dir, import.meta.path], {
      cwd: repo,
      stdout: "inherit",
      stderr: "inherit",
      env: {
        ...process.env,
        LEAF_JOURNEY_PHONE: phone ? "390" : "",
        DRIVE_PACED: "1",
        DRIVE_SIZE: phone ? "390x664" : "1440x900",
        DRIVE_DPR: phone ? "2" : "1",
        DRIVE_MOVIE: film === "film" ? "1" : "",
      },
    });
    process.exitCode = await exited;
  } finally {
    await stop();
  }
}
