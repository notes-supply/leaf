/** A placed piece in a member visit. A link to its neighbour names the actual yard tile. */
import * as F from "@sequoia-leaf/factory";

import { type Journey } from "../../../packages/kit/tools/journey.ts";
import { machineRef } from "../src/ui/refs.ts";

export const card = ".k-info.pinned";
export const pinned = (ref: string) => `document.querySelector('${card}[data-kit-card="${ref}"]')`;
export const link = (ref: string, area = ".said") => `document.querySelector('${card} ${area} [data-ref="${ref}"]')`;

export const placed = (k: F.Kind, grade = 1) =>
  `document.querySelector('${card}[data-kit-card^="tile:"] .k-thing-name[data-ref="${machineRef(k, grade)}"]')`;
export const next = `document.querySelector('${card} .said [data-ref^="tile:"]')`;
type Point = { x: number; y: number };
export type Near = (dx: number, dy: number) => Promise<Point>;
export async function open(j: Journey, near: Near, dx: number, dy: number, kind: F.Kind, grade = 1) {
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
