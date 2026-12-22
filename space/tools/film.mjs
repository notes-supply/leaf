import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { open, serve } from "./browser.mjs";

const [out, mine, theirs, range = "close", every = "2500", shots = "8", size = "1600x900"] = process.argv.slice(2);
const [width, height] = size.split("x").map(Number);
mkdirSync(out, { recursive: true });
const site = await serve();
const { browser, page, errors } = await open({ width, height, touch: width < 860, scale: width < 860 ? 2 : 1 });
await page.goto(site.url);
await page.waitForFunction(() => window.game);
await page.evaluate(
  ([a, b, range]) => {
    const names = window.game.stock().map((d) => d.name);
    window.game.load(structuredClone(window.game.stock()[names.indexOf(a)]));
    window.game.setRival(names.indexOf(b));
    window.game.setRange(range);
    window.game.fight();
  },
  [mine, theirs, range],
);
for (let i = 0; i < Number(shots); i++) {
  await page.waitForTimeout(Number(every));
  await page.screenshot({ path: join(out, `${mine}-${theirs}-${i}.png`) });
  if ((await page.evaluate(() => window.game.phase())) !== "fight") break;
}
console.log(errors.join("\n") || "no errors");
await browser.close();
site.close();
