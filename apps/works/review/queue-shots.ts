/**
 * Pictures of the line of clearings on the page's own cards (`review/queue.ts`: the game's land, a
 * yard that owns the first ring), with what they show checked at each step, in Chromium and in Firefox:
 *
 *     bun apps/works/review/queue-shots.ts <out-dir> [chromium|firefox]
 *
 * It builds the page, serves it on this machine (`shots.ts`), and plays one plan at 360, 412, 1440
 * and 1920 pixels wide: a line of three, one waiting on another, on a lined-up plot's card, on the
 * card of the plot that waits, and in Orders with its total; a plot moved later and sooner, taken out
 * and lined up again from its card; the first handed over by the queue with no Coins to buy it; the
 * Coins come and the page buys it; lining up locked; and the cat's answer. Pictures land in
 * `<out-dir>/<browser>/ui-<width>-<name>.png`.
 */
import { resolve } from "node:path";

import { type Checked, does, playShots, ready, type Step } from "./shots.ts";

const [outArg = "", only = ""] = process.argv.slice(2);
if (outArg === "") throw new Error("Usage: bun apps/works/review/queue-shots.ts <out-dir> [chromium|firefox]");

const WIDTHS = [
  [360, 800],
  [412, 915],
  [1440, 900],
  [1920, 1080],
] as const;

const says = (js: string, want: string): Checked => [["eval", js], want];
const press = (at: string): Step[] => [
  ["tapAt", at],
  ["wait", 150],
];

function planAt(w: number, h: number): Checked[] {
  const shot = (name: string): Step => ["shot", `ui-${w}-${name}`];
  const touch = w < 660;
  const plot = (which: string, name: string): Checked[] => [
    ["move", 2, 2],
    says(`queue.plot("${which}", ${touch})`, name),
    ["wait", 300],
  ];
  const three =
    "Clearing The Old Workings ; Lined up to clearTotal 332,000 ; The Old Workings / 35,000 / Being cleared.";
  return [
    ["size", w, h],
    ["wait", 400],
    says("queue.stage({ coins: 0 })", "The Old Workings, The Flats, Skyfall Edge"),
    // A lined-up plot's card, and the card of the plot that waits on another.
    ...plot("flats", "The Flats"),
    says(
      "queue.card()",
      "The Flats ; Lined up 1 of 2 ; Clear it: 450 raid kits and 225 beacons, delivered to the depot. Then it can be bought. | It costs 70,000 Coins. | Buying it makes the rest of your land 1% dearer. | You need 70,000 Coins more. ; In the ground ; Take out of the line",
    ),
    shot("plot-lined"),
    ...plot("behind", "Skyfall Edge"),
    says(
      "queue.card()",
      "Skyfall Edge ; Lined up 2 of 2 ; Clear it: 1,800 spyglasses and 675 orreries, delivered to the depot. Then it can be bought. | Waits until you buy the plot before it. | It costs 223,000 Coins. | Buying it makes the rest of your land 4% dearer. ; In the ground ; Take out of the line",
    ),
    shot("plot-waits"),
    // Orders: the plot being cleared, and the line under it with its total.
    does("queue.orders()"),
    ["wait", 300],
    says(
      "queue.says()",
      `${three} ; 1. The Flats / 70,000 / 450 raid kits and 225 beacons [Sooner off] ; 2. Skyfall Edge / 223,000 / 1,800 spyglasses and 675 orreries / Waits until you buy the plot before it. [Later off] ; nothing bought`,
    ),
    shot("orders"),
    // Moved later and sooner (the total is of the order they are bought in); taken out; lined up again from its card.
    ...press("queue.button('Later', 0)"),
    says(
      "queue.says()",
      "Clearing The Old Workings ; Lined up to clearTotal 333,000 ; The Old Workings / 35,000 / Being cleared. ; 1. Skyfall Edge / 223,000 / 1,800 spyglasses and 675 orreries / Waits until you buy the plot before it. [Sooner off] ; 2. The Flats / 70,000 / 450 raid kits and 225 beacons [Later off] ; nothing bought",
    ),
    ...press("queue.button('Sooner', 1)"),
    says(
      "queue.says()",
      `${three} ; 1. The Flats / 70,000 / 450 raid kits and 225 beacons [Sooner off] ; 2. Skyfall Edge / 223,000 / 1,800 spyglasses and 675 orreries / Waits until you buy the plot before it. [Later off] ; nothing bought`,
    ),
    ...press("queue.button('Take out', 1)"),
    says(
      "queue.says()",
      "Clearing The Old Workings ; Lined up to clearTotal 105,000 ; The Old Workings / 35,000 / Being cleared. ; 1. The Flats / 70,000 / 450 raid kits and 225 beacons [Sooner,Later off] ; nothing bought",
    ),
    ...plot("behind", "Skyfall Edge"),
    says(
      "queue.card()",
      "Skyfall Edge ; no chip ; Skyfall Edge does not touch the yard's land yet. | Clear it: 1,800 spyglasses and 675 orreries, delivered to the depot. Then it can be bought. | It costs 223,000 Coins. | Buying it makes the rest of your land 4% dearer. ; In the ground ; Line it up",
    ),
    shot("plot-line-it-up"),
    ...press("queue.button('Line it up')"),
    says(
      "queue.card()",
      "Skyfall Edge ; Lined up 2 of 2 ; Clear it: 1,800 spyglasses and 675 orreries, delivered to the depot. Then it can be bought. | Waits until you buy the plot before it. | It costs 223,000 Coins. | Buying it makes the rest of your land 4% dearer. ; In the ground ; Take out of the line",
    ),
    // The queue hands the first over while the purse is empty: cleared, and waiting for Coins.
    does("queue.orders()"),
    does("queue.fill()"),
    says(
      "queue.run(2, 2)",
      "owns the workings: false ; to buy: The Old Workings ; clearing: The Flats ; lined up: Skyfall Edge",
    ),
    ["wait", 200],
    does("queue.orders()"),
    says(
      "queue.says()",
      "Clearing The Flats ; Lined up to clearTotal 332,000 ; The Old Workings / 35,000 / Cleared. You need 35,000 Coins more to buy it. ; The Flats / 70,000 / Being cleared. ; 1. Skyfall Edge / 223,000 / 1,800 spyglasses and 675 orreries / Waits until you buy the plot before it. [Sooner,Later off] ; nothing bought",
    ),
    shot("cleared-short"),
    // The Coins come: the page buys it, and says so; the plot behind it waits no more.
    does("queue.coins(1000000)"),
    says("queue.run(1, 3)", "owns the workings: true ; to buy: none ; clearing: The Flats ; lined up: Skyfall Edge"),
    ["wait", 300],
    does("queue.orders()"),
    says(
      "queue.says()",
      "Clearing The Flats ; Lined up to clearTotal 297,000 ; The Flats / 70,000 / Being cleared. ; 1. Skyfall Edge / 225,000 / 1,800 spyglasses and 675 orreries [Sooner,Later off] ; bought: The Old Workings35,000",
    ),
    shot("bought"),
    // Locked: the card names what lining up needs.
    says("queue.stage({ clerk: false })", "The Old Workings"),
    ...plot("flats", "The Flats"),
    says(
      "queue.card()",
      "The Flats ; no chip ; Clear it: 450 raid kits and 225 beacons, delivered to the depot. Then it can be bought. | It costs 70,000 Coins. | Buying it makes the rest of your land 1% dearer. | You need 70,000 Coins more. ; Lining up needs | In the ground ; Clear it (off)",
    ),
    shot("locked"),
    // The cat's question.
    says("queue.stage({ coins: 0 })", "The Old Workings, The Flats, Skyfall Edge"),
    ["wait", 400],
    says(
      "queue.cat()",
      "FikaHow do I clear several plots while I am away?Start one plot's clearing, then open another plot's card and press Line it up.Each is handed over once it has all it wants and the next begins, while you are away. 8 can wait in line.A cleared plot is bought when you are next here, at its price then. Orders shows the line and its total.Show meBackNever mind",
    ),
    shot("cat"),
    does("works.close()"),
  ];
}

const plan: Checked[] = [ready("queue"), ...WIDTHS.flatMap(([w, h]) => planAt(w, h))];
process.exit((await playShots("queue", resolve(outArg), only, plan)) ? 1 : 0);
