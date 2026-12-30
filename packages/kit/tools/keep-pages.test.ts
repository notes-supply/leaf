import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { keepPages } from "./keep-pages.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function release(files: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), "leaf-release-"));
  dirs.push(root);
  mkdirSync(join(root, "works"));
  for (const [file, text] of Object.entries({ "index.html": "new", ...files }))
    writeFileSync(join(root, "works", file), text);
  return root;
}

const chunk = "headquarters-abbccddd.js";
const shared = "index-aabbccdd.js";
const entry = "index-aaaa0000.js";
const has = (dir: string, file: string) => existsSync(join(dir, "works", file));
const hour = 3600_000;

test("the open page can still import the room and its shared code, but new tabs always get today's page", () => {
  const first = release({
    "index.html": `<script data-workers="land.worker-01234567.js" src="./${entry}"></script><link rel="modulepreload" href="./${chunk}"><link rel="preload" as="fetch" href="./height-aa001122.png">`,
    [entry]: "open()",
    [chunk]: 'import "./' + shared + '"',
    [shared]: "shared()",
    "land.worker.js": "old()",
    "land.worker-01234567.js": "work()",
    "height-aa001122.png": "land",
  });
  writeFileSync(join(first, "guard-page-abc12345.js"), "guard()");
  const second = release();
  keepPages(first, second, 0);
  expect(has(second, entry)).toBe(true);
  expect(existsSync(join(second, "guard-page-abc12345.js"))).toBe(true);
  expect(has(second, "land.worker.js")).toBe(false);
  expect(readFileSync(join(second, "works/index.html"), "utf8")).toBe("new");
  const third = release();
  keepPages(second, third, 7 * hour);
  expect(has(third, entry)).toBe(false);
  expect(existsSync(join(third, "guard-page-abc12345.js"))).toBe(false);
  expect(has(third, "land.worker-01234567.js")).toBe(true);
  expect(has(third, "height-aa001122.png")).toBe(true);
  expect(has(third, chunk)).toBe(true);
  expect(readFileSync(join(third, "works", shared), "utf8")).toBe("shared()");
  const last = release();
  keepPages(third, last, 8 * hour);
  expect(has(last, chunk)).toBe(false);
  expect(has(last, shared)).toBe(false);
});

test("a rollback starts a fresh window when the part is next replaced, bounded even in a burst of releases", () => {
  const first = release({ [chunk]: "old" });
  const next = release();
  keepPages(first, next, 0);
  let live = release({ [chunk]: "back" });
  keepPages(next, live, hour);
  for (let i = 1; i <= 65; i++) {
    const built = release();
    keepPages(live, built, 9 * hour + i);
    expect(has(built, chunk)).toBe(i <= 64);
    if (i === 64) expect(readFileSync(join(built, "works", chunk), "utf8")).toBe("back");
    live = built;
  }
});
