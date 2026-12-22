import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { open, serve } from "./browser.mjs";

const [out, port, size = "1440x810"] = process.argv.slice(2);
const [width, height] = size.split("x").map(Number);
const touch = width < 860;
mkdirSync(out, { recursive: true });
const site = await serve(process.env.SITE);
const { page, errors } = await open({ width, height, touch, scale: touch ? 2 : 1 });
await page.goto(site.url);
await page.waitForFunction(() => window.game);
const cdp = touch ? await page.context().newCDPSession(page) : null;
const log = [];
const start = Date.now();
let n = 0;

async function drag(x0, y0, x1, y1) {
  if (!cdp) {
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x1, y1, { steps: 10 });
    await page.mouse.up();
    return;
  }
  const send = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await send("touchStart", x0, y0);
  for (let i = 1; i <= 10; i++) await send("touchMove", x0 + ((x1 - x0) * i) / 10, y0 + ((y1 - y0) * i) / 10);
  await send("touchEnd");
}

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const q = (k) => Number(url.searchParams.get(k));
  const what = url.pathname.slice(1);
  try {
    if (what === "click") touch ? await page.touchscreen.tap(q("x"), q("y")) : await page.mouse.click(q("x"), q("y"));
    else if (what === "drag") await drag(q("x0"), q("y0"), q("x1"), q("y1"));
    else if (what === "hover") await page.mouse.move(q("x"), q("y"));
    else if (what === "key") await page.keyboard.press(url.searchParams.get("k"));
    else if (what === "wait") await page.waitForTimeout(Math.min(20000, q("ms")));
    await page.waitForTimeout(180);
    n++;
    const file = join(out, `${String(n).padStart(3, "0")}.png`);
    await page.screenshot({ path: file });
    const state = await page.evaluate(() => ({ phase: window.game.phase(), flies: window.game.report().flies, price: window.game.report().price, last: window.game.last()?.won ?? null, seconds: window.game.last()?.seconds ?? null, design: window.game.design() }));
    log.push({ s: Math.round((Date.now() - start) / 1000), do: req.url, ...state });
    writeFileSync(join(out, "log.json"), JSON.stringify(log));
    writeFileSync(join(out, "errors.txt"), errors.join("\n"));
    res.end(`${file}\n`);
  } catch (e) {
    res.statusCode = 500;
    res.end(`${e.message}\n`);
  }
}).listen(Number(port), "127.0.0.1", () => console.log("ready"));
