import { linkSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { GAME_OF, type Page, PAGES } from "@sequoia-leaf/core";
import { builtAt } from "@sequoia-leaf/core/build/moment.ts";
import { rulesVersions } from "@sequoia-leaf/core/build/rules.ts";
import { PAGE_BUILD_SHA } from "@sequoia-leaf/core/page-errors.ts";

const root = resolve(import.meta.dir, "..", "..", "..");
const build = process.env["LEAF_PAGE_BUILD"] || undefined;
if (build && !PAGE_BUILD_SHA.test(build)) throw new Error("LEAF_PAGE_BUILD must be a full Git commit SHA");

export function guardTag(page: Page, version: string, workers: readonly string[] = [], guard = "guard.js"): string {
  const moment = page === "town" ? ` data-built-at="${builtAt()}"` : "";
  const stamp = build ? ` data-build="${build}"` : "";
  const files = workers.length ? ` data-workers="${workers.join(" ")}"` : "";
  return `<script src="../${guard}" data-guard data-page="${page}" data-version="${version.replace(/[^\w.-]/g, "")}"${stamp}${moment}${files}></script>`;
}

export function withGuard(html: string, tag: string): string {
  const heads = html.match(/<head(\s[^>]*)?>/gi) ?? [];
  if (heads.length !== 1) throw new Error(`A page needs one <head> for its guard, and has ${heads.length}`);
  return html.replace(/<head(\s[^>]*)?>/i, (head) => head + tag);
}

export const workersOf = (app: string): string[] => [...new Bun.Glob("src/**/*.worker.ts").scanSync(app)].toSorted();

/** With `PAGES_KEEP_NAMES=1`, minified but with the code's own names, so a profile of the page reads (`pair.ts --profile`). */
const keepNames = process.env["PAGES_KEEP_NAMES"] === "1";

export async function buildWorkers(app: string, out: string): Promise<string[]> {
  const entrypoints = workersOf(app).map((w) => join(app, w));
  if (entrypoints.length === 0) return [];
  const built = await Bun.build({
    entrypoints,
    outdir: out,
    target: "browser",
    format: "iife",
    minify: keepNames ? { whitespace: true, syntax: true, identifiers: false } : true,
    naming: "[name]-[hash].[ext]",
  });
  if (!built.success) throw new AggregateError(built.logs, `The workers of ${app} did not build`);
  const files = built.outputs.filter((f) => f.kind === "entry-point").map((f) => basename(f.path));
  // Tabs from before workers were pinned still ask for the original names.
  for (const file of files) {
    const alias = join(out, file.replace(/-[a-z0-9]{8}\.js$/, ".js"));
    rmSync(alias, { force: true });
    linkSync(join(out, file), alias);
  }
  return files;
}

function openingFiles(out: string, page: Page, html: string): string {
  const links: string[] = [];
  for (const file of readdirSync(out)) {
    if (page === "town" && /^(main|index)-[0-9a-z]{8}\.js$/.test(file) && !html.includes(`src="./${file}"`))
      links.push(`<link rel="modulepreload" href="./${file}">`);
    if (page !== "works") continue;
    if (/^country-data-[0-9a-z]{8}\.js$/.test(file))
      links.push(`<link rel="modulepreload" href="./${file}" fetchpriority="low">`);
  }
  return links.join("");
}

export async function buildPage(app: string, html: string, out: string, page: Page, guard = "guard.js"): Promise<void> {
  const minify = keepNames ? ["--minify-whitespace", "--minify-syntax"] : ["--minify"];
  run([process.execPath, "build", html, "--outdir", out, ...minify, "--splitting"], app);
  const built = join(out, html.replace(/^.*\//, ""));
  const workers = await buildWorkers(app, out);
  const tag = guardTag(page, rulesVersions()[GAME_OF[page]], workers, guard);
  const source = readFileSync(built, "utf8");
  const links = openingFiles(out, page, source);
  writeFileSync(
    built,
    page === "town" ? withGuard(source, tag).replace("</head>", links + "</head>") : withGuard(source, tag + links),
  );
}

export async function buildGuard(out: string): Promise<string> {
  const guard = await Bun.build({
    entrypoints: ["guard-page.ts", "freeze.worker.ts"].map((f) => join(import.meta.dir, "..", "src", f)),
    target: "browser",
    format: "iife",
    minify: true,
    naming: "[name]-[hash].[ext]",
  });
  const code = guard.outputs.find((f) => basename(f.path).startsWith("guard-page-"));
  const worker = guard.outputs.find((f) => basename(f.path).startsWith("freeze.worker-"));
  if (!guard.success || !code || !worker) throw new AggregateError(guard.logs, "The guard did not build");
  const name = basename(code.path);
  const source = await code.text();
  writeFileSync(join(out, "guard.js"), source);
  writeFileSync(join(out, name), source);
  writeFileSync(join(out, "freeze.worker.js"), await worker.text());
  return name;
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
  mkdirSync(out, { recursive: true });
  const guard = await buildGuard(out);
  for (const app of apps) {
    const page = PAGES.find((p) => p === app);
    if (page === undefined) throw new Error(`apps/${app} has a page Leaf does not know: add it to PAGES`);
    // oxlint-disable-next-line no-await-in-loop -- one app at a time, as its page is: the page's build and its workers' share the folder.
    await buildPage(join(root, "apps", app), "index.html", join(out, app), page, guard);
  }
  const works = readFileSync(join(out, "works/index.html"), "utf8");
  const files = works.matchAll(/(?:src|href)="\.\/(index-[a-z0-9]{8}\.(js|css))"/g);
  const warm = Array.from(
    files,
    ([, file, kind]) =>
      `<link rel="${kind === "js" ? "modulepreload" : "prefetch"}" href="../works/${file}" fetchpriority="low">`,
  ).join("");
  const town = join(out, "town/index.html");
  const html = readFileSync(town, "utf8").replace("</head>", `<template id="works-files">${warm}</template></head>`);
  writeFileSync(town, html);
  const sdk = readdirSync(join(out, "town")).find((name) => /^discord-sdk-[a-z0-9]{8}\.js$/.test(name));
  if (!sdk) throw Error("Missing Discord SDK");
  const call = `<link rel="modulepreload" href="./${sdk}"><link rel="preload" as="fetch" crossorigin href="/v1/activity?opening">`;
  writeFileSync(join(out, "town/call.html"), html.replace("<head>", "<head>" + call));
  console.log(`Built the pages ${apps.join(", ")} and their guard into ${out}.`);
}
