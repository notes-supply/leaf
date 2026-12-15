/** Start on either side of the depot and follow the stopped line. No tool or card is opened by script. */
import * as F from "@sequoia-leaf/factory";
import { smelterBanks } from "@sequoia-leaf/factory/test/smelteryard.ts";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef, machineRef } from "../src/ui/refs.ts";

/** For the local frame proof surround the two banks with moving belts. Keep the same targets and taps. */
export function banks(): F.Yard {
  const y = smelterBanks();
  if (!process.env.SAY_FPS) return y;
  for (const p of y.land.plots) if (p.ring === 1) y.plots.push(p.plot);
  const [dx, dz] = y.land.depot;
  let count = 0;
  for (let z = dz - 24; z < dz + 24; z += 2)
    for (let x = dx - 24; x < dx + 24; x += 2) {
      if (Math.abs(x - dx) <= 6 && Math.abs(z - dz) <= 4) continue;
      const loop = [
        [x, z, 0],
        [x + 1, z, 1],
        [x + 1, z + 1, 2],
        [x, z + 1, 3],
      ] as const;
      if (loop.some(([a, b]) => F.refusal(y, F.BELT, a, b, Infinity) !== null)) continue;
      for (const [a, b, d] of loop) {
        if (!F.build(y, F.BELT, a, b, d, Infinity).ok) throw Error("Could not close the belt loop");
        if (!(d & 1)) y.item[F.at(y, a, b)] = F.item("gear");
        count++;
      }
    }
  console.log("Frame proof with", count, "extra belts carrying", count / 2, "gears");
  return y;
}

const card = ".k-info.pinned";
const pinned = (ref: string) => `document.querySelector('${card}[data-kit-card="${ref}"]')`;
const link = (ref: string, area = ".said") => `document.querySelector('${card} ${area} [data-ref="${ref}"]')`;

const placed = (k: F.Kind, grade = 1) =>
  `document.querySelector('${card}[data-kit-card^="tile:"] .k-thing-name[data-ref="${machineRef(k, grade)}"]')`;
const next = `document.querySelector('${card} .said [data-ref^="tile:"]')`;
type Point = { x: number; y: number };
type Near = (dx: number, dy: number) => Promise<Point>;
async function open(j: Journey, near: Near, dx: number, dy: number, kind: F.Kind, grade = 1) {
  const at = await near(dx, dy);
  if (process.env.SAY_FPS)
    await j.read(`(() => {
    win.banksSample = new Promise(done => {
      let armed = false, prev = 0;
      const gaps = [];
      win.addEventListener("pointerdown", () => { armed = true; }, {capture:true, once:true});
      const measure = t => {
        if (armed && prev) gaps.push(t - prev);
        prev = t;
        if (gaps.length < 180) win.requestAnimationFrame(measure);
        else done({fps: Math.round(1000 * gaps.length / gaps.reduce((a,b) => a+b)),
          worst: +Math.max(...gaps).toFixed(2), over50: gaps.filter(dt=>dt>50).length});
      };
      win.requestAnimationFrame(measure);
    });
    return true;
  })()`);
  await j.tap(F.KIND_INFO[kind]?.name ?? "Machine", at);
  await j.until("the placed machine", placed(kind, grade));
  await j.until(
    "the piece clear of its card",
    `(() => {
    const depot = win.worksPieces("Depot")[0];
    const p = win.worksYardAt(depot.x + ${dx}, depot.y + ${dy});
    return !document.elementFromPoint(p.x,p.y)?.closest("${card}");
  })()`,
  );
  if (process.env.SAY_FPS)
    console.log("180 frames from opening", F.KIND_INFO[kind]?.name, await j.read("win.banksSample", 8000));
}

async function follow(j: Journey, good: F.Item, to: F.Kind, grade = 1) {
  const item = itemRef(good);
  const tile = await j.read(next + "?.dataset.ref");
  if (typeof tile !== "string") throw Error("No outlet on the stopped line");
  await j.until(
    "the load, the neighbour and the first action in reach",
    [link(item), link(tile), button("Rotate", card + " button")].map((e) => centre(e)).join(" && "),
  );
  await j.press("The good on the line", link(item));
  await j.until("the right good", pinned(item));
  await j.press("Back", button("Back", card + " button"));
  if (good === F.item("salvage")) await j.picture("back-to-line");
  await j.press("Follow the line", link(tile));
  await j.until("the next placed piece", `${pinned(tile)} && ${placed(to, grade)}`);
}

export async function stalls(j: Journey, near: Near): Promise<void> {
  await j.rows([
    [
      "Follow the blocked smelter to the slag at the depot",
      async () => {
        await open(j, near, -4, 0, F.kind("smelter"));
        await j.picture("copper");
        await j.press("Fika", 'document.querySelector("#cat")');
        await j.picture("asks");
        await j.press("see why a machine stopped?");
        await j.picture("stopped");
        await j.press("Show me", button("Show me", "#catsay button"));
        await j.until(
          "Fika highlights the smelter's problem",
          'document.querySelector(".k-info.pinned .said.cat-lit")',
        );
        await j.picture("lit");
        await follow(j, F.item("copper"), F.BELT);
        await j.picture("slag");
        await follow(j, F.item("slag"), F.DEPOT);
        await j.press("Close", button("Close", card + " button"));
      },
    ],
    [
      "Follow the missing salvage to the shut crate",
      async () => {
        await open(j, near, 2, 0, F.kind("smelter"));
        await j.picture("salvage");
        await follow(j, F.item("salvage"), F.BELT);
        const crate = await j.read(`document.querySelector('${card} .k-info-glance [data-ref^="tile:"]')?.dataset.ref`);
        if (typeof crate !== "string") throw Error("No supply on the belt");
        await j.press("The crate feeding this belt", link(crate, ".k-info-glance"));
        await j.until("the shut crate with salvage", `${pinned(crate)} && ${button("Open it", card + " button")}`);
        await j.picture("supply");
        await j.press("Close", button("Close", card + " button"));
      },
    ],
    [
      "Trace finished varnish from a full Assembler to the side of the loaded belt",
      async () => {
        await open(j, near, -1, -5, F.kind("assembler"), 3);
        await j.picture("varnish");
        await follow(j, F.item("varnish"), F.BELT, 7);
        await j.press("Close", button("Close", card + " button"));
      },
    ],
  ]);
}
