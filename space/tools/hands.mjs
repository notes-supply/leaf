import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { open, serve } from "./browser.mjs";

export async function play(out, options, run) {
  mkdirSync(out, { recursive: true });
  const site = await serve();
  const { browser, page, card, errors } = await open(options);
  await page.goto(site.url);
  await page.waitForFunction(() => window.game);
  page.setDefaultTimeout(4000);
  await page.waitForTimeout(200);
  let presses = 0;
  const cell = async (x, y, side = 0) => {
    const [a, b] = await page.evaluate(([s, x, y]) => window.stage.screen(s, x, y), [side, x, y]);
    return [a, b];
  };
  const h = {
    page,
    shot: (n) => page.screenshot({ path: join(out, `${n}.png`) }),
    async tap(x, y, side = 0) {
      presses++;
      const [a, b] = await cell(x + 0.5, y + 0.5, side);
      if (options?.touch) await page.touchscreen.tap(a, b);
      else await page.mouse.click(a, b);
      await page.waitForTimeout(40);
    },
    async drag(x0, y0, x1, y1) {
      presses++;
      const [a, b] = await cell(x0 + 0.5, y0 + 0.5);
      const [c, d] = await cell(x1 + 0.5, y1 + 0.5);
      if (options?.touch) {
        const cdp = (h.cdp ??= await page.context().newCDPSession(page));
        const at = (x, y) => [{ x, y }];
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(a, b) });
        for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(a + ((c - a) * i) / 6, b + ((d - b) * i) / 6) });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } else {
        await page.mouse.move(a, b);
        await page.mouse.down();
        await page.mouse.move(c, d, { steps: 6 });
        await page.mouse.up();
      }
      await page.waitForTimeout(40);
    },
    async press(name) {
      presses++;
      await page.getByRole("button", { name }).first().click();
      await page.waitForTimeout(40);
    },
    async put(name, ...spots) {
      await h.press(new RegExp(`^${name}`));
      for (const [x, y] of spots) await h.tap(x, y);
    },
    state: () =>
      page.evaluate(() => {
        const g = window.game;
        const r = g.report();
        return `${g.phase()} price ${r.price} mass ${r.mass.toFixed(0)} speed ${r.push.toFixed(1)} power ${r.makes}/${r.draws} cooling ${r.sheds.toFixed(0)}/${r.warms} crew ${g.design().crew.length} | ${document.querySelector(".hint")?.innerText.replaceAll("\n", " / ") ?? ""}${g.note() ? ` | note: ${g.note()}` : ""}`;
      }),
    async fight(fast = 4) {
      await h.press(/^Fight/);
      await page.evaluate((n) => window.game.setSpeed(n), fast);
      await page.waitForFunction(() => window.game.phase() === "after", null, { timeout: 70000 });
      return page.evaluate(() => document.querySelector(".after").innerText.replaceAll("\n", " / "));
    },
    presses: () => presses,
  };
  console.log(card.match(/RTX \d+|SwiftShader/)?.[0]);
  try {
    await run(h);
  } finally {
    console.log(errors.length ? errors.slice(0, 5).join("\n") : "no errors", `${presses} presses`);
    await browser.close();
    site.close();
  }
}
