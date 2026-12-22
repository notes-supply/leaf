import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { open, serve } from "./browser.mjs";

const out = process.argv[2];
const [width, height] = (process.argv[3] ?? "1600x900").split("x").map(Number);
mkdirSync(out, { recursive: true });
const site = await serve();
const { browser, page, card, errors } = await open({ width, height, touch: width < 860, scale: width < 860 ? 2 : 1 });
console.log(card);
const shot = (n) => page.screenshot({ path: join(out, `${n}.png`) });
await page.goto(site.url);
await page.waitForFunction(() => window.game);
const stop = async () => {
  if (!errors.length) return;
  console.log(errors.join("\n").slice(0, 3000));
  await browser.close();
  process.exit(1);
};
await page.waitForTimeout(250);
await stop();
await shot("1-empty");
await page.evaluate(() => { window.game.load(structuredClone(window.stage.hulls[1].design)); window.game.setRival(2); });
await page.waitForTimeout(400);
await shot("2-ship");
await page.evaluate(() => window.game.fight());
await page.waitForTimeout(900);
for (const t of [60, 160, 260, 360, 480]) {
  await page.evaluate((t) => window.game.seek(t), t);
  await page.waitForTimeout(420);
  await shot(`3-fight-${String(t / 20).padStart(2, "0")}s`);
}
await page.evaluate(() => { window.game.seek(3000); });
await page.waitForFunction(() => window.game.phase() === "after", null, { timeout: 15000 });
await page.waitForTimeout(200);
await shot("4-after");
await page.evaluate(() => window.game.change());
await page.waitForTimeout(700);
await shot("5-back");
await stop();
console.log(errors.join("\n") || "no errors");
await browser.close();
site.close();
