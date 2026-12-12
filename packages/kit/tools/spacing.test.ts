import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { root } from "./graph.ts";
import { baseCommit } from "./ratchet.ts";

const list = "packages/kit/tools/spacing-exceptions.json";
const geometry: Record<string, string> = JSON.parse(readFileSync(join(root, list), "utf8"));

// Follow the few aliases used by responsive layouts back to the same five steps. Viewport
// cutouts, a scrolling fade and the raid's rule banner can add to a step, never replace one.
const property =
  /(?:^|;)\s*((?:grid-)?(?:column-|row-)?gap|(?:padding|margin)(?:-[a-z-]+)?|--(?:edge|top|bottom|in|k-info-gap|k-info-reach|k-label-gap|k-row-gap|k-inline-gap|k-group-gap|k-gutter))\s*:\s*([^;}]+)/g;
function onScale(value: string): boolean {
  const rest = value
    .replaceAll(
      /var\(--(?:k-(?:label-gap|row-gap|inline-gap|group-gap|gutter|info-gap|info-reach|safe-top)|edge|top|bottom|in)\)/g,
      "S",
    )
    .replaceAll(/env\(safe-area-inset-(?:left|right|top|bottom)(?:, 0px)?\)/g, "S")
    .replaceAll(/calc\((?:S \* -1|S \+ (?:S|var\(--fade\))|var\(--rule-band, 0px\) \+ S)\)/g, "S")
    .replaceAll(/(?:min|max)\(S(?:, S)+\)/g, "S");
  return rest.split(" ").every((step) => ["S", "0", "auto", "inherit"].includes(step));
}

function outside(file: string, text: string): string[] {
  const raw: string[] = [];
  const check = (selector: string, body: string): void => {
    for (const [, name, value = ""] of body.matchAll(property)) {
      const shown = value.trim().replaceAll(/\s+/g, " ");
      if (file === "packages/kit/src/kit.css" && selector === ":root" && name?.startsWith("--k-")) continue;
      if (!onScale(shown)) raw.push(`${file} ${selector} ${name}: ${shown}`);
    }
  };
  if (file.endsWith(".ts")) {
    for (const [, node = "", css = ""] of text.matchAll(/([\w.]+)\.style\.cssText\s*=\s*["'`]([^"'`]+)["'`]/g))
      check(node, css);
    for (const [, node, name, value] of text.matchAll(
      /([\w.]+)\.style\.((?:padding|margin)\w*|gap|rowGap|columnGap)\s*=\s*["'`]([^"'`]+)["'`]/g,
    ))
      check(node ?? "", `${name?.replaceAll(/[A-Z]/g, (c) => "-" + c.toLowerCase())}: ${value}`);
  } else {
    const css = text.replaceAll(/\/\*[\s\S]*?\*\//g, "");
    for (const [, head = "", body = ""] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
      check(head.trim().replaceAll(/\s+/g, " "), body);
    for (const [, style = ""] of css.matchAll(/\bstyle=["']([^"']+)["']/g)) check("inline", style);
  }
  return raw;
}

test("the kit and the games take their padding, margins and gaps from the spacing scale", () => {
  const files = [
    "apps/*/src/**/*.{css,ts}",
    "packages/kit/src/**/*.{css,ts}",
    "apps/*/*.html",
    "packages/kit/demo/index.html",
  ].flatMap((glob) => Array.from(new Bun.Glob(glob).scanSync({ cwd: root })).filter((f) => !f.endsWith(".test.ts")));
  const raw = files.flatMap((f) => outside(f, readFileSync(join(root, f), "utf8")));
  expect(raw.toSorted()).toEqual(Object.keys(geometry).toSorted());
});

test("geometry exceptions can disappear but none can be added", () => {
  const base = baseCommit();
  if (!base) return;
  const before = Bun.spawnSync(["git", "show", `${base}:${list}`], { cwd: root, stderr: "pipe" });
  if (before.exitCode !== 0) return; // The first change introducing the list.
  const allowed: Record<string, string> = JSON.parse(before.stdout.toString());
  expect(Object.keys(geometry).filter((key) => !Object.hasOwn(allowed, key))).toEqual([]);
});

test("a raw edge in a shorthand, a breakpoint or a local alias fails too", () => {
  const sheet =
    ".box { margin: 0 auto; padding: 0 3px; --edge: var(--u) } @media (width < 400px) { .box { row-gap: 1em } }";
  expect(outside("test", sheet)).toEqual([
    "test .box padding: 0 3px",
    "test .box --edge: var(--u)",
    "test .box row-gap: 1em",
  ]);
});
