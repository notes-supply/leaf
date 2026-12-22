import { open, serve } from "./browser.mjs";

const [size = "1920x1080", seconds = "12", rate = "1"] = process.argv.slice(2);
const [width, height] = size.split("x").map(Number);
const site = await serve();
const { browser, page, card, errors } = await open({ width, height, touch: width < 860, scale: width < 860 ? 3 : 1 });
if (rate !== "1") await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: Number(rate) });
await page.goto(site.url);
await page.waitForFunction(() => window.game);
const run = async (name, before, ms) => {
  await page.evaluate(before);
  await page.waitForTimeout(900);
  await page.evaluate(() => { window.stage.frames.length = 0; });
  await page.waitForTimeout(ms);
  const f = await page.evaluate(() => [...window.stage.frames]);
  f.sort((a, b) => a - b);
  const mean = f.reduce((a, b) => a + b, 0) / f.length;
  console.log(`${name}: ${(1000 / mean).toFixed(0)} frames a second, 99 in 100 under ${f[Math.floor(f.length * 0.99)].toFixed(1)} ms, longest ${f[f.length - 1].toFixed(1)} ms, ${f.length} frames`);
};
console.log(`${card.match(/RTX \d+|SwiftShader/)?.[0]} at ${size}, processor slowed ${rate}x`);
await run("building", () => window.game.load(structuredClone(window.game.stock()[1])), 2500);
await run("fighting", () => { window.game.setRival(4); window.game.setRange("close"); window.game.fight(); }, Number(seconds) * 1000);
await run("fighting at 4x", () => { if (window.game.phase() === "after") window.game.fight(); window.game.setSpeed(4); }, 4000);
const edits = await page.evaluate(() => {
  if (window.game.phase() === "fight") window.game.order({ do: "give_up", side: 0 });
  window.game.change();
  const t = performance.now();
  for (let i = 0; i < 20; i++) window.game.apply([{ do: "name", name: `a${i}` }]);
  return (performance.now() - t) / 20;
});
console.log(`one change to the ship takes ${edits.toFixed(1)} ms`, errors.join("\n"));
await browser.close();
site.close();
