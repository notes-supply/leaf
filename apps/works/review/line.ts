/** A placed piece in a member visit. A link to its neighbour names the actual yard tile. */
import * as F from "@sequoia-leaf/factory";

import { centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { machineRef } from "../src/ui/refs.ts";

export const card = ".k-info.pinned";
export const pinned = (ref: string) => `document.querySelector('${card}[data-kit-card="${ref}"]')`;
export const link = (ref: string, area = ".said") => `document.querySelector('${card} ${area} [data-ref="${ref}"]')`;

export const placed = (k: F.Kind, grade = 1, span = 0) =>
  `document.querySelector('${card}[data-kit-card^="tile:"] .k-thing-name[data-ref="${machineRef(k, grade, span)}"]')`;
export const next = `document.querySelector('${card} .said [data-ref^="tile:"]')`;
type Point = { x: number; y: number };
export type Near = (dx: number, dy: number) => Promise<Point>;
/** On Back a short sheet can keep off the last press by scrolling with
 * its actions. Reach the requested row in the same way a member can. */
export async function reveal(j: Journey, target: string, inView: "card" | "book" = "card") {
  const inside = inView === "book" ? "#panel .k-body" : `${card} .k-info-mid`;
  const mid = `document.querySelector('${inside}')`;
  const distance = `(() => {
    if (${centre(target)}) return 0;
    const m = ${mid}, el = ${target};
    if (!m?.contains(el)) return 0;
    const r = el.getBoundingClientRect();
    return Math.round(r.y + r.height / 2 - m.getBoundingClientRect().y - m.clientHeight / 2);
  })()`;
  const delta = await j.read(distance);
  if (typeof delta !== "number" || !delta) return;
  // A wheel over the heading scrolls just the card. At high pixel ratios
  // a wheel step can cover less ground, so check the row before pressing.
  const at = await j.point(centre(inView === "book" ? mid : `document.querySelector('${card} .k-info-head')`));
  await j.input("wheel", at.x, at.y, delta);
  const rest = await j.read(distance);
  if (typeof rest === "number" && rest && Math.abs(rest) < Math.abs(delta))
    await j.input("wheel", at.x, at.y, Math.round((rest * delta) / (delta - rest)));
}

export async function opening(j: Journey, name: string, press: () => Promise<void>) {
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
  await press();
  if (process.env.SAY_FPS) console.log("180 frames from opening", name, await j.read("win.banksSample", 8000));
}

export async function open(j: Journey, near: Near, dx: number, dy: number, kind: F.Kind, grade = 1, span = 0) {
  const at = await near(dx, dy);
  const name = F.KIND_INFO[kind]?.name ?? "Machine";
  await opening(j, name, () => j.tap(name, at));
  await j.until("the placed machine", placed(kind, grade, span));
  await j.until(
    "the piece clear of its card",
    `(() => {
    const depot = win.worksPieces("Depot")[0];
    const p = win.worksYardAt(depot.x + ${dx}, depot.y + ${dy});
    return !document.elementFromPoint(p.x,p.y)?.closest("${card}");
  })()`,
  );
}
