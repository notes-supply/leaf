import { expect, test } from "bun:test";

import { Glob } from "bun";

// Check the sheets the games ship, including rules written in their HTML. No scripts or browser needed.
test("game text uses the kit's Minecraft styles, with Inter only for News bodies and legal text", async () => {
  const root = `${import.meta.dir}/../../..`;
  const entrypoints = [...new Glob("apps/*/index.html").scanSync({ cwd: root, absolute: true })];
  const { outputs } = await Bun.build({ entrypoints, target: "browser", external: ["*.ts"] });
  const sheets = await Promise.all(outputs.filter((f) => /\.(css|html)$/.test(f.path)).map((f) => f.text()));
  const css = sheets.join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const stray = new Set<string>();
  // The games link out to the legal pages. The links themselves are ordinary game controls.
  const prose = new Set<string>();
  for (const [, head = "", body = ""] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = head.trim().replace(/\s+/g, " ");
    if (selector === "@font-face") continue;
    for (const [, key, raw = ""] of body.matchAll(
      /(?:^|;)\s*(font(?:-family|-size|-weight)?|text-transform|letter-spacing|--f-[\w-]+|--k-font[\w-]*)\s*:\s*([^;}]+)/g,
    )) {
      const value = raw.trim();
      if (selector === ":root") {
        if (key === "--k-font-read" && value.startsWith("Inter,")) continue;
        if (key === "--k-font" && value.startsWith("Minecraft,")) continue;
        const face = key === "--f-prose" ? "--k-font-read" : "--k-font";
        if (key?.startsWith("--f-") && value.endsWith(`var(${face})`)) continue;
      }
      if (key === "font-weight" && selector === ":where(b, strong)" && value === "700") continue;
      if (key === "font") {
        if (/^(inherit|var\(--f-(head|name|ui|small|read|typed)\))$/.test(value)) continue;
        if (value === "var(--f-prose)") {
          prose.add(selector);
          continue;
        }
      }
      stray.add(`${selector}: ${key}: ${value}`);
    }
  }
  expect([...stray]).toEqual([]);
  expect(prose.has(".quest .note-body")).toBe(true);
  for (const selector of prose) expect([".quest .note-body", ".k-legal"]).toContain(selector);
});
