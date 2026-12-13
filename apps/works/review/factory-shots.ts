/**
 * Pictures of designs and the Factory (the rules' box), with what the page says checked at each step,
 * in Chromium and in Firefox:
 *
 *     bun apps/works/review/factory-shots.ts <out-dir> [chromium|firefox] [sheet|halls]
 *
 * With `halls`, the four Factory interiors at the commissions that open them.
 *
 * With `sheet`, the Factory's picture alone (`sheets.ts`, `?sheet=factory`): at 48, 16 and 8 pixels a
 * tile, at work, waiting and without power, and in a row of twenty. Else the page (`review/factory.ts`,
 * lit with `?designs`) at 360, 412, 1440 and 1920 pixels wide: a block marked and saved as a design;
 * the designs listed, one with Factories standing; a Factory in hand with its ports showing, and set
 * down; its card, its Clock, and the cards of one that makes two things and one without power; the
 * row standing in the yard; the cat's answer; and the designs' other two states, a save the rules
 * refused and a design not yet measured. Pictures land in `<out-dir>/<browser>/`.
 */
import { resolve } from "node:path";

import { type Checked, does, playShots, ready, type Step } from "./shots.ts";

const [outArg = "", only = "", what = ""] = process.argv.slice(2);
if (outArg === "")
  throw new Error("Usage: bun apps/works/review/factory-shots.ts <out-dir> [chromium|firefox] [sheet]");

const SHEET: Checked[] = [
  ["size", 1120, 780],
  ["wait", 1500],
  [["eval", "document.body.dataset.sheet ?? 'no sheet'"], "1100x760"],
  ["shot", "factory-sheet"],
];

const WIDTHS = [
  [360, 800],
  [412, 915],
  [1440, 900],
  [1920, 1080],
] as const;

const says = (js: string, want: string): Checked => [["eval", js], want];
/** The designs' card with a save refused and a design not yet measured: its head and its first two rows. */
const REFUSED =
  "Designs: 3 of 64 kept || Not saved ; A design cannot hold a Crate. ; Put away || Design 3 ; It cannot be measured without Leaf.";
const press = (at: string): Step[] => [
  ["tapAt", at],
  ["wait", 200],
];

function planAt(w: number, h: number): Checked[] {
  const shot = (name: string): Step => ["shot", `ui-${w}-${name}`];
  const touch = w < 660;
  return [
    ["size", w, h],
    ["wait", 400],
    does("factory.rest()"),
    says("factory.stands()", "working, working, waiting, working, unpowered"),
    // A block marked with Select: the line offers Save as a design.
    ["move", 2, 2],
    says(
      "factory.mark().split(' / ').includes('Save as a design') ? 'offers Save as a design' : 'does not'",
      "offers Save as a design",
    ),
    shot("marked"),
    ...press("factory.button('Save as a design')"),
    does("factory.measure()"),
    ["wait", 300],
    says("document.querySelectorAll('.dsg[data-design]').length.toString()", "3"),
    says("factory.says().includes('Step inside') ? 'can visit' : 'missing'", "can visit"),
    shot("designs"),
    // Place: a Factory of the newest design in hand, aimed, its ports showing; then set down.
    ...press("factory.button('Place', 0)"),
    says(`factory.aim(${touch})`, "build 3"),
    ["wait", 300],
    shot("in-hand"),
    says("factory.put()", "placed ; design 3"),
    does("factory.run(30)"),
    // Its card, and its Clock, which goes down only.
    ["move", 2, 2],
    does(`factory.card("new", ${touch})`),
    ["wait", 300],
    says("factory.reads().includes('Step inside') ? 'can visit' : 'missing'", "can visit"),
    shot("card"),
    says("factory.clock()", "to 100 ; no slots ; marks 50, 100"),
    // Its scale ends at 100: the rail's far end is 100%, and its middle 50%, by a real press.
    ...press("factory.rail(1)"),
    says("factory.clocked()", "100%"),
    ...press("factory.rail(0.5)"),
    says("factory.clocked()", "50%"),
    ["wait", 200],
    shot("clock"),
    // One that makes two things, and one without power.
    does(`factory.card("coils", ${touch})`),
    ["wait", 300],
    says("factory.reads().includes('Step inside') ? 'can visit' : 'missing'", "can visit"),
    shot("card-two"),
    does(`factory.card("dark", ${touch})`),
    ["wait", 300],
    says("factory.reads().includes('Step inside') ? 'can visit' : 'missing'", "can visit"),
    shot("card-dark"),
    // The row standing in the yard.
    does("factory.rest()"),
    does("works.look(20, 21)"),
    does("factory.run(20)"),
    ["wait", 300],
    shot("row"),
    // The cat's question.
    says("factory.cat().includes('Step inside') ? 'explains the workshop' : 'missing'", "explains the workshop"),
    shot("cat"),
    does("works.close()"),
    // Forget on a design with Factories standing says how many, and forgets nothing.
    does("factory.list()"),
    ["wait", 300],
    ...press("factory.button('Forget', 1)"),
    says("factory.said()", "4 Factories stand: take them up first."),
    // The refusal leaves the line.
    ["wait", 2800],
    // A block the rules will not save: their reason stays on a row of its own. And a design not yet measured.
    ["move", 2, 2],
    does("factory.rest()"),
    says(
      "factory.unsavable().split(' / ').includes('Save as a design') ? 'offers Save as a design' : 'does not'",
      "offers Save as a design",
    ),
    ...press("factory.button('Save as a design')"),
    does("factory.unmeasured()"),
    ["wait", 300],
    says("factory.says().split(' || ').slice(0, 3).join(' || ')", REFUSED),
    shot("states"),
    ...press("factory.button('Put away')"),
    says("factory.says().split(' || ')[1]", "Design 3 ; It cannot be measured without Leaf."),
    ["wait", 2800],
    does("factory.rest()"),
    ["wait", 300],
  ];
}

function hallAt(tier: number, w: number, h: number, dark = false): Checked[] {
  const design = dark ? "dark" : tier < 9 ? "gears" : "coils";
  return [
    ["size", w, h],
    ["wait", 300],
    does(`factory.tier(${tier})`),
    does(`factory.card("${design}",${w < 660})`),
    ...press("factory.button('Step inside')"),
    ["wait", 1350],
    says(
      "String(!!document.querySelector('.workshop canvas') && document.querySelector('.ws-hint')?.innerText.startsWith('Outside'))",
      "true",
    ),
    ["shot", `hall-${dark ? "dark" : tier}-${w}`],
    does("document.querySelector('.ws-head button').click()"),
  ];
}
const plan: Checked[] =
  what === "sheet"
    ? SHEET
    : what === "halls"
      ? [
          ready("factory"),
          ...[7, 8, 9, 10].flatMap((tier) => hallAt(tier, 1440, 900).concat(hallAt(tier, 360, 800))),
          ...hallAt(7, 1440, 900, true),
        ]
      : [ready("factory"), ...WIDTHS.flatMap(([w, h]) => planAt(w, h))];
const page = what === "sheet" ? "sheet-page" : "factory";
const query = what === "sheet" ? "?sheet=factory" : "?designs";
process.exit((await playShots(page, resolve(outArg), only, plan, query)) ? 1 : 0);
