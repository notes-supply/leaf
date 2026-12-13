/**
 * Pictures of designs and the Factory (the rules' box), with what the page says checked at each step,
 * in Chromium and in Firefox:
 *
 *     bun apps/works/review/factory-shots.ts <out-dir> [chromium|firefox] [sheet]
 *
 * With `sheet`, the Factory's picture alone (`sheets.ts`, `?sheet=factory`): at 48, 16 and 8 pixels a
 * tile, at work, waiting and without power, and in a row of twenty. Else the page (`review/factory.ts`,
 * lit with `?designs`) at 360, 412, 1440 and 1920 pixels wide: a block marked and saved as a design;
 * the designs listed, one with Factories standing; a Factory in hand with its ports showing, and set
 * down; its card, its Clock, and the cards of one that makes two things and one without power; the
 * row standing in the yard; the cat's answer; a design waiting for its measure and one rounded down;
 * and a save the rules refuse, said over the piece they name. Pictures land in `<out-dir>/<browser>/`.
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
    ["wait", 300],
    // Saved, it waits for its measure (this page has no Leaf); measured, it is ready; one that runs unevenly says so.
    says("factory.says().split(' || ')[1]", "Design 3 ; It cannot be measured without Leaf."),
    shot("measuring"),
    does("factory.measure()"),
    does("factory.uneven()"),
    says(
      "factory.says()",
      "Designs: 3 of 64 kept || Gears, 30 a minute, design 3 ; MakesGear30 /min ; TakesBrick30 /minIngot30 /min ; Block3 by 2Draws4 ; Rounded down by 1 an hour: it runs unevenly. ; Place43 / ForgetForget? || Coils and bulbs, 540 a minute each ; MakesCoil540 /minBulb540 /min ; TakesIngot540 /minGlass540 /minWire1,620 /min ; Block5 by 9Draws144 ; 1 Factory stands: take it up first. ; Place7,900 / ForgetForget? (off) || Gears, 30 a minute, design 1 ; MakesGear30 /min ; TakesBrick30 /minIngot30 /min ; Block3 by 2Draws4 ; 4 Factories stand: take them up first. ; Place43 / ForgetForget? (off)",
    ),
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
    says(
      "factory.reads()",
      "Factory ; No power here. Place a pylon near it. ; Draws4 ; MakesGear30 /minTakesBrick30 /minIngot30 /min ; Clock 100% / Rotate / Another / Move / Remove+43",
    ),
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
    says(
      "factory.reads()",
      "Factory ; Coils and bulbs, 540 a minute each. ; Draws144 ; HoldsIngot×NGlass×NWire×NMakesCoil540 /minBulb540 /minTakesIngot540 /minGlass540 /minWire1,620 /min ; Clock 100% / Rotate / Another / Move / Remove+7,900",
    ),
    shot("card-two"),
    does(`factory.card("dark", ${touch})`),
    ["wait", 300],
    says(
      "factory.reads()",
      "Factory ; No power here. Place a pylon near it. ; Draws4 ; MakesGear30 /minTakesBrick30 /minIngot30 /min ; Clock 100% / Rotate / Another / Move / Remove+43",
    ),
    shot("card-dark"),
    // The row standing in the yard.
    does("factory.rest()"),
    does("works.look(20, 21)"),
    does("factory.run(20)"),
    ["wait", 300],
    shot("row"),
    // The cat's question.
    says(
      "factory.cat()",
      "FikaHow do I make a Factory from my own machines?Take Select, mark a block of your yard that runs by itself, and press Save as a design.It is measured once: up to 32 by 24 tiles, 9 things in and 3 out.Designs lists them. Place puts one down as a Factory, 3 by 3 tiles, at the price of its pieces.Show meBackNever mind",
    ),
    shot("cat"),
    does("works.close()"),
    // Forget on a design with Factories standing says how many, and forgets nothing.
    does("factory.list()"),
    ["wait", 300],
    ...press("factory.button('Forget', 1)"),
    says("factory.said()", "4 Factories stand: take them up first."),
    // The refusal leaves the line.
    ["wait", 2800],
    // A piece the rules will not keep in a design: they say why on the line, and over the piece.
    ["move", 2, 2],
    says(
      "factory.unsavable().split(' / ').includes('Save as a design') ? 'offers Save as a design' : 'does not'",
      "offers Save as a design",
    ),
    ...press("factory.button('Save as a design')"),
    says("factory.said()", "A design cannot hold a Factory."),
    says("factory.pointed()", "A design cannot hold a Factory. @ 14, 20"),
    ["wait", 300],
    shot("refused"),
    ["wait", 2800],
    does("factory.rest()"),
    ["wait", 300],
  ];
}

const plan: Checked[] = what === "sheet" ? SHEET : [ready("factory"), ...WIDTHS.flatMap(([w, h]) => planAt(w, h))];
const page = what === "sheet" ? "sheet-page" : "factory";
const query = what === "sheet" ? "?sheet=factory" : "?designs";
process.exit((await playShots(page, resolve(outArg), only, plan, query)) ? 1 : 0);
