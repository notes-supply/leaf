/**
 * `bun run engines [-- --seed 14]`: that the land is the same on every engine (`docs/COUNTRY.md`,
 * section 5). Works out the numbers of `test/engines.ts` (the land of seed 7 alone, which
 * `test/alone.test.ts` pins, and a seed's waters and the ground round its capital) here in Bun,
 * then in headless Chromium and headless Firefox, each opening a page built of the same code
 * (`tools/engines-page.ts`) that posts what it worked out back to a server of this process. Prints a
 * line for each engine and fails where any differs from Bun's. Needs `chromium` and `firefox` on the
 * path; not in CI.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { type EngineNumbers, engineNumbers } from "../test/engines.ts";

/** Milliseconds a browser has to start, work the numbers out and post them. */
const WAIT_MS = 120_000;

/** Firefox's first start, quiet: no welcome, no telemetry, no updates. */
const FIREFOX_PREFS = {
  "browser.shell.checkDefaultBrowser": false,
  "browser.aboutwelcome.enabled": false,
  "datareporting.policy.dataSubmissionEnabled": false,
  "toolkit.telemetry.reportingpolicy.firstRun": false,
  "app.update.enabled": false,
  "extensions.update.enabled": false,
};

/** How each browser is started headless on a page, with a profile of its own in `home`. */
const BROWSERS: Readonly<Record<string, (home: string, url: string) => string[]>> = {
  chromium: (home, url) => [
    "chromium",
    "--headless=new",
    `--user-data-dir=${home}`,
    "--no-first-run",
    "--disable-extensions",
    "--disable-background-networking",
    url,
  ],
  firefox: (home, url) => {
    const prefs = Object.entries(FIREFOX_PREFS).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${v});`);
    writeFileSync(join(home, "user.js"), prefs.join("\n"));
    return ["firefox", "--headless", "--no-remote", "--profile", home, url];
  },
};

/** What a page posted, read: its numbers, or why it failed. */
function read(text: string): EngineNumbers | string {
  const said: unknown = JSON.parse(text);
  if (typeof said !== "object" || said === null) return text;
  if ("error" in said) return String(said.error);
  if (!("alone" in said && typeof said.alone === "number" && "near" in said && typeof said.near === "number"))
    return text;
  return { alone: said.alone, near: said.near, ms: "ms" in said && typeof said.ms === "number" ? said.ms : -1 };
}

/** One browser's numbers, from the page served at `site`, with a profile in `temp`; or why it gave none. */
async function inBrowser(name: string, site: string, temp: string, seed: number): Promise<EngineNumbers | string> {
  const posted = Promise.withResolvers<string>();
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === "/seed") return new Response(String(seed));
      if (path === "/result" && req.method === "POST") {
        posted.resolve(await req.text());
        return new Response();
      }
      const file = Bun.file(join(site, path === "/" ? "engines.html" : path));
      return (await file.exists()) ? new Response(file) : new Response(null, { status: 404 });
    },
  });
  const home = mkdtempSync(join(temp, `${name}-`));
  const start = BROWSERS[name];
  if (start === undefined) throw new Error(`No browser ${name}.`);
  let browser: ReturnType<typeof Bun.spawn>;
  try {
    browser = Bun.spawn(start(home, server.url.href), { stdout: "ignore", stderr: "ignore" });
  } catch (error) {
    await server.stop(true);
    return `${name} could not start: ${String(error)}`;
  }
  const late = setTimeout(() => posted.resolve(JSON.stringify({ error: `nothing came in ${WAIT_MS} ms` })), WAIT_MS);
  try {
    // What the page posted is read; a browser that ended first said nothing to read.
    const said = await Promise.race([
      posted.promise.then((text) => ({ text })),
      browser.exited.then((code) => ({ code })),
    ]);
    return "text" in said ? read(said.text) : `${name} exited ${said.code} before the page said anything`;
  } finally {
    clearTimeout(late);
    browser.kill();
    await browser.exited;
    await server.stop(true);
  }
}

/** The page, built for a browser into `site`. */
async function build(site: string): Promise<void> {
  writeFileSync(
    join(site, "engines.html"),
    '<!doctype html><meta charset="utf-8"><title>Engines</title><script type="module" src="./engines-page.js"></script>',
  );
  const built = await Bun.build({
    entrypoints: [join(import.meta.dir, "engines-page.ts")],
    outdir: site,
    target: "browser",
  });
  if (!built.success) throw new Error(built.logs.map((entry) => entry.message).join("\n"));
}

/** A line of one engine's numbers. */
const line = (name: string, n: EngineNumbers | string, same: boolean): string =>
  typeof n === "string"
    ? `${name.padEnd(9)} failed: ${n}`
    : `${name.padEnd(9)} alone ${String(n.alone).padStart(10)}  near ${String(n.near).padStart(10)}  ${String(n.ms).padStart(6)} ms  ${same ? "same" : "DIFFERS"}`;

if (import.meta.main) {
  const { values } = parseArgs({ args: process.argv.slice(2), options: { seed: { type: "string" } } });
  // The country's seed (`packages/country`, which this package may not import).
  const seed = Number(values.seed ?? 14);
  const temp = mkdtempSync(join(tmpdir(), "land-engines-"));
  try {
    await build(temp);
    const bun = await engineNumbers(seed);
    console.log(`seed 7 alone, seed ${seed} near its capital`);
    console.log(line("bun", bun, true));
    let ok = true;
    for (const name of Object.keys(BROWSERS)) {
      // oxlint-disable-next-line no-await-in-loop -- one browser at a time, so each has the machine to itself.
      const n = await inBrowser(name, temp, temp, seed);
      const same = typeof n !== "string" && n.alone === bun.alone && n.near === bun.near;
      ok &&= same;
      console.log(line(name, n, same));
    }
    process.exitCode = ok ? 0 : 1;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
