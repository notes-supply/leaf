/** Follow the first working line in the lessons, with ordinary taps through Town. */
/* oxlint-disable no-await-in-loop -- each drag starts where the last one left the yard */
import { BELT, DEPOT, direction, item, ITEM_INFO, MILL } from "@sequoia-leaf/factory";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef, machineRef, stepRef } from "../src/ui/refs.ts";

const card = ".k-info.pinned";
const entry = (ref: string) => `document.querySelector('${card} [data-ref="${ref}"]')`;
const pinned = (ref: string) => `document.querySelector('${card}[data-kit-card="${ref}"]')`;

type Settle = (j: Journey, view: string) => Promise<void>;

/** Leave the lesson's tracker and books clear. The lesson starts at the Bench site. */
export async function bring(j: Journey, tile: string, settle: Settle) {
  for (let i = 0; i < 5; i++) {
    await settle(j, "lesson yard");
    const p = await j.point(tile);
    if (p.x > 75 && p.x < 260 && p.y > 320 && p.y < 575) return p;
    const dx = Math.max(-224, Math.min(224, 172 - p.x));
    const dy = Math.max(-150, Math.min(150, 450 - p.y));
    const x = dx > 0 ? 50 : 280;
    await j.input("down", x, 480);
    await j.input("move", x + Math.round(dx / 3), 480 + Math.round(dy / 3));
    await j.input("move", x + dx, 480 + dy);
    await j.input("up", x + dx, 480 + dy);
  }
  throw Error("The lesson tile never came into view");
}

async function gatherer(j: Journey, settle: Settle): Promise<void> {
  const wood = itemRef(item("deadfall"));
  const planks = itemRef(item("plank"));
  const mill = machineRef(MILL);
  const tile = '(({x,y})=>win.worksYardAt(x-5,y-3))(win.worksPieces("Depot")[0])';
  await j.tap("Gatherer", await bring(j, tile, settle));
  const plot = `document.querySelector('${card} [data-ref^="plot:"]')`;
  const seen = [
    ...[wood, planks, mill].map((ref) => centre(entry(ref))),
    centre(plot),
    centre(button("Rotate", card + " button")),
  ];
  await j.until("the deposit, plot, product and machine all in reach", seen.join(" && "));
  await j.picture("lesson-gatherer");
  await j.press("Deadfall", entry(wood));
  await j.until("the gathered good", pinned(wood));
  const step = stepRef(ITEM_INFO[item("deadfall")]?.step ?? 0);
  const uses = [entry(planks), entry(mill), entry(step), entry(machineRef(DEPOT))];
  await j.until("the product, machine, step and price in reach", uses.map((hit) => centre(hit)).join(" && "));
  await j.picture("lesson-deadfall");
  await j.press("What a step means", entry(step));
  await j.until(
    "the share of the base worth",
    `${pinned(step)}?.innerText.includes("%") && ${centre(entry(machineRef(DEPOT)))}`,
  );
  await j.picture("lesson-step");
  await j.press("Back", button("Back", card + " button"));
  await j.press("Planks from deadfall", entry(planks));
  await j.until("what uses the deposit", pinned(planks));
  await j.press("Back", button("Back", card + " button"));
  await j.press("Mill for the wood", entry(mill));
  await j.until("what works the deposit", pinned(mill));
  await j.press("Back", button("Back", card + " button"));
  await j.press("Depot pays", entry(machineRef(DEPOT)));
  await j.until("where to bring the good", pinned(machineRef(DEPOT)));
  await j.press("Back", button("Back", card + " button"));
  await j.press("Back", button("Back", card + " button"));
  await j.press("The deposit's plot", plot);
  await j.until("the plot", `document.querySelector('${card}[data-kit-card^="plot:"]')`);
  await j.picture("lesson-plot");
  await j.press("Back", button("Back", card + " button"));
  await j.press("Planks", entry(planks));
  await j.until("what to make", pinned(planks));
  const tool = itemRef(item("tool"));
  const frame = itemRef(item("frame"));
  const destinations = [tool, frame, machineRef(DEPOT)];
  await j.until(
    "both uses and the price of planks in reach",
    destinations.map((ref) => centre(entry(ref))).join(" && "),
  );
  await j.picture("lesson-planks");
  for (const ref of destinations) {
    await j.press("Where planks go", entry(ref));
    await j.until("the destination of the planks", pinned(ref));
    await j.press("Back", button("Back", card + " button"));
    await j.until("back at the plank", pinned(planks));
  }
  await j.press("Back", button("Back", card + " button"));
  await j.picture("lesson-return");
  await j.press("Mill", entry(mill));
  await j.until("the piece that uses it", pinned(mill));
  await j.press("Close", button("Close", card + " button"));
}

async function mill(j: Journey, settle: Settle): Promise<void> {
  const wood = itemRef(item("deadfall"));
  const planks = itemRef(item("plank"));
  const tile = '(({x,y})=>win.worksYardAt(x-4,y-3))(win.worksPieces("Depot")[0])';
  await j.tap("Mill", await bring(j, tile, settle));
  await j.until("the working Mill", entry(machineRef(MILL)));
  const belt = await j.read(`document.querySelector('${card} [data-ref^="tile:"]')?.dataset.ref`);
  if (typeof belt !== "string") throw Error("No outlet on the Mill");
  const make = `document.querySelector('${card} select[aria-label="Make"]')`;
  const rotate = button("Rotate", card + " button");
  const uses = [entry(wood), entry(planks), entry(belt), make, rotate];
  await j.until("the input, product, outlet and Make in reach", uses.map((hit) => centre(hit)).join(" && "));
  await j.until(
    "the rates and Make above the scroll cue",
    `[${make}, document.querySelector('${card} .k-info-stats')].every(b => {
    if (!b) return false;
    const mid = b.closest(".k-info-mid");
    if (!mid) return true;
    const fade = mid.classList.contains("more") ? parseFloat(win.getComputedStyle(mid,"::after").height) : 0;
    return b.getBoundingClientRect().bottom <= mid.getBoundingClientRect().bottom - fade + 1;
  })`,
  );
  await j.picture("lesson-mill");
  for (const [label, ref] of [
    ["What the Mill takes", wood],
    ["What it makes", planks],
    ["The belt it feeds", belt],
  ] as const) {
    await j.press(label, entry(ref));
    await j.until(label, pinned(ref));
    if (ref === belt) await j.until("the belt on that tile", entry(machineRef(BELT)));
    await j.press("Back", button("Back", card + " button"));
  }
  await j.until("back at the Mill", entry(belt));
  const at = await j.point(centre(rotate));
  for (let turn = 1; turn <= 4; turn++) {
    await j.tap("Rotate the Mill", at);
    await j.until(
      "the Mill's outlet after turning",
      turn === 4 ? entry(belt) : `document.querySelector('${card}')?.innerText.includes("${direction(turn)}")`,
    );
    const now = await j.point(centre(rotate));
    if (now.x !== at.x || now.y !== at.y) j.fail("Rotate moved between turns");
  }
  await j.press("Close", button("Close", card + " button"));
}

async function belt(j: Journey, settle: Settle): Promise<void> {
  const tile = '(({x,y})=>win.worksYardAt(x-3,y-3))(win.worksPieces("Depot")[0])';
  await j.tap("Belt", await bring(j, tile, settle));
  await j.until("the belt on the first line", entry(machineRef(BELT)));
  const ends = await j.read(`[...document.querySelectorAll('${card} [data-ref^="tile:"]')].map(e=>e.dataset.ref)`);
  if (!Array.isArray(ends) || ends.length !== 2 || typeof ends[0] !== "string" || typeof ends[1] !== "string")
    throw Error("The belt must name both ends of the lesson line");
  const [source, to] = ends;
  const rotate = button("Rotate", card + " button");
  await j.until(
    "both ends and Rotate in reach",
    [entry(source), entry(to), rotate].map((hit) => centre(hit)).join(" && "),
  );
  await j.picture("lesson-belt");
  for (const [label, ref, kind] of [
    ["Where the belt starts", source, MILL],
    ["Where the belt ends", to, DEPOT],
  ] as const) {
    await j.press(label, entry(ref));
    await j.until("the piece at that end", `${pinned(ref)} && ${entry(machineRef(kind))}`);
    await j.press("Back", button("Back", card + " button"));
    await j.until("back at the belt", entry(machineRef(BELT)));
  }
  const at = await j.point(centre(rotate));
  for (let turn = 1; turn <= 4; turn++) {
    await j.tap("Rotate the belt", at);
    await j.until("only a connected line names the Depot", turn === 4 ? entry(to) : `!${entry(to)}`);
    const now = await j.point(centre(rotate));
    if (now.x !== at.x || now.y !== at.y) j.fail("Rotate moved between turns of the belt");
  }
  await j.press("Close", button("Close", card + " button"));
}

/** A wide screen can be a touch screen too. Keep the two actions in different places. */
async function buildByTouch(j: Journey, settle: Settle): Promise<void> {
  await j.input("phone", 1920, 1080);
  const tile = '(({x,y})=>win.worksYardAt(x-2,y))(win.worksPieces("Depot")[0])';
  await settle(j, "the wide yard");
  // Drag on open ground, clear of the walker. On a tall phone the site
  // can land below the hand when the wide tool shelf comes back.
  const dy = Math.min(660, Math.max(-660, 460 - (await j.point(tile)).y));
  const y = dy < 0 ? 772 : 290;
  await j.input("down", 520, y);
  await j.input("move", 520, y + Math.round(dy / 2));
  await j.input("move", 520, y + dy);
  await j.input("up", 520, y + dy);
  await settle(j, "the belt site");
  await j.press("Belt", button("Belt", "#tools button"));
  await j.until("Belt in hand", button("Belt", '#tools button[aria-pressed="true"]'));
  await settle(j, "the belt site with the tool in hand");
  const aim = await j.point(tile);
  if (!(await j.read(`document.elementFromPoint(${aim.x}, ${aim.y})?.id === "words"`)))
    j.fail("The belt site is covered at " + JSON.stringify(aim));
  await j.tap("Aim the belt beside the Depot", aim);
  await j.until("ready to build a belt", button("Build", "#hand button"));
  await j.picture("belt-aim");
  const belts = 'win.worksPieces("Belt").length';
  const before = Number(await j.read(belts));
  const rotate = centre(button("Rotate", "#hand button"));
  const at = await j.point(rotate);
  const away = button("Put away", "#hand button");
  await j.press("Build", button("Build", "#hand button"));
  await j.until("built by touch", `${belts} === ${before + 1} && ${away}`);
  const now = await j.point(rotate);
  if (now.x !== at.x || now.y !== at.y) j.fail("Rotate moved when the belt was built");
  await j.picture("belt-built");
  await j.press("Put away", away);
}

export async function lesson(j: Journey, settle: Settle): Promise<void> {
  await j.rows([
    ["Read a Gatherer's deposit and follow it to a Mill", () => gatherer(j, settle)],
    ["Read the Mill on that line and follow its output", () => mill(j, settle)],
    ["Follow the Belt around the bend to the Depot and back to the Mill", () => belt(j, settle)],
    ["Keep Build clear of Put away on a wide touch screen", () => buildByTouch(j, settle)],
  ]);
}
