import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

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

// As in the kit audit, opt in where Chromium can run. Render the Works button itself with the shipped sheets.
test.skipIf(process.env["LEAF_BROWSER_TESTS"] !== "1")(
  "a two-line blueprint name, its picture and the whole-yard label fit inside the button",
  async () => {
    const dir = mkdtempSync(join(process.env["TMPDIR"] ?? join(homedir(), ".cache"), "kit-blueprint-"));
    try {
      const built = await Bun.build({
        entrypoints: [`${import.meta.dir}/../../../apps/works/index.html`],
        outdir: dir,
        target: "browser",
        plugins: [
          {
            name: "saved plan",
            setup(build) {
              build.onLoad({ filter: /\/works\/src\/main\.ts$/ }, () => ({
                loader: "ts",
                contents: `
                import { create } from "@sequoia-leaf/factory";
                import { must } from "@sequoia-leaf/factory/test/yards.ts";
                import { S } from "./state.ts";
                import { pastePlaces } from "./ui/places.ts";
                const y = S.world = create({ tier: 6, seed: 3 });
                const [x, z] = y.land.depot;
                must(y, { do: "build", kind: "belt", x: x + 2, y: z, dir: 0 });
                must(y, { do: "saveYard", slot: 0, name: "Amber Hill Mill and Yard" });
                const list = document.createElement("div");
                list.className = "places";
                list.append(...pastePlaces("", () => {}, () => {}));
                const code = document.querySelector("#code");
                code.hidden = false;
                code.append(list);
              `,
              }));
            },
          },
        ],
      });
      if (!built.success) throw new AggregateError(built.logs);
      const measure = `(async () => {
        await document.fonts.ready;
        const button = document.querySelector("#code .place.print");
        const row = button.getBoundingClientRect();
        const name = button.querySelector(".name");
        const lines = name.offsetHeight / parseFloat(getComputedStyle(name).lineHeight);
        const inside = e => {
          const r = e.getBoundingClientRect();
          return r.top >= row.top + button.clientTop && r.bottom <= row.top + button.clientTop + button.clientHeight &&
            r.left >= row.left + button.clientLeft && r.right <= row.left + button.clientLeft + button.clientWidth;
        };
        return [lines, inside(name), inside(name.nextElementSibling), inside(button.querySelector(".print-pic"))];
      })()`;
      await Bun.write(
        `${dir}/steps.json`,
        JSON.stringify([
          ["size", 1920, 1080],
          ["eval", measure],
        ]),
      );
      const run = Bun.spawn(
        ["bun", `${import.meta.dir}/../tools/drive.ts`, "http://plan.test/", dir, `${dir}/steps.json`, dir],
        { stdout: "pipe", stderr: "inherit" },
      );
      const out = await new Response(run.stdout).text();
      expect(await run.exited).toBe(0);
      expect(out).toContain("[2,true,true,true]");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
  20_000,
);
