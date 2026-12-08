import { expect, test } from "bun:test";

import { Glob } from "bun";

test("no rule sets its own face, size or weight: every text is one of the kit's styles", async () => {
  const root = `${import.meta.dir}/../../..`;
  const files = [
    ...new Glob("packages/*/src/**/*.css").scanSync(root),
    ...new Glob("apps/*/src/**/*.css").scanSync(root),
    ...new Glob("apps/*/index.html").scanSync(root),
    ...new Glob("packages/kit/demo/*.html").scanSync(root),
  ];
  expect(files.length).toBeGreaterThan(4);
  const texts = await Promise.all(files.map((file) => Bun.file(`${root}/${file}`).text()));
  const stray: string[] = [];
  for (const [i, file] of files.entries()) {
    const text = texts[i] ?? "";
    const rules = text.replace(/@font-face\s*\{[^}]*\}/g, "").replace(/--[\w-]+\s*:[^;]*;/g, "");
    for (const [said] of rules.matchAll(
      /\b(?:font(?:-family|-size|-weight)?|text-transform|letter-spacing)\s*:[^;}]*/g,
    )) {
      const value = said.slice(said.indexOf(":") + 1).trim();
      const allowed =
        /^font\s*:/.test(said) && /^(?:inherit|var\(--f-(?:head|name|ui|small|read|typed)\))$/.test(value);
      if (!allowed && !(said.startsWith("font-weight") && value === "700" && file.endsWith("kit.css")))
        stray.push(`${file}: ${said.trim()}`);
    }
  }
  expect(stray).toEqual([]);
});

test("nothing written on paper is in the gold of a dark panel", async () => {
  const css = (await Bun.file(`${import.meta.dir}/kit.css`).text()).replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors = "", body = ""]) => ({
    selectors: selectors.trim().replace(/\s+/g, " "),
    body,
  }));
  const ON_PAPER = ":is(.k-paper, .k-say) ";
  const inked: string[] = [];
  for (const { selectors, body } of rules) {
    if (!selectors.startsWith(ON_PAPER) || !/color:\s*#96560a/.test(body)) continue;
    const said = selectors.slice(ON_PAPER.length);
    const listed = /^:is\(([^)]*)\):not\(\.k-chip \*, \.k-btn \*\)$/.exec(said)?.[1];
    if (listed === undefined) inked.push(said);
    else {
      const classes = listed.split(",").map((one) => one.trim());
      expect(classes.filter((one) => !/^\.[\w-]+$/.test(one))).toEqual([]);
      inked.push(...classes);
    }
  }
  expect(inked.length).toBeGreaterThan(0);
  const stray: string[] = [];
  for (const { selectors, body } of rules) {
    if (!/(?:^|[;\s])color:\s*var\(--k-gold(?:-lt)?\)/.test(body)) continue;
    for (const one of selectors.split(",").map((part) => part.trim()))
      if (!/^\.k-(?:info|chip)\b/.test(one) && !inked.includes(one)) stray.push(one);
  }
  expect(stray).toEqual([]);
});
