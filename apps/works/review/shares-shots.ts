/**
 * Pictures of a splitter's shares on the page's own cards (`review/shares.ts`: a small yard of the
 * page's own, a full line split ahead and left), with what they show checked at each step, in
 * Chromium and in Firefox:
 *
 *     bun apps/works/review/shares-shots.ts <out-dir> [chromium|firefox]
 *
 * It builds the page, serves it on this machine (`shots.ts`), and plays one plan at 360, 412, 1440
 * and 1920 pixels wide: the splitter's card sending in turn, and the shares' own card pressed for
 * from it; a share stepped to 1 and 5, one typed, one refused; a blocked way told to hold the line; a
 * minute of the yard, and what the splitter dealt each way in it; the yard with both runs of belt and
 * what rides each; back to turns in one press; a way shut; shares locked; and the cat's answer, shown.
 * Pictures land in `<out-dir>/<browser>/ui-<width>-<name>.png`.
 */
import { resolve } from "node:path";

import { type Checked, does, playShots, ready, type Step, type } from "./shots.ts";

const [outArg = "", only = ""] = process.argv.slice(2);
if (outArg === "") throw new Error("Usage: bun apps/works/review/shares-shots.ts <out-dir> [chromium|firefox]");

const WIDTHS = [
  [360, 800],
  [412, 915],
  [1440, 900],
  [1920, 1080],
] as const;

const says = (js: string, want: string): Checked => [["eval", js], want];
const press = (at: string): Step[] => [
  ["tapAt", at],
  ["wait", 100],
];

function planAt(w: number, h: number): Checked[] {
  const shot = (name: string): Step => ["shot", `ui-${w}-${name}`];
  // A phone's card is asked for by a finger, and is a sheet.
  const touch = w < 660;
  const sheet = touch ? " ; sheet" : "";
  const card: Step[] = [
    // The mouse off the card first: resting on a button, it would show the button's tip.
    ["move", 2, 2],
    does(`shares.card(${touch})`),
    ["wait", 250],
  ];
  const open: Step[] = [...card, does("shares.open()"), ["wait", 250]];
  const held = "Pass it on";
  return [
    ["size", w, h],
    ["wait", 400],
    // In turn: the ways as they were, and a Shares button.
    says("shares.stage()", "in turn"),
    ...card,
    says("shares.ways()", `East: Open / North: Open / South: No belt ; Shares${sheet}`),
    shot("turns-card"),
    does("shares.open()"),
    ["wait", 250],
    says(
      "shares.say()",
      `1 of 2 75/min | 1 of 2 75/min | 0 of 2 No belt -off ; all send ; in turn ; ${held} ; in turn`,
    ),
    shot("turns"),
    // The switch pressed where it stands, and a field's own number entered again, change nothing: it sends in turn still.
    ...press("shares.middle('.shr-blocked > .k-btn:last-child')"),
    ...press("shares.field(0)"),
    ...type("1"),
    ["key", "Enter"],
    ["wait", 100],
    says(
      "shares.say()",
      `1 of 2 75/min | 1 of 2 75/min | 0 of 2 No belt -off ; all send ; in turn ; ${held} ; in turn`,
    ),
    // Left stepped up twice, 3 typed over it and not entered, and stepped twice more from that: 1 and 5, each step a command.
    ...[1, 2].flatMap(() => press("shares.more(1)")),
    ...press("shares.field(1)"),
    ...type("3"),
    ...[1, 2].flatMap(() => press("shares.more(1)")),
    ["key", "Escape"],
    ["wait", 100],
    says(
      "shares.say()",
      `1 of 6 25/min | 5 of 6 125/min | 0 of 6 No belt -off ; all send ; In turn ; ${held} ; 1,5,0 passes`,
    ),
    says("shares.whole()", "whole"),
    shot("one-five"),
    // A share typed: the rows say what it would make of them as it is typed, and Enter sends it.
    ...press("shares.field(0)"),
    ...type("2"),
    says(
      "shares.say()",
      `2 of 7 43/min | 5 of 7 107/min | 0 of 7 No belt -off ; all send ; In turn ; ${held} ; 1,5,0 passes`,
    ),
    ["key", "Enter"],
    ["wait", 100],
    says(
      "shares.say()",
      `2 of 7 43/min | 5 of 7 107/min | 0 of 7 No belt -off ; all send ; In turn ; ${held} ; 2,5,0 passes`,
    ),
    // A share past 12 is refused where it is typed, and Escape drops it with the card still up.
    ...press("shares.field(1)"),
    ...type("13"),
    says(
      "shares.say()",
      `2 of 7 43/min | 13! of 7 107/min | 0 of 7 No belt -off ; all send ; In turn ; ${held} ; 2,5,0 passes`,
    ),
    shot("refused"),
    ["key", "Escape"],
    ["wait", 100],
    says(
      "String(shares.up()) + ' ; ' + shares.say()",
      `true ; 2 of 7 43/min | 5 of 7 107/min | 0 of 7 No belt -off ; all send ; In turn ; ${held} ; 2,5,0 passes`,
    ),
    // A step down, and a blocked way told to hold the line.
    ...press("shares.less(0)"),
    ...press("shares.middle('.shr-blocked > .k-btn')"),
    says(
      "shares.say()",
      "1 of 6 25/min | 5 of 6 125/min | 0 of 6 No belt -off ; all send ; In turn ; Hold the line ; 1,5,0 holds",
    ),
    says("shares.smallest()", touch ? "40x40" : w < 1900 ? "28x32" : "42x48"),
    shot("holds"),
    // Two minutes of the yard: what the splitter dealt each way in the second, and what rides the twelve tiles of each run.
    does("shares.run(600)"),
    says("shares.minute()", "dealt 25,125,0"),
    does(`shares.see(${touch ? 1 : 0})`),
    ["wait", 300],
    says("shares.riding()", "2 ahead, 10 left, to one"),
    shot("yard"),
    does(`shares.see(${touch ? -1 : 0})`),
    ...card,
    says("shares.ways()", `East: 1 of 6 / North: 5 of 6 / South: No belt ; Shares 1:5:0${sheet}`),
    shot("set-card"),
    // Back to turns in one press.
    ...open,
    ...press("shares.middle('.shr-turns')"),
    says(
      "shares.say()",
      `1 of 2 75/min | 1 of 2 75/min | 0 of 2 No belt -off ; all send ; in turn ; ${held} ; in turn`,
    ),
    // A way shut has no share to set: its row says so.
    says("shares.stage({ each: [1, 5, 0], shut: 2 })", "1,5,0 passes"),
    ...open,
    says("shares.say()", `1 of 6 25/min | 5 of 6 125/min ; Shut ; In turn ; ${held} ; 1,5,0 passes`),
    shot("shut"),
    // Locked: no button, and what opens shares named under the ways.
    says("shares.stage({ locked: true })", "in turn"),
    ...card,
    says(
      "shares.ways()",
      `East: Open / North: Open / South: No belt ; no button, SharesFlags for the splitters${sheet}`,
    ),
    shot("locked-card"),
    // The cat's question, and Show me.
    says("shares.stage({ each: [1, 5, 0] })", "1,5,0 passes"),
    // The card put away a moment ago is gone before Show me asks whether it is up.
    ["wait", 400],
    says(
      "shares.cat()",
      "FikaHow do I send a share of a line each way?Click a splitter and press Shares on its card. Each way that sends takes a whole number, 0 to 12.For example, set East to 1 and North to 5 to send 1 in 6 east and the rest north.A way that cannot take its thing passes it on or holds the line: the switch under the shares sets which.Show meBackNever mind",
    ),
    shot("cat"),
    says("shares.show()", "Splitter I, Shares there"),
    ["wait", 300],
    shot("cat-shows"),
    does("works.close()"),
    // The cat's light lasts 2.4 seconds: it is out before the next width's pictures.
    ["wait", 2500],
  ];
}

const plan: Checked[] = [ready("shares"), ...WIDTHS.flatMap(([w, h]) => planAt(w, h))];
process.exit((await playShots("shares", resolve(outArg), only, plan)) ? 1 : 0);
