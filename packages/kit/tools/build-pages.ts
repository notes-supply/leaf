import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { GAME_OF, type Page, PAGES } from "@sequoia-leaf/core";
import { builtAt } from "@sequoia-leaf/core/build/moment.ts";
import { rulesVersions } from "@sequoia-leaf/core/build/rules.ts";
import { PAGE_BUILD_SHA } from "@sequoia-leaf/core/page-errors.ts";

const root = resolve(import.meta.dir, "..", "..", "..");
const build = process.env["LEAF_PAGE_BUILD"] || undefined;
if (build && !PAGE_BUILD_SHA.test(build)) throw new Error("LEAF_PAGE_BUILD must be a full Git commit SHA");

export function guardTag(page: Page, version: string): string {
  // The shared guard.js may be newer than the page whose assets failed.
  const moment = page === "town" ? ` data-built-at="${builtAt()}"` : "";
  const stamp = build ? ` data-build="${build}"` : "";
  return `<script src="../guard.js" data-guard data-page="${page}" data-version="${version.replace(/[^\w.-]/g, "")}"${stamp}${moment}></script>`;
}

export function withGuard(html: string, tag: string): string {
  const heads = html.match(/<head(\s[^>]*)?>/gi) ?? [];
  if (heads.length !== 1) throw new Error(`A page needs one <head> for its guard, and has ${heads.length}`);
  return html.replace(/<head(\s[^>]*)?>/i, (head) => head + tag);
}

export const workersOf = (app: string): string[] => [...new Bun.Glob("src/**/*.worker.ts").scanSync(app)].toSorted();

/** With `PAGES_KEEP_NAMES=1`, minified but with the code's own names, so a profile of the page reads (`pair.ts --profile`). */
const keepNames = process.env["PAGES_KEEP_NAMES"] === "1";

export async function buildWorkers(app: string, out: string): Promise<void> {
  const entrypoints = workersOf(app).map((w) => join(app, w));
  if (entrypoints.length === 0) return;
  const built = await Bun.build({
    entrypoints,
    outdir: out,
    target: "browser",
    format: "iife",
    minify: keepNames ? { whitespace: true, syntax: true, identifiers: false } : true,
    naming: "[name].js",
  });
  if (!built.success) throw new AggregateError(built.logs, `The workers of ${app} did not build`);
}

export async function buildPage(app: string, html: string, out: string, page: Page): Promise<void> {
  const minify = keepNames ? ["--minify-whitespace", "--minify-syntax"] : ["--minify"];
  run([process.execPath, "build", html, "--outdir", out, ...minify, "--splitting"], app);
  const built = join(out, html.replace(/^.*\//, ""));
  writeFileSync(built, withGuard(readFileSync(built, "utf8"), guardTag(page, rulesVersions()[GAME_OF[page]])));
  await buildWorkers(app, out);
}

export async function buildGuard(out: string): Promise<void> {
  const guard = await Bun.build({
    entrypoints: ["guard-page.ts", "freeze.worker.ts"].map((f) => join(import.meta.dir, "..", "src", f)),
    target: "browser",
    format: "iife",
    minify: true,
  });
  const code = guard.outputs.find((f) => f.path.endsWith("/guard-page.js"));
  const worker = guard.outputs.find((f) => f.path.endsWith("/freeze.worker.js"));
  if (!guard.success || !code || !worker) throw new AggregateError(guard.logs, "The guard did not build");
  writeFileSync(join(out, "guard.js"), await code.text());
  writeFileSync(join(out, "freeze.worker.js"), await worker.text());
}

function run(command: string[], cwd: string): void {
  const done = Bun.spawnSync(command, { cwd, stdout: "pipe", stderr: "pipe" });
  if (done.exitCode === 0) return;
  console.error(`${command.join(" ")} in ${cwd} failed:`);
  console.error(done.stdout.toString(), done.stderr.toString());
  process.exit(1);
}

if (import.meta.main) {
  const [to] = process.argv.slice(2);
  if (to === undefined) throw new Error("Usage: bun packages/kit/tools/build-pages.ts <out>");
  const out = resolve(to);
  const apps = readdirSync(join(root, "apps")).filter((app) => {
    try {
      return statSync(join(root, "apps", app, "index.html")).isFile();
    } catch {
      return false;
    }
  });
  for (const app of apps) {
    const page = PAGES.find((p) => p === app);
    if (page === undefined) throw new Error(`apps/${app} has a page Leaf does not know: add it to PAGES`);
    // oxlint-disable-next-line no-await-in-loop -- one app at a time, as its page is: the page's build and its workers' share the folder.
    await buildPage(join(root, "apps", app), "index.html", join(out, app), page);
  }
  await buildGuard(out);
  console.log(`Built the pages ${apps.join(", ")} and their guard into ${out}.`);
}
