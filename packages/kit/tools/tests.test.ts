import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { childEnv, withTests } from "./tests.ts";

test("a workspace's test process runs with Bun's transpiler cache off, though the runner was given one", () => {
  const parent = { ...process.env, BUN_RUNTIME_TRANSPILER_CACHE_PATH: "/somewhere/shared", KEPT: "yes" };
  const child = Bun.spawnSync(
    ["bun", "-e", "console.log(process.env.BUN_RUNTIME_TRANSPILER_CACHE_PATH, process.env.KEPT)"],
    { env: childEnv(parent), stdout: "pipe" },
  );
  expect(child.stdout.toString().trim()).toBe("0 yes");
});

test("a workspace's first untracked spec counts, a dependency's tests do not", () => {
  const at = mkdtempSync(join(tmpdir(), "leaf-spec-"));
  try {
    const dir = join(at, "packages", "sample");
    mkdirSync(join(dir, "node_modules", "vendor"), { recursive: true });
    writeFileSync(join(dir, "package.json"), "{}");
    const example = 'import { test } from "bun:test"; test("sample", () => {});';
    writeFileSync(join(dir, "node_modules", "vendor", "vendor.test.ts"), example);
    expect(withTests(at).size).toBe(0);
    writeFileSync(join(dir, "example.spec.ts"), example);
    expect(withTests(at).has("packages/sample")).toBe(true);
  } finally {
    rmSync(at, { recursive: true, force: true });
  }
});
