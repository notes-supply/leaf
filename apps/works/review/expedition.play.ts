/** A continuous visit with the web game inside its normal town frame.
 * All setup ends before sign-in. Only visible controls, keys and touch after that. */
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { readWorld } from "@sequoia-leaf/world";

import { button, centre, type Input, type Journey } from "../../../packages/kit/tools/journey.ts";
import { stageEstate } from "./estate.ts";
import { serve } from "./stage.ts";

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
    if (process.env.DRIVE_MOVIE) return;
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
  async function checkRoute(name: string) {
    await press("Map", button("Map", "#corner .map-out"));
    await look(name + "-route", 1800);
    if (phone) await drag(87, 472, 157, 444, 420);
    else await drag(381, 619, 514, 546, 490);
    await look(name + "-pan", 760);
    await press("Back", button("Back", "#corner .map-out"));
    await look(name + "-back", 1960);
  }
  const ink = (text: string) =>
    `[...document.querySelectorAll('#words button')].find(e=>e.textContent.includes(${JSON.stringify(text)}))`;
  async function choose(label: string, x: number, y: number) {
    await view.until(label, ink(label), 12500);
    await pause(415);
    if (phone) return tap(label, x, y);
    const key = await view.read("(" + ink(label) + ")?.getAttribute('aria-keyshortcuts')");
    if (typeof key !== "string" && label !== "See you") throw Error("No keyboard shortcut on " + label);
    say(label, key);
    await input(["key", typeof key === "string" ? key.toLowerCase() : "Escape"]);
    await pause(470);
  }
  const study = button("Study", ".study-detail button");
  async function build(name: string, machine: string, prefix: string) {
    const show = (step: string, wait?: number) => look(prefix + step, wait);
    const drawing = `[...document.querySelectorAll('#panel .k-card.goal')].find(e=>e.innerText.includes(${JSON.stringify(name)}))?.querySelector("button")`;
    await rollTo(drawing);
    await show("drawing");
    await press("Research " + name, drawing);
    await show("tree");
    if (phone && !(await view.read(centre(study))))
      await press("Study details", 'document.querySelector(".study-more")');
    await press("Study", study);
    await show("studying", 1400);
    await view.until(
      "the finished drawing",
      `document.querySelector('.study-step[aria-pressed=true]')?.getAttribute("aria-label")?.includes("Known")`,
      9000,
    );
    await pause(500);
    const find = button("Find " + machine, ".study-detail button");
    if (phone && !(await view.read(centre(find))))
      await press("Study details", 'document.querySelector(".study-more")');
    await show("finished");
    await press("Find " + machine, find);
    await show(machine);
    const recipe = button("Make one · " + name);
    if (phone && !(await view.read(centre(recipe)))) {
      await drag(114, 342, 114, 213);
      await show("order-choice");
    }
    await press("Make a " + name, recipe);
    await show("order", 570);
    await press("Close");
    await view.until(
      name + " delivered",
      `document.querySelector("#feed")?.innerText.includes(${JSON.stringify(name + " delivered")})`,
      15000,
    );
    await show("dispatch", 1150);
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
      `document.querySelector("iframe.door-frame:not([inert])")?.contentDocument?.querySelector("#corner .way-home")`,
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
    await press("Rides");
    await look("plans");
    await build("Ridge buggy", "workshop", "buggy-");
    await book("Equipment");
    await press("Rides");
    await look("depot");
    await press("Gear");
    await build("Twin bore", "bench", "");
    await book("Equipment");
    await look("equipped", 1100);
    await press("Hunts");
    await look("trails");
    const hollow = '[...document.querySelectorAll("#panel button")].find(b=>b.innerText.startsWith("Briar Hollow"))';
    if (phone && !(await view.read(centre(hollow)))) await rollTo(hollow);
    await press("Briar Hollow", hollow);
    await look("towards-gate", 2700);
    await look("road", 11200);
    await checkRoute("walk");
    await look("country", 10400);
    await view.until(
      "Briar Hollow sign",
      `[...document.querySelectorAll('#words button')].some(b=>b.textContent.includes("Read the Briar Hollow sign"))`,
      106000,
    );
    await look("trail-sign");
    if (phone) await tap("Read the sign", 172, 417);
    else await input(["key", "e"]);
    await look("clearing");
    await choose("Enter clearing", 91, 452);
    await view.until("Fire the Twin bore", ink("Fire"), 6000);
    await input(phone ? ["down", 287, 634] : ["keyDown", "f"]);
    try {
      await look("hunt", 990);
      await view.until("a maker", ink("Visit Ida"), 13500);
    } finally {
      await input(phone ? ["up", 287, 634] : ["keyUp", "f"]);
    }
    await look("trophy", 880);
    await choose("Visit Ida", 95, 534);
    await look("back-to-city", 7200);
    await view.until("At Thimble", ink("Show samples"), 41000);
    await look("Ida", 800);
    await choose("Show samples", 183, 496);
    await look("samples");
    await choose("Burr shell", 91, 453);
    await look("sketch");
    await choose("View sketches", 91, 453);
    await look("sketches");
    const studyCoat = button("Research · Canvas coat", "#panel button");
    await press("Research Canvas coat", studyCoat);
    if (phone) await press("Study details", 'document.querySelector(".study-more")');
    await look("credit", 1140);
    await press("Study", study);
    await view.until("Ida's contribution", `document.querySelector(".study-price")?.innerText.includes("1 / 4")`, 6000);
    await look("coat", 910);
    await press("Close");
    await choose("See you", 194, 454);
    if (phone) await tap("Leave the shop", 172, 535);
    else {
      await input(["keyDown", "s"]);
      await pause(940);
      await input(["keyUp", "s"]);
      await pause(225);
      if (await view.read("!!" + ink("Back outside"))) await choose("Back outside", 0, 0);
    }
    await look("Thimble", 1360);
    await book("Equipment");
    await press("Rides");
    await look("rides");
    const garage = button("Visit Winnie", "#panel button");
    await rollTo(garage);
    await press("Visit Winnie", garage);
    await view.until("The garage", ink("Fit the engine"), 26000);
    await look("garage", 640);
    await choose("Fit the engine", 91, 450);
    await look("paints");
    await choose("Marigold", 84, 451);
    await look("keys");
    await choose("Drive Ridge buggy", 91, 525);
    await view.until("At the wheel", ink("Park"), 6000);
    await look("wheel", 1100);
    if (phone) await drag(191, 485, 295, 514);
    else {
      await input(["keyDown", "w"]);
      await pause(550);
      await input(["keyUp", "w"]);
    }
    await look("road-test", 850);
    await press("Map");
    await look("map-home", 1800);
    await tap("Your home", phone ? 132 : 628, phone ? 329 : 324);
    await look("drive-card", 930);
    await press("Drive there");
    await look("turn", 1900);
    await look("on-road", 11400);
    await checkRoute("drive");
    await view.until("Back at my own gate", ink("Park at Windy Field"), 110000);
    await look("drive-end", 880);
    await choose("Park at Windy Field", 209, 332);
    await view.until("Walk in", ink("Through my gate"), 6500);
    await look("unload", 1000);
    await choose("Through my gate", 153, 516);
    await view.until("Standing in the yard", "!document.body.classList.contains('on-foot')", 5500);
    await look("home-again", 1300);
    await book("Equipment");
    await press("Rides");
    await look("parked", 1100);
    await press("Close");
    await look("home", 1010);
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
    const world = readWorld(await Bun.file(join(repo, "packages/world/data/world.json")).text());
    await stageEstate(base, world);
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
    if (process.exitCode === 0 && film === "film") {
      const file = join(dir, "expedition.mp4");
      const convert = Bun.spawn(
        [
          "ffmpeg",
          "-v",
          "error",
          "-nostdin",
          "-f",
          "concat",
          "-safe",
          "0",
          "-i",
          "frames.txt",
          "-an",
          "-filter_threads",
          "1",
          "-vf",
          "fps=30",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-threads",
          "4",
          "-crf",
          "15",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          "-y",
          file,
        ],
        { cwd: join(dir, "film"), stderr: "inherit" },
      );
      if ((await convert.exited) !== 0) throw Error("No film");
      console.log(file);
    }
  } finally {
    await stop();
  }
}
