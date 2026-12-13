/** From the repo root: bun apps/works/review/check-renderer.ts. Requires Chromium with SwiftShader. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { Scope } from "@sequoia-leaf/kit/scope.ts";

const app = resolve(import.meta.dir, "..");

async function run(site: string, profile: string, backend: "swiftshader" | "canvas"): Promise<void> {
  const result = Promise.withResolvers<string>();
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === "/result" && req.method === "POST") {
        result.resolve(await req.text());
        return new Response();
      }
      const file = Bun.file(join(site, path === "/" ? "index.html" : path));
      return (await file.exists()) ? new Response(file) : new Response(null, { status: 404 });
    },
  });
  const sc = new Scope();
  const flags =
    backend === "canvas"
      ? ["--disable-gpu", "--disable-webgl"]
      : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  try {
    const chromium = Bun.spawn(
      [
        "chromium",
        "--headless=new",
        // Silent: a test browser never plays the game's sounds on the desk it runs beside.
        "--mute-audio",
        ...flags,
        "--disable-extensions",
        "--disable-background-networking",
        "--no-first-run",
        "--window-size=900,630",
        "--user-data-dir=" + profile,
        server.url.href + "?expect=" + backend,
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
    try {
      sc.after(30_000, () => result.resolve("Timed out waiting for the yard"));
      const message = await Promise.race([result.promise, chromium.exited.then((code) => "Chromium exited " + code)]);
      if (message !== "ok") throw Error(backend + ": " + message);
      console.log(backend + " drew the ground, mill, belt and brick");
    } finally {
      chromium.kill();
      await chromium.exited;
    }
  } finally {
    sc.close();
    await server.stop(true);
  }
}

const temp = mkdtempSync(join(tmpdir(), "works-renderer-"));
try {
  const site = join(temp, "site");
  const build = await Bun.build({
    entrypoints: [join(app, "index.html")],
    outdir: site,
    minify: true,
    plugins: [
      {
        name: "works-review-page",
        setup(builder) {
          builder.onLoad({ filter: /index\.html$/ }, async ({ path }) => ({
            contents: (await Bun.file(path).text()).replace("./src/main.ts", "./review/renderer.ts"),
            loader: "html",
          }));
        },
      },
    ],
  });
  if (!build.success) throw new Error(build.logs.map((entry) => entry.message).join("\n"));
  await run(site, join(temp, "swiftshader"), "swiftshader");
  await run(site, join(temp, "canvas"), "canvas");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
