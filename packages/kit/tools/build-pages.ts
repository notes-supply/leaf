/**
 * Builds the game's pages into a folder (`bun packages/kit/tools/build-pages.ts <out>`), as the
 * image does: each app with an `index.html` by `bun build index.html --minify --splitting` into
 * `<out>/<app>/`, and the pages' guard (`src/guard-page.ts`) into `<out>/guard.js`, under the same
 * name in every build. Each page gets the guard's tag first in its head, before its styles and
 * script, with the page and the version of its rules on it.
 *
 * Every page is built in parts: what only some players load is a file of its own, fetched when they
 * need it. Discord's SDK is loaded only by the page Discord frames in a call (`call.ts`), and the
 * town's own `import()` of itself is a part too, fetched once Leaf has answered for the member.
 *
 * A page's workers (`kit/src/worker.ts`) are each built beside it whole: every `src/**\/<name>.worker.ts`
 * of an app as `<out>/<app>/<name>.worker.js`, as Bun's page build leaves a worker's script unbuilt.
 *
 * A review page is built by the same steps (`buildPage`, `buildGuard`): a page measured is as a
 * player's is (`apps/works/review/build-tour.ts`).
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { GAME_OF, type Page, PAGES } from "@sequoia-leaf/core";
import { rulesVersions } from "@sequoia-leaf/core/build/rules.ts";

const root = resolve(import.meta.dir, "..", "..", "..");

/** The guard's tag for `page`, built with rules of `version`. */
export function guardTag(page: Page, version: string): string {
  return `<script src="../guard.js" data-guard data-page="${page}" data-version="${version.replace(/[^\w.-]/g, "")}"></script>`;
}

/** A built page with the guard's tag first in its head. A page with no head, or two, stops the build. */
export function withGuard(html: string, tag: string): string {
  const heads = html.match(/<head(\s[^>]*)?>/gi) ?? [];
  if (heads.length !== 1) throw new Error(`A page needs one <head> for its guard, and has ${heads.length}`);
  return html.replace(/<head(\s[^>]*)?>/i, (head) => head + tag);
}

/** The workers of an app's page, by their files under the app: each `src/**\/<name>.worker.ts`. */
export const workersOf = (app: string): string[] => [...new Bun.Glob("src/**/*.worker.ts").scanSync(app)].toSorted();

/** Builds an app's workers beside its built page, each whole in one file. */
export async function buildWorkers(app: string, out: string): Promise<void> {
  const entrypoints = workersOf(app).map((w) => join(app, w));
  if (entrypoints.length === 0) return;
  const built = await Bun.build({
    entrypoints,
    outdir: out,
    target: "browser",
    format: "iife",
    minify: true,
    naming: "[name].js",
  });
  if (!built.success) throw new AggregateError(built.logs, `The workers of ${app} did not build`);
}

/**
 * Builds one page of an app as the image does: `html` (its `index.html`, or a review page beside it)
 * by Bun's page build, minified and in parts, into `out`, with the pages' guard's tag first in its
 * head (`page` and its rules' version on it), and the app's workers beside it.
 */
export async function buildPage(app: string, html: string, out: string, page: Page): Promise<void> {
  run([process.execPath, "build", html, "--outdir", out, "--minify", "--splitting"], app);
  const built = join(out, html.replace(/^.*\//, ""));
  writeFileSync(built, withGuard(readFileSync(built, "utf8"), guardTag(page, rulesVersions()[GAME_OF[page]])));
  await buildWorkers(app, out);
}

/** Builds the pages' guard (`src/guard-page.ts`) into `<out>/guard.js`, as the image does. */
export async function buildGuard(out: string): Promise<void> {
  const guard = await Bun.build({
    entrypoints: [join(import.meta.dir, "..", "src", "guard-page.ts")],
    target: "browser",
    format: "iife",
    minify: true,
  });
  const [code] = guard.outputs;
  if (!guard.success || code === undefined) throw new AggregateError(guard.logs, "The guard did not build");
  writeFileSync(join(out, "guard.js"), await code.text());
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
