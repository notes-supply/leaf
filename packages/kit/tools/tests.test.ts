import { expect, test } from "bun:test";

import { childEnv } from "./tests.ts";

test("a workspace's test process runs with Bun's transpiler cache off, though the runner was given one", () => {
  const parent = { ...process.env, BUN_RUNTIME_TRANSPILER_CACHE_PATH: "/somewhere/shared", KEPT: "yes" };
  const child = Bun.spawnSync(
    ["bun", "-e", "console.log(process.env.BUN_RUNTIME_TRANSPILER_CACHE_PATH, process.env.KEPT)"],
    { env: childEnv(parent), stdout: "pipe" },
  );
  expect(child.stdout.toString().trim()).toBe("0 yes");
});
