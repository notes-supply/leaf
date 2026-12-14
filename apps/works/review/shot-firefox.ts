/** Use the real Firefox tour's GPU even on phones. Headless Firefox opens the yard
 * in 2D and never draws the map behind it. The tab, not the window, sets the size. */
import { join } from "node:path";

export async function shootFirefox(
  url: string,
  steps: readonly (readonly unknown[])[],
  dir: string,
  results?: string,
): Promise<void> {
  await Bun.write(join(dir, "init.js"), "");
  await Bun.write(join(dir, "steps.json"), JSON.stringify(steps));
  const child = Bun.spawn(
    [process.execPath, join(import.meta.dir, "real-firefox.ts"), url, "cost", "1920x1080", "2", dir],
    {
      env: {
        ...process.env,
        COST_DPR: "1",
        PATH: `${process.env.HOME}/.cache/sequoia-rig/sway-local/bin:${process.env.PATH}`,
        RENDER: process.env.RENDER ?? "/dev/dri/renderD129",
      },
      stdout: results ? Bun.file(results) : "ignore",
      stderr: "inherit",
    },
  );
  if ((await child.exited) !== 0) throw new Error("Firefox capture failed");
}
