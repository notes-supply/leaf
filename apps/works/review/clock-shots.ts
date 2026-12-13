/**
 * Pictures of the Clock section on the page's own cards (`review/clock.ts`: a small yard of the page's
 * own, told it may set clocks), with what it shows checked at each step, in Chromium and in Firefox:
 *
 *     bun apps/works/review/clock-shots.ts <out-dir> [chromium|firefox] [taps]
 *
 * It builds the page, serves it on this machine, and plays one plan at 360, 412, 1440 and 1920 pixels
 * wide: a mill's card and the clock's own, pressed for from it; a workshop's, a boiler's and a gatherer's; five mills marked; a change refused
 * for slots; under 100% locked; a drag held, a sum typed, a field typed in while the yard ticks,
 * copies; Match on a starved mill, a blocked gatherer and an area; and the yard as every player's is
 * today, with none of it. Chromium is driven by the kit's driver (`packages/kit/tools/drive.ts`),
 * Firefox over WebDriver BiDi here, headless. Pictures land in `<out-dir>/<browser>/ui-<width>-<name>.png`.
 *
 * With `taps`, no pictures: ten times at 360 wide, a drag of the slider let go and a field tapped
 * straight after, each a little later than the last, and whether the field took the keyboard (a tap
 * that once did not, in Firefox).
 */
import { resolve } from "node:path";

import { type Checked, does, playShots, ready, type Step, type } from "./shots.ts";

const [outArg = "", only = "", mode = ""] = process.argv.slice(2);
if (outArg === "") throw new Error("Usage: bun apps/works/review/clock-shots.ts <out-dir> [chromium|firefox] [taps]");
const out = resolve(outArg);

// ---------- the plan ----------

const SAY: Step = ["eval", "clock.say()"];
/** A field pressed, which selects what it holds, and typed over. */
const typeIn = (field: number, text: string): Step[] => [
  ["tapAt", `clock.field(${field})`],
  ["wait", 80],
  ...type(text),
];
const dragTo = (from: number, ...to: number[]): Step[] => [
  ["downAt", `clock.at(${from})`],
  ...to.flatMap((p): Step[] => [
    ["wait", 30],
    ["moveAt", `clock.at(${p})`],
  ]),
  ["wait", 60],
];
/** Every clock at 100%, as the rules hold them: the four named pieces, then the five mills. */
const FULL = "clocks 1/1,1/1,1/1,1/1 five 1/1,1/1,1/1,1/1,1/1";

const WIDTHS = [
  [360, 800],
  [412, 915],
  [1440, 900],
  [1920, 1080],
] as const;

function planAt(w: number, h: number): Checked[] {
  const shot = (name: string): Step => ["shot", `ui-${w}-${name}`];
  // A phone's card is asked for by a finger, and is a sheet. At any width the piece's card names the clock on a button, pressed for the clock's own card.
  const touch = w < 660;
  const card = (name: string, label = name): Step[] => [
    // The mouse off the card first: resting on a button, it would show the button's tip.
    ["move", 2, 2],
    does(`clock.card("${name}", ${touch})`),
    ["wait", 250],
    shot(`${label}-card`),
    does("clock.open()"),
    ["wait", 250],
  ];
  /** Where a card stands: a phone's is a sheet; any other is beside what it is for, off it, and whole. */
  const stands = touch ? "sheet" : "in view, clear, whole";
  const marked: Step[] = [does(`clock.marked(${touch})`), ["wait", 250]];
  const stage = (to: Record<string, unknown>): Step[] => [does(`clock.stage(${JSON.stringify(to)})`), ["wait", 150]];
  return [
    ["size", w, h],
    ["wait", 400],
    // Each piece's own card, as it opens.
    ...stage({ slots: 6 }),
    ...card("mill"),
    [SAY, `100 | 50 | 50 ; 3 0 6 of 6 ; peg 100 ; pips free,free,free ; plain ; ${FULL}`],
    [["eval", "clock.named()"], "true"],
    [["eval", "clock.beside('mill')"], stands],
    shot("mill"),
    // Back is the piece's card again, and its button the clock's.
    [["eval", "clock.back()"], "Mill I"],
    [["eval", "clock.beside('mill')"], stands],
    does("clock.open()"),
    [["eval", "String(document.querySelectorAll('.k-info.pinned .clk').length)"], "1"],
    ...card("workshop"),
    [SAY, `100 | 20 | 40 | 20 | 20 ; 8 0 6 of 6 ; peg 100 ; pips free,free,free ; plain ; ${FULL}`],
    [["eval", "clock.beside('workshop')"], stands],
    shot("workshop"),
    ...card("boiler"),
    [SAY, `100 | 30 ; 30 0 6 of 6 ; peg 100 ; pips free,free,free ; plain ; ${FULL}`],
    shot("boiler"),
    ...card("gatherer"),
    [SAY, `100 | 40 ; 1 0 6 of 6 ; peg 100 ; pips free,free,free ; plain ; ${FULL}`],
    shot("gatherer"),
    // Five mills marked: their card, from the line's Clock button.
    ...marked,
    [["eval", "clock.line()"], "5 pieces, 100 Coins [Move Copy Remove Save Clock]"],
    [SAY, `100 | 250 | 250 ; 15 0 6 of 6 ; peg 100 ; pips free,shut,shut ; plain ; ${FULL}`],
    [["eval", "clock.beside('five')"], stands],
    shot("five"),
    // With 2 slots, 150% for all five is refused, in the rules' words.
    ...stage({ slots: 2 }),
    ...marked,
    ...typeIn(0, "150"),
    [SAY, `150! | 250 | 250 ; 15 5 2 of 2 ; peg 100 ; pips shut,shut,shut ; refused ; ${FULL}`],
    ["key", "Enter"],
    ["wait", 100],
    [["eval", "clock.line().split(' [')[0]"], "That uses 5 overclock slots. The yard has 2 free."],
    shot("five-refused"),
    ["key", "Escape"],
    [SAY, `100 | 250 | 250 ; 15 0 2 of 2 ; peg 100 ; pips shut,shut,shut ; plain ; ${FULL}`],
    [["eval", "String(clock.up())"], "true"],
    // The line over the dock keeps the refusal for 2.6 seconds: waited out, so the pictures after are of their own moment.
    ["wait", 2700],
    // Under 100% locked: the stretch is shut, and the row names what opens it.
    ...stage({ slots: 6, under: false }),
    ...card("mill", "under-locked"),
    [["eval", "clock.locked()"], "Under 100%A drawing board"],
    shot("under-locked"),
    // The row itself, the card's last, with the card scrolled to its end: whole, with no fade over it, and set as the rows over it are.
    [["eval", "clock.end()"], "whole, no fade"],
    // A phone's sheet is narrower than the side and the name together: there the name stands under, whole.
    [["eval", "clock.lockedRow()"], `alike, ends with the numbers, ${touch ? "name under" : "one line"}, name whole`],
    shot("under-locked-row"),
    ...dragTo(100, 60),
    [SAY, `100 | 50 | 50 ; 3 0 6 of 6 ; peg 100 ; pips free,free,free ; plain ; ${FULL}`],
    ["upAt", "clock.at(60)"],
    // A drag held: every number is the new clock's at once, and the yard is asked when it is let go.
    ...stage({ slots: 6 }),
    ...card("mill", "drag"),
    ...dragTo(100, 120, 137),
    [SAY, `137 | 68.5 | 68.5 ; 4.548 1 5 of 6 ; peg 137 ; pips used,free,free ; plain ; ${FULL}`],
    shot("drag"),
    ["upAt", "clock.at(137)"],
    ["wait", 150],
    [
      SAY,
      `137 | 68.5 | 68.5 ; 4.548 1 5 of 6 ; peg 137 ; pips used,free,free ; plain ; clocks 1/1,137/100,1/1,1/1 five 1/1,1/1,1/1,1/1,1/1`,
    ],
    // A sum typed where the planks are; while it is typed in the yard ticks on, and the field keeps what was typed.
    ...typeIn(2, "75/2"),
    ["wait", 1500],
    [
      [
        "eval",
        "String(document.activeElement === document.querySelectorAll('.clk-field')[2]) + ' ' + document.activeElement.value",
      ],
      "true 75/2",
    ],
    [
      SAY,
      `75 | 37.5 | 75/2 ; 2.05 0 6 of 6 ; peg 75 ; pips free,free,free ; plain ; clocks 1/1,137/100,1/1,1/1 five 1/1,1/1,1/1,1/1,1/1`,
    ],
    shot("sum"),
    ["key", "Enter"],
    ["wait", 150],
    [
      SAY,
      `75 | 37.5 | 37.5 ; 2.05 0 6 of 6 ; peg 75 ; pips free,free,free ; plain ; clocks 1/1,3/4,1/1,1/1 five 1/1,1/1,1/1,1/1,1/1`,
    ],
    // Undo undoes it, as any command.
    ["key", "Escape"],
    does("works.pick(null)"),
    // Copies keep the clock: Another, and a copy set down.
    does("clock.card('mill')"),
    [["eval", "clock.set('mill', 3, 2)"], "3/2"],
    [["eval", "clock.another()"], "stood at 3/2"],
    [["eval", "clock.pasted()"], "stood at 3/2"],
    ...card("mill", "copies"),
    [
      SAY,
      `150 | 75 | 75 ; 5.127 1 3 of 6 ; peg 150 ; pips used,free,free ; plain ; clocks 1/1,3/2,1/1,1/1 five 1/1,1/1,1/1,1/1,1/1`,
    ],
    shot("copies"),
    // Match. A mill asking 50 a minute of a gatherer that gathers 40 waits a fifth of its ticks: one press sets it to 80%.
    ...stage({ slots: 6 }),
    does("clock.run(300)"),
    ...card("mill", "match-starved"),
    does("clock.run(60)"),
    [["eval", "clock.match()"], "Match on"],
    [["eval", "clock.fields()"], "100 | 50 | 50"],
    shot("match-starved-before"),
    ["tapAt", "clock.middle('#clock-match')"],
    ["wait", 200],
    [["eval", "clock.fields() + ' ; ' + clock.clocks()"], "80 | 40 | 40 ; 1/1,4/5,1/1,1/1,1/1"],
    [["eval", "clock.match()"], "Match off: Still counting what arrives and what is taken"],
    shot("match-starved-after"),
    // A minute on it has not waited once: nothing to set, and pressed, it says so on the line.
    does("clock.run(620)"),
    [["eval", "clock.match()"], "Match off: It did not wait in the last minute"],
    ["tapAt", "clock.middle('#clock-match')"],
    ["wait", 150],
    [["eval", "clock.line().split(' [')[0]"], "It did not wait in the last minute."],
    // The line keeps what it said for 2.6 seconds: waited out, so the pictures after are of their own moment.
    ["wait", 2700],
    // One press is one Undo.
    [["eval", "clock.undo()"], "1/1,1/1,1/1,1/1,1/1"],
    // A gatherer whose mill takes 25 a minute of its 40 stands with its thing in hand: one press sets it to 62.5%.
    [["eval", "clock.set('mill', 1, 2)"], "1/2"],
    does("clock.run(300)"),
    ...card("gatherer", "match-blocked"),
    does("clock.run(100)"),
    [["eval", "clock.match()"], "Match on"],
    [["eval", "clock.fields()"], "100 | 40"],
    shot("match-blocked-before"),
    ["tapAt", "clock.middle('#clock-match')"],
    ["wait", 200],
    [["eval", "clock.fields() + ' ; ' + clock.clocks()"], "62.5 | 25 ; 5/8,1/2,1/1,1/1,1/1"],
    shot("match-blocked-after"),
    // An area: each piece that waited to what it did, the rest left, in one command and so one Undo.
    ...stage({ slots: 6 }),
    does("clock.run(300)"),
    does(`clock.area(6, 6, 8, 14, ${touch})`),
    ["wait", 250],
    does("clock.run(100)"),
    [["eval", "clock.match()"], "Match on"],
    ["tapAt", "clock.middle('#clock-match')"],
    ["wait", 200],
    [["eval", "clock.clocks()"], "1/1,4/5,1/1,1/1,3/4"],
    shot("match-area-after"),
    [["eval", "clock.undo()"], "1/1,1/1,1/1,1/1,1/1"],
    // Five mills with nothing to saw: nothing arrived and nothing was taken.
    ...marked,
    does("clock.run(620)"),
    [["eval", "clock.match()"], "Match off: Nothing arrived and nothing was taken in the last minute"],
    // A field entered and not typed in since says the clock an Undo put back, not what was typed before it.
    ...stage({ slots: 6 }),
    ...card("mill", "undone"),
    ...typeIn(0, "75"),
    ["key", "Enter"],
    ["wait", 150],
    [["eval", "clock.clocks()"], "1/1,3/4,1/1,1/1,1/1"],
    [["eval", "clock.undo()"], "1/1,1/1,1/1,1/1,1/1"],
    [["eval", "document.getElementById('clock-percent').value"], "100"],
    ["key", "Escape"],
    // The yard as every player's is today: no section on a card, and no Clock on the line.
    ...stage({ dark: true }),
    ...card("mill", "dark-mill"),
    [["eval", "String(document.querySelector('.clk') === null) + ' ' + String(clock.up())"], "true true"],
    shot("dark-mill"),
    ...marked,
    [["eval", "clock.line() + ' ' + String(clock.up())"], "5 pieces, 100 Coins [Move Copy Remove Save] false"],
    does("works.pick(null)"),
  ];
}

/** The page's handles are there once its yard is drawn: waited for, 20 seconds at most. */
const READY = ready("clock");
/** Ten times on a phone: the slider dragged and let go, and the planks' field tapped so many milliseconds after; what has the keyboard then. */
function tapsPlan(): Checked[] {
  const focused =
    "(() => { const a = document.activeElement; return a === document.querySelectorAll('.clk-field')[2] ? 'the field' : (a?.tagName ?? 'nothing') + '.' + (a?.className ?? ''); })()";
  return [
    ["size", 360, 800],
    ["wait", 400],
    ...Array.from({ length: 10 }, (_, k): Checked[] => [
      does("clock.stage({ slots: 6 })"),
      ["wait", 150],
      ["move", 2, 2],
      does('clock.card("mill", true)'),
      ["wait", 250],
      does("clock.open()"),
      ["wait", 250],
      ...dragTo(100, 120, 137),
      ["upAt", "clock.at(137)"],
      ["wait", 20 * k],
      ["tapAt", "clock.field(2)"],
      ["wait", 80],
      [["eval", focused], "the field"],
    ]).flat(),
  ];
}

const plan: Checked[] = [READY, ...(mode === "taps" ? tapsPlan() : WIDTHS.flatMap(([w, h]) => planAt(w, h)))];

process.exit((await playShots("clock", out, only, plan)) ? 1 : 0);
