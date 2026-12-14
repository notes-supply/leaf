import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

import { QUIET_MS } from "../src/repeat.ts";

const kit = resolve(import.meta.dir, "..");
const temp = process.env["TMPDIR"] ?? join(homedir(), ".cache");
mkdirSync(temp, { recursive: true });
const out = process.argv[2] ?? join(temp, "kit-tips");
const site = mkdtempSync(join(temp, "kit-tips-site-"));

type Step = readonly unknown[];
const SAY: Step = ["eval", "tips.say()"];
const finger = (part: "down" | "up", selector: string): Step => [
  "finger",
  part,
  `tips.at(${JSON.stringify(selector)})`,
];
const tapFinger = (selector: string): Step[] => [
  finger("down", selector),
  ["wait", 60],
  finger("up", selector),
  ["wait", 200],
];

const plan: (Step | [Step, string])[] = [
  ["size", 1280, 760],
  ["wait", 400],
  ["key", "Tab"],
  [SAY, "passing Purse focus=plain pressed=0 clear=yes"],
  ["key", "Enter"],
  [SAY, "pinned Purse focus=card pressed=0 clear=yes"],
  ["key", "Escape"],
  [SAY, "none focus=plain pressed=0 clear=-"],
  ["key", "Tab"],
  [SAY, "passing Reroll focus=act pressed=0 clear=yes"],
  ["key", "Enter"],
  [SAY, "passing Reroll focus=act pressed=1 clear=yes"],
  ["key", "Tab"],
  [SAY, "passing Amber focus=gem pressed=1 clear=yes"],
  ["shot", "key-card"],
  ["key", "Enter"],
  ["key", "Tab"],
  ["key", "Tab"],
  ["key", "Enter"],
  [SAY, "pinned Attack 15 back focus=card pressed=1 clear=yes"],
  ["shot", "key-followed"],
  ["key", "Escape"],
  [SAY, "none focus=gem pressed=1 clear=-"],
  ["moveAt", "tips.at('#gem')"],
  ["wait", 60],
  [SAY, "glance Amber focus=gem pressed=1 clear=yes"],
  ["shot", "mouse-glance"],
  ["wait", 400],
  [SAY, "passing Amber focus=gem pressed=1 clear=yes"],
  ["shot", "mouse-card"],
  ["move", 640, 700],
  ["wait", 100],
  [SAY, "none focus=gem pressed=1 clear=-"],
  ...["tl", "tr", "bl", "br"].flatMap((c): (Step | [Step, string])[] => [
    ["moveAt", `tips.at('#${c}')`],
    ["wait", 80],
    [SAY, `passing Corner ${c} focus=gem pressed=1 clear=yes`],
  ]),
  ["moveAt", "tips.at('#retipped')"],
  ["wait", 80],
  [SAY, "passing New focus=gem pressed=1 clear=yes"],
  [["eval", "tips.attr('#retipped', 'aria-label')"], "New Retip me"],
  ["moveAt", "tips.at('#helped')"],
  ["wait", 80],
  [["eval", "tips.attr('#helped', 'aria-describedby')"], "help k-tip"],
  ["move", 640, 700],
  ["wait", 100],
  [["eval", "tips.attr('#helped', 'aria-describedby')"], "help"],
  ["click", "#inner"],
  ["wait", 100],
  [SAY, "pinned Attack 15 focus=inner pressed=1 clear=yes"],
  ["key", "Escape"],
  [
    "tapAt",
    "(() => { const r = document.querySelector('#outer').getBoundingClientRect(); return { x: r.left + 6, y: r.top + r.height / 2 }; })()",
  ],
  ["wait", 100],
  [SAY, "pinned Kin focus=outer pressed=1 clear=yes"],
  ["key", "Escape"],
  [["eval", "(document.querySelector('#inner').focus(), 'on the inner one')"], "on the inner one"],
  ["key", "Enter"],
  [SAY, "pinned Attack 15 focus=card pressed=1 clear=yes"],
  ["key", "Escape"],
  ["move", 640, 700],
  [
    ["eval", "(tips.point('gem:amber', 100, 300), tips.point('gem:amber', 700, 300), tips.pointed())"],
    "glance at 700,300",
  ],
  ["wait", 400],
  [["eval", "tips.pointed()"], "passing at 700,300"],
  [["eval", "tips.point(null)"], "nothing"],
  [["eval", "(tips.pick('trait:kin', 100, 300), tips.pointed())"], "pinned at 100,300"],
  [
    ["eval", "(tips.point('gem:amber', 600, 300), tips.point('gem:amber', 640, 300), tips.pointed())"],
    "pinned at 100,300",
  ],
  [["eval", "(tips.point(null), tips.pick('trait:kin', 100, 300), tips.pointed())"], "none"],
  ["move", 640, 300],
  // A long card with a button: the button stays in the window, the words between scroll, and a wheel anywhere on it scrolls them.
  ["click", "#dock"],
  ["wait", 100],
  [SAY, "pinned Loading dock focus=dock pressed=1 clear=yes"],
  [["eval", "tips.reach()"], "buttons=on cut=yes more=yes"],
  ["shot", "dock-card"],
  [["eval", "tips.wheelHead()"], "scrolled=yes held=yes"],
  [["eval", "tips.keeps('refresh')"], "shortened=false scrolled=true kept=true"],
  [["eval", "tips.reach()"], "buttons=on cut=yes more=no"],
  ["shot", "dock-card-end"],
  ["key", "Escape"],
  ["size", 390, 844],
  ["wait", 400],
  finger("down", "#act"),
  ["wait", 700],
  finger("up", "#act"),
  ["wait", 200],
  [SAY, "pinned Reroll sheet-bottom focus=act pressed=1 clear=yes"],
  ["wait", 3000],
  [SAY, "pinned Reroll sheet-bottom focus=act pressed=1 clear=yes"],
  ...tapFinger("body"),
  [SAY, "none focus=body pressed=1 clear=-"],
  ...tapFinger("#plain"),
  [SAY, "pinned Purse sheet-bottom focus=plain pressed=1 clear=yes"],
  ...tapFinger("#plain"),
  [SAY, "none focus=plain pressed=1 clear=-"],
  // Chromium's screenshot can hang once touch has been used.
  ...tapFinger("#low"),
  [SAY, "pinned Amber sheet-top focus=low pressed=1 clear=yes"],
  ...tapFinger("body"),
  ...tapFinger("#floor"),
  [SAY, "pinned Kin sheet-top focus=floor pressed=1 clear=yes"],
  ...tapFinger("body"),
  ...tapFinger("#tall"),
  [SAY, "pinned Long Note sheet-top focus=tall pressed=1 clear=yes"],
  [["eval", "tips.keeps('refresh')"], "shortened=true scrolled=true kept=true"],
  [["eval", "tips.keeps('settle')"], "shortened=true scrolled=true kept=true"],
  ...tapFinger("body"),
  ...tapFinger("#dock"),
  [SAY, "pinned Loading dock sheet-top focus=dock pressed=1 clear=yes"],
  [["eval", "tips.reach()"], "buttons=on cut=yes more=yes"],
  // A finger drawn up over its words scrolls them.
  ["finger", "down", "tips.at('.k-info.pinned .k-info-mid')"],
  ...[40, 80, 120, 160].flatMap((dy): Step[] => [
    ["wait", 16],
    ["finger", "move", `(({ x, y }) => ({ x, y: y - ${dy} }))(tips.at('.k-info.pinned .k-info-mid'))`],
  ]),
  ["finger", "up", "tips.at('.k-info.pinned .k-info-mid')"],
  ["wait", 300],
  [["eval", "document.querySelector('.k-info.pinned .k-info-mid').scrollTop > 0 ? 'dragged' : 'still'"], "dragged"],
  [["eval", "tips.keeps('refresh')"], "shortened=true scrolled=true kept=true"],
  ["key", "Escape"],
  [["eval", "tips.bar('400px')"], "bar 400px"],
  ...tapFinger("#mid"),
  [SAY, "pinned Longer Note sheet-top focus=mid pressed=1 clear=yes"],
  [["eval", "tips.bar(null)"], "bar as the page sets it"],
  ["move", 5, 5],
  ["eval", "tips.swap()"],
  ["click", "#swap"],
  ["downAt", "tips.at('#swap')"],
  [["eval", "toolState()"], "up clear"],
  ["upAt", "tips.at('#swap')"],
  [["eval", "toolState()"], "up clear"],
  ["wait", QUIET_MS + 40],
  ["click", "#swap"],
  [["eval", "toolState()"], "up clear pointerdown pointerup click"],
  ["move", 5, 5],
  ["eval", "tips.swap()"],
  finger("down", "#swap"),
  finger("up", "#swap"),
  ["wait", 80],
  finger("down", "#swap"),
  ["wait", QUIET_MS + 40],
  [["eval", "toolState()"], "up clear"],
  finger("up", "#swap"),
  ["wait", 80],
  [["eval", "toolState()"], "up clear"],
  ["eval", "tips.question()"],
  [["eval", "loadState()"], "Clear this line"],
  ["click", ".k-info-acts button"],
  [["eval", "loadState()"], "Clear 1 item?"],
  [["eval", "buttonState()"], "true dim"],
  ["move", 5, 5],
  ["click", ".k-info-acts button"],
  [["eval", "loadState()"], "Clear 1 item?"],
  [["eval", "buttonState()"], "true dim"],
  // Capturing the screen after touch can take longer than the question lasts.
  ["eval", "tips.ready('.k-info-acts button')"],
  [["eval", "buttonState()"], "ready lit"],
  [["eval", "loadState()"], "Clear 1 item?"],
  ["click", ".k-info-acts button"],
  [["eval", "loadState()"], "empty"],
  ["eval", "tips.leave()"],
  [["eval", "tips.attr('#swap', 'aria-disabled')"], "true"],
  ["key", "Enter"],
  ["eval", "document.querySelector('#swap').click()"],
  [["eval", "document.querySelector('#swap').innerText"], "Discard?"],
  ["eval", "tips.ready('#swap')"],
  [["eval", "tips.attr('#swap', 'aria-disabled')"], "none"],
  ["key", "Enter"],
  [["eval", "document.querySelector('#swap').innerText"], "Left"],
];

const steps = plan.map((p) => (typeof p[1] === "string" && Array.isArray(p[0]) ? p[0] : p));
const expected = plan.flatMap((p) => (typeof p[1] === "string" && Array.isArray(p[0]) ? [p[1]] : []));

let failed = false;
try {
  const built = Bun.spawnSync(["bun", "build", "review/tips.html", "--outdir", site], {
    cwd: kit,
    stderr: "inherit",
    stdout: "ignore",
  });
  if (built.exitCode !== 0) throw new Error("The page did not build");
  const stepsFile = join(site, "steps.json");
  await Bun.write(stepsFile, JSON.stringify(steps));
  const run = Bun.spawnSync(["bun", "tools/drive.ts", "http://tips.test/tips.html", out, stepsFile, site], {
    cwd: kit,
    stderr: "inherit",
    stdout: "pipe",
  });
  const said = run.stdout
    .toString()
    .split("\n")
    .filter((l) => l.startsWith('"'))
    .map((l): unknown => JSON.parse(l));
  for (const [i, want] of expected.entries()) {
    const got = said[i];
    const mark = got === want ? "ok  " : "FAIL";
    console.log(`${mark} ${want}${got === want ? "" : `\n     got: ${String(got)}`}`);
    if (got !== want) failed = true;
  }
  if (run.exitCode !== 0) throw new Error("The driver stopped");
} finally {
  rmSync(site, { recursive: true, force: true });
}
console.log(
  failed ? "The tips do not behave as they should." : `All ${expected.length} checks hold. Pictures in ${out}`,
);
process.exit(failed ? 1 : 0);
