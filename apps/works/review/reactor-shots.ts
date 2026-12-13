/**
 * Pictures of the reactor and its generator, in Chromium and in Firefox:
 *
 *     bun apps/works/review/reactor-shots.ts <out-dir> [chromium|firefox] [sheet|fps]
 *
 * With `sheet`, the two alone (`sheets.ts`, `?sheet=reactor`): the reactor in each way it stands and the generator
 * across and away, at 48 and 16 pixels a tile; the dial port by port; the two rods; and the block of four reactors
 * ringed by eight generators at both sizes. Else the yard of `review/reactor.ts`, running: the block and its ring at
 * 48 and 16 pixels a tile and, at 8, as the plan the page draws that far out; the one that runs hot beside the one that is blocked, rods on the belt between; the
 * cold one and the two with too little to take their heat; a reactor and a generator in hand; a reactor's card; and
 * the dock at 360, 412, 1440 and 1920 pixels wide, where every price must fit its slot. Pictures land in
 * `<out-dir>/<browser>/`.
 */
import { resolve } from "node:path";

import { type Checked, does, playShots, ready, type Step } from "./shots.ts";

const [outArg = "", only = "", what = ""] = process.argv.slice(2);
if (outArg === "")
  throw new Error("Usage: bun apps/works/review/reactor-shots.ts <out-dir> [chromium|firefox] [sheet|fps]");

const SHEET: Checked[] = [
  ["size", 1920, 1180],
  ["wait", 1500],
  [["eval", "document.body.dataset.sheet ?? 'no sheet'"], "1900x1160"],
  ["shot", "reactor-sheet"],
];

const says = (js: string, want: string): Checked => [["eval", js], want];
const shot = (name: string): Step => ["shot", name];
/** A place looked at, at so many pixels a tile, the yard run on a little so that what moves is caught moving. */
const view = (place: string, px: number, name: string): Checked[] => [
  does("reactor.rest()"),
  says(`reactor.zoom(${px})`, String(px)),
  does(`reactor.see("${place}")`),
  does("reactor.run(7)"),
  ["wait", 700],
  shot(name),
];

const YARD: Checked[] = [
  ["size", 1440, 900],
  ["wait", 600],
  ready("reactor"),
  does("reactor.run(320)"),
  says("reactor.stands()", "giving, giving, giving, giving, waiting, blocked, cold, giving, waiting"),
  ...view("ring", 48, "ring-48"),
  ...view("ring", 16, "ring-16"),
  // Eight pixels a tile is farther out than this yard goes in a window this size: in a small one, it is.
  ["size", 560, 420],
  ["wait", 500],
  ...view("ring", 8, "ring-8"),
  ["size", 1440, 900],
  ["wait", 500],
  ...view("alone", 48, "hot-and-blocked-48"),
  ...view("pair", 48, "pair-and-cold-48"),
  ...view("alone", 16, "singles-16"),
  // In hand, each over free ground.
  says("reactor.zoom(48)", "48"),
  says('reactor.aim("reactor").slice(0, 7)', "Reactor"),
  ["wait", 400],
  shot("reactor-in-hand"),
  says('reactor.aim("generator").slice(0, 9)', "Generator"),
  ["wait", 400],
  shot("generator-in-hand"),
  // A reactor's card, and the dock at each width: every price in its slot.
  does("reactor.rest()"),
  does('reactor.see("alone")'),
  says('reactor.card("alone").slice(0, 7)', "Reactor"),
  ["wait", 300],
  shot("card-hot"),
  does("reactor.rest()"),
  ...[
    [360, 800],
    [412, 915],
    [1440, 900],
    [1920, 1080],
  ].flatMap(([w, h]): Checked[] => [
    ["size", w ?? 0, h ?? 0],
    ["wait", 500],
    does("reactor.rest()"),
    does('reactor.slot("Reactor")'),
    ["wait", 300],
    says("reactor.spills()", "every price fits"),
    shot(`dock-${w}`),
  ]),
];

/**
 * How smoothly the page draws over three seconds of its own frames: "smooth" at 50 frames a second or more with 19 in
 * 20 no longer than two frames of a 60 a second screen; else, or with `SAY_FPS=1`, the numbers.
 */
const FPS = `new Promise((said) => { const gaps = []; let last = 0; const frame = (t) => { if (last) gaps.push(t - last); last = t; if (gaps.length < 180) requestAnimationFrame(frame); else { const fps = Math.round((1000 * gaps.length) / gaps.reduce((a, b) => a + b, 0)); const late = gaps.sort((a, b) => a - b)[170]; said(${process.env.SAY_FPS === "1" ? "false" : "fps >= 50 && late <= 34"} ? "smooth" : fps + " frames a second, 19 in 20 within " + late.toFixed(1) + " ms"); } }; requestAnimationFrame(frame); })`;
/** With `fps` (and `DRIVE_PACED=1`, on the weak card with `LEAF_GPU=610m`): bare ground, the block and its ring, and the whole yard, each held to smooth. */
const SMOOTH: Checked[] = [
  ["size", 1440, 900],
  ["wait", 600],
  ready("reactor"),
  does("reactor.run(320)"),
  says("reactor.zoom(48)", "48"),
  does('reactor.see("free")'),
  ["wait", 1500],
  [["eval", FPS], "smooth"],
  does('reactor.see("ring")'),
  ["wait", 1500],
  [["eval", FPS], "smooth"],
  says("reactor.zoom(16)", "16"),
  ["wait", 1500],
  [["eval", FPS], "smooth"],
];

const sheet = what === "sheet";
const plan = sheet ? SHEET : what === "fps" ? SMOOTH : YARD;
process.exit(
  (await playShots(sheet ? "sheet-page" : "reactor", resolve(outArg), only, plan, sheet ? "?sheet=reactor" : ""))
    ? 1
    : 0,
);
