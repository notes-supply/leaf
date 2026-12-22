import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { open, serve } from "./browser.mjs";

const [out, ...lists] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const site = await serve();
const { browser, page, errors } = await open({ width: 1100, height: 560 });
await page.goto(site.url);
await page.waitForFunction(() => window.game);
let n = 0;
for (const list of lists)
  for (const d of JSON.parse(readFileSync(list, "utf8")).slice(0, 8)) {
    await page.evaluate((d) => window.game.load(d), d);
    await page.waitForTimeout(260);
    await page.screenshot({ path: join(out, `${String(n++).padStart(2, "0")}.png`), clip: { x: 204, y: 58, width: 612, height: 500 } });
  }
console.log(errors.join("\n") || `${n} ships`);
await browser.close();
site.close();
