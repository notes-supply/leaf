/** Trace the pieces touching a junction, including separate belts of the same kind. */
import * as F from "@sequoia-leaf/factory";
import { crate, put } from "@sequoia-leaf/factory/test/launch.ts";
import { xy } from "@sequoia-leaf/factory/test/near.ts";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef } from "../src/ui/refs.ts";
import { card, link, type Near, open, pinned, placed, reveal } from "./line.ts";

/** One gear on the north belt with nowhere to go and the next already out of stock. */
export function backedUpCrate(y: F.Yard) {
  crate(y, xy(3, 4), 3, F.item("gear"), 2);
  put(y, "belt", xy(2, 4), 0);
  put(y, "belt", xy(3, 3), 3);
}

export async function followCrate(j: Journey, near: Near) {
  await open(j, near, 3, 4, F.CRATE);
  const gear = itemRef(F.item("gear"));
  const target = (row: string) => `document.querySelector('${card} ${row} [data-ref^="tile:"]')`;
  const inlet = target(".k-info-glance");
  const outlet = target(".said");
  const shut = button("Shut it", card + " button");
  await j.picture("crate-backup");
  await j.until("the two belts, the gear and the lid", [inlet, outlet, link(gear), shut].map(centre).join(" && "));
  const from = await j.read(`${inlet}?.dataset.ref`);
  const to = await j.read(`${outlet}?.dataset.ref`);
  if (typeof from !== "string" || typeof to !== "string" || from === to) throw Error("No separate belts");
  const here = await j.point(centre(shut));
  const reopen = button("Open it", card + " button");
  // Reverse it again at the same spot. The draw after the first click must
  // remember the lid as it stood after the click, not before.
  const shutAndOpen = async () => {
    await j.tap("Shut it", here);
    await j.until("the gear held back", `${reopen} && !${outlet}`);
    if (!(await j.read(`${reopen}.contains(document.elementFromPoint(${here.x},${here.y}))`)))
      throw Error("The lid moved when the warning cleared");
    await j.tap("Open it", here);
    await j.until("the same belt without room", `${outlet}?.dataset.ref === "${to}"`);
  };
  await shutAndOpen();
  await shutAndOpen();
  const follow = async (label: string, press: string, ref: string) => {
    await j.press(label, press);
    await j.until(label, pinned(ref));
    await j.press("Back", button("Back", card + " button"));
    await j.until("the gear at the outlet again", link(gear));
  };
  await follow("Gear", link(gear), gear);
  await follow("The belt without room", outlet, to);
  await follow("The inlet belt", inlet, from);
  await j.press("Close", button("Close", card + " button"));
}

export function joinerYard(): F.Yard {
  const y = F.create({ tier: 7, seed: 3 });
  put(y, "joiner", xy(-3, 0), 0);
  put(y, "belt", xy(-2, 0), 0);
  for (const [dx, dy, dir] of [
    [-1, 0, 0],
    [0, -1, 1],
    [0, 1, 3],
  ] as const) {
    put(y, "belt", xy(-3 + dx, dy), dir);
    crate(y, xy(-3 + 2 * dx, 2 * dy), dir, F.item("gear"), 128);
  }
  y.history = [];
  y.seen = F.here(y);
  return y;
}

export async function joiner(j: Journey, near: Near) {
  await open(j, near, -3, 0, F.JOINER);
  const links = `document.querySelectorAll('${card} .line-ends [data-ref^="tile:"]')`;
  await j.until("three feeds and an outlet", links + ".length === 4");
  await j.until("the load in view", centre(`document.querySelector('${card} .said')`));
  await j.picture("joiner-lines");
  const followed = new Set<string>();
  const follow = async (side: number) => {
    const target = `${links}[${side}]`;
    const ref = await j.read(target + "?.dataset.ref");
    if (typeof ref !== "string" || followed.has(ref)) throw Error("No separate belt");
    followed.add(ref);
    await reveal(j, target);
    await j.press("Follow the belt", target);
    await j.until("the placed belt", `${pinned(ref)} && ${placed(F.BELT)}`);
    await j.press("Back", button("Back", card + " button"));
    await j.until("the Joiner again", placed(F.JOINER));
  };
  await follow(0);
  await follow(1);
  await follow(2);
  await follow(3);
  await j.press("Close", button("Close", card + " button"));
}

export function cartStopLine(y: F.Yard) {
  put(y, "stop", xy(-3, -3), 0);
  put(y, "belt", xy(-4, -3), 0);
  crate(y, xy(-3, -4), 1, F.item("gear"), 128);
  y.history = [];
}

export async function followCartStop(j: Journey, near: Near) {
  await open(j, near, -3, -3, F.STOP);
  await j.picture("cart-stop");
  const follow = async (part: string, n: number, kind: F.Kind) => {
    const target = `document.querySelectorAll('${card} ${part} [data-ref^="tile:"]')[${n}]`;
    const ref = await j.read(target + "?.dataset.ref");
    if (typeof ref !== "string") throw Error("Missing Cart stop link in " + part);
    await reveal(j, target);
    await j.press(F.KIND_INFO[kind]?.name ?? "Follow", target);
    await j.until("the connected piece", `${pinned(ref)} && ${placed(kind)}`);
    await j.press("Back", button("Back", card + " button"));
    await j.until("the Cart stop again", placed(F.STOP));
  };
  await follow(".k-info-glance", 0, F.DEPOT);
  await follow(".said", 0, F.BELT);
  await follow(".said", 1, F.CRATE);
  await j.press("Close", button("Close", card + " button"));
}

export async function dockQueue(j: Journey, near: Near) {
  const choose = button("Queue at dock", card + " button");
  const receipt = button("Queue on", card + " button");
  const stats = `document.querySelector('${card} .k-info-stats')?.textContent`;
  await open(j, near, -2, 0, F.CARTDOCK);
  // The card is already open. Its route cannot change until the player opts in.
  const limit = `[...document.querySelectorAll('${card} .k-info-stat')].find(row => row.querySelector(".k-label")?.textContent === "Dock exit limit")`;
  if (
    !(await j.read(
      `${choose} && ${stats}?.includes("Queue off") && ${limit}?.querySelector("b")?.textContent === "10 items/s"`,
    ))
  )
    throw Error(
      "Expected an older route with a 10 items/s exit. Saw " +
        (await j.read(`document.querySelector('${card}')?.innerText`)),
    );
  await reveal(j, choose);
  await j.press("Queue at dock", choose);
  await j.until("the disabled receipt", `${receipt}?.disabled && !${stats}?.includes("Queue off")`);
  await j.picture("dock-queue");
  await j.press("Close", button("Close", card + " button"));
  await open(j, near, -2, 0, F.CARTDOCK);
  await j.until(
    "the queue, with no second offer",
    `${stats}?.includes("Waiting to unload") && !${choose} && !${receipt}`,
  );
  await j.press("Close", button("Close", card + " button"));
}

export function routesYard(): F.Yard {
  const y = F.create({ tier: 7, seed: 3 });
  put(y, "splitter", xy(-3, 0), 0);
  put(y, "belt", xy(-4, 0), 0);
  put(y, "belt", xy(-2, 0), 0);
  put(y, "crate", xy(-3, -1), 3);
  put(y, "belt", xy(-3, 1), 1);
  const why = F.setFirst(y, ...xy(-3, 0), 0);
  if (why) throw Error(why);
  put(y, "sorter", xy(-3, 2), 1);
  put(y, "belt", xy(-3, 3), 1);
  put(y, "crate", xy(-2, 2), 3);
  if (!F.setSort(y, ...xy(-3, 2), F.item("glass"))) throw Error("cannot sort glass");
  y.history = [];
  y.seen = F.here(y);
  return y;
}

const toggle = (side: string) => `document.querySelector('${card} .ways button[aria-label^="${side}:"]')`;
const outlets = ["North", "East", "South"].map((side) => centre(toggle(side))).join(" && ");
const neighbour = (name: string) => `document.querySelector('${card} .ways [aria-label="${name}"]')`;

async function splitter(j: Journey, near: Near) {
  await open(j, near, -3, 0, F.SPLITTER);
  const links = ["West belt", "North crate", "East belt", "South belt"]
    .map((name) => centre(neighbour(name)))
    .join(" && ");
  await j.picture("splitter-lines");
  await j.until("three outlets and their neighbours in reach", outlets + " && " + links);
  const followed = new Set<string>();
  const follow = async (name: string, kind: F.Kind) => {
    const target = neighbour(name);
    const ref = await j.read(`${target}?.dataset.ref`);
    if (typeof ref !== "string" || !ref.startsWith("tile:") || followed.has(ref))
      throw Error(`No separate link for ${name}`);
    followed.add(ref);
    await reveal(j, target);
    await j.press(name, target);
    await j.until(name, `${pinned(ref)} && ${placed(kind)}`);
    await j.press("Back", button("Back", card + " button"));
    await j.until(
      "same outlets, same priority",
      `${toggle("North")} && ${toggle("South")} && ${toggle("East")}?.getAttribute("aria-label")==="East: First"`,
    );
    return ref;
  };
  await follow("West belt", F.BELT);
  await follow("North crate", F.CRATE);
  await follow("East belt", F.BELT);
  const south = await follow("South belt", F.BELT);
  await reveal(j, toggle("North"));
  await j.press("Put the crate first", toggle("North"));
  await j.until("the crate gets the first item", `${toggle("North")}?.getAttribute("aria-label")==="North: First"`);
  const here = await j.point(centre(toggle("North")));
  const tapAgain = async (state: string) => {
    await j.tap("North outlet", here);
    await j.until("the same north outlet", `${toggle("North")}?.getAttribute("aria-label")==="North: ${state}"`);
  };
  await tapAgain("Shut");
  await tapAgain("In");
  await tapAgain("Open");
  await j.press("Close", button("Close", card + " button"));
  return south;
}

async function sorter(j: Journey, near: Near, inlet: string) {
  await open(j, near, -3, 2, F.SORTER);
  const glass = itemRef(F.item("glass"));
  const filter = link(glass, ".k-info-tag");
  const source = link(inlet, ".k-info-glance");
  const route = (row: string) =>
    `document.querySelector('${card} .k-info-${row} [data-ref^="tile:"]:not([data-ref="${inlet}"])')`;
  const selected = route("tag"),
    other = route("glance");
  const mode = (n: number) => `document.querySelectorAll("${card} .sorter-mode [role=radio]")[${n}]`;
  await j.picture("sorter-lines");
  await j.until(
    "the incoming belt, both outlets and the filter",
    [source, selected, other, filter, mode(0), mode(1)].map((t) => centre(t)).join(" && "),
  );
  await j.until(
    "both choices in full",
    `[${mode(0)},${mode(1)}].every(b => b.getBoundingClientRect().bottom <= b.closest(".k-info-mid").getBoundingClientRect().bottom)`,
  );
  const side = await j.read(`${selected}?.dataset.ref`);
  const ahead = await j.read(`${other}?.dataset.ref`);
  if (typeof side !== "string" || typeof ahead !== "string" || side === ahead) throw Error("No separate outlets");
  const reaches = (what: string, rest: string) =>
    `${selected}?.dataset.ref==="${what}" && ${other}?.dataset.ref==="${rest}" && ${source} && ${filter}`;
  const before = await j.point(centre(mode(0)));
  await j.press("Everything except glass", mode(1));
  await j.until("send glass straight on", reaches(ahead, side));
  await j.picture("sorter-except");
  const after = await j.point(centre(mode(0)));
  if (before.x !== after.x || before.y !== after.y) j.fail("The choice moved as the routes swapped");
  await j.press("Only glass", mode(0));
  await j.until("send glass to the crate", reaches(side, ahead));
  const follow = async (name: string, target: string, ref: string) => {
    await j.press(name, target);
    await j.until(name, pinned(ref));
    await j.press("Back", button("Back", card + " button"));
    await j.until("back to the same route", reaches(side, ahead));
  };
  await follow("Glass", filter, glass);
  await follow("Feeding belt", source, inlet);
  await follow("The crate", selected, side);
  await follow("The other belt", other, ahead);
  await j.press("Close", button("Close", card + " button"));
}

export async function routing(j: Journey, near: Near): Promise<void> {
  let inlet = "";
  await j.rows([
    [
      "Follow the incoming belt and all three exits, then put the crate first",
      async () => {
        inlet = await splitter(j, near);
      },
    ],
    ["Follow the south belt into a Sorter and swap which goods reach the crate", () => sorter(j, near, inlet)],
  ]);
}
