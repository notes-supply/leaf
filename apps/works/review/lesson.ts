/** Follow the first working line in the lessons, with ordinary taps through Town. */
/* oxlint-disable no-await-in-loop -- each drag starts where the last one left the yard */
import { item, MILL } from "@sequoia-leaf/factory";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef, machineRef } from "../src/ui/refs.ts";

const card = ".k-info.pinned";
const entry = (ref: string) => `document.querySelector('${card} [data-ref="${ref}"]')`;
const pinned = (ref: string) => `document.querySelector('${card}[data-kit-card="${ref}"]')`;

type Settle = (j: Journey, view: string) => Promise<void>;

/** Leave the lesson's tracker and books clear. The lesson starts at the Bench site. */
async function bring(j: Journey, tile: string, settle: Settle) {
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
  await j.picture("lesson-deadfall");
  await j.press("Back", button("Back", card + " button"));
  await j.press("The deposit's plot", plot);
  await j.until("the plot", `document.querySelector('${card}[data-kit-card^="plot:"]')`);
  await j.picture("lesson-plot");
  await j.press("Back", button("Back", card + " button"));
  await j.press("Planks", entry(planks));
  await j.until("what to make", pinned(planks));
  await j.picture("lesson-planks");
  await j.press("Back", button("Back", card + " button"));
  await j.picture("lesson-return");
  await j.press("Mill", entry(mill));
  await j.until("the piece that uses it", pinned(mill));
  await j.press("Close", button("Close", card + " button"));
}

export async function lesson(j: Journey, settle: Settle): Promise<void> {
  await j.rows([["Read a Gatherer's deposit and follow it to a Mill", () => gatherer(j, settle)]]);
}
