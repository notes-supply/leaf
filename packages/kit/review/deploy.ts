import { mkdtempSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { testBrowser } from "../tools/browser.ts";

const tmp = process.env["TMPDIR"] ?? join(homedir(), ".cache");
const root = join(import.meta.dir, "..", "..", "..");

const given = process.argv[2] === "--freeze" ? undefined : process.argv[2];
const site = given ?? mkdtempSync(join(tmp, "leaf-deploy-pages-"));
const freezeOnly = process.argv.includes("--freeze");
if (given === undefined) {
  const built = Bun.spawnSync([process.execPath, "packages/kit/tools/build-pages.ts", site], {
    cwd: root,
    stdout: "inherit",
    stderr: "inherit",
  });
  if (built.exitCode !== 0) process.exit(1);
}

interface Case {
  readonly name: string;
  readonly page: string;
  readonly missing: "css" | "js";
  readonly fails: number;
  readonly kept?: boolean;
  /** The page comes with a script from another origin that cannot be loaded, as a proxy's beacon is put in it. */
  readonly foreign?: boolean;
  readonly expect: { readonly loads: number; readonly updating: boolean; readonly reports: number };
}

const UPDATING = "Leaf is updating. Reload in a moment.";
const CASES: Case[] = [
  {
    name: "nothing missing",
    page: "battler",
    missing: "css",
    fails: 0,
    expect: { loads: 1, updating: false, reports: 0 },
  },
  ...["battler", "town", "works"].flatMap((page): Case[] => [
    {
      name: `${page}: styles missing once`,
      page,
      missing: "css",
      fails: 1,
      expect: { loads: 2, updating: false, reports: 0 },
    },
    {
      name: `${page}: styles missing twice`,
      page,
      missing: "css",
      fails: 99,
      expect: { loads: 2, updating: true, reports: 1 },
    },
    {
      name: `${page}: script missing once`,
      page,
      missing: "js",
      fails: 1,
      expect: { loads: 2, updating: false, reports: 0 },
    },
    {
      name: `${page}: script missing twice`,
      page,
      missing: "js",
      fails: 99,
      expect: { loads: 2, updating: true, reports: 1 },
    },
  ]),
  ...["town", "works"].map((page): Case => ({
    name: `${page}: a script from elsewhere that cannot be loaded`,
    page,
    missing: "css",
    fails: 0,
    foreign: true,
    expect: { loads: 1, updating: false, reports: 0 },
  })),
  {
    name: "battler: styles missing once, the 404 kept a year",
    page: "battler",
    missing: "css",
    fails: 1,
    kept: true,
    expect: { loads: 2, updating: false, reports: 0 },
  },
];

function serve(c: Case | null) {
  const seen = { loads: 0, asks: 0, cookie: false, reports: [] as unknown[] };
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/v1/game/page-errors") {
        seen.cookie ||= request.headers.has("cookie");
        seen.reports.push(await request.json());
        return new Response(null, { status: 204 });
      }
      if (!path.startsWith("/play/"))
        return new Response("no", { status: 404, headers: { "cache-control": "no-store" } });
      const rest = path.slice("/play/".length);
      if (!c && rest === "activity/")
        return new Response(
          '<iframe style="position:fixed;inset:0;border:0" src="../town/?frame_id=test&instance_id=test"></iframe>',
          { headers: { "content-type": "text/html" } },
        );
      if (!c && (rest === "town/" || rest === "works/")) {
        const town = rest === "town/";
        const contents = town
          ? '<div id="door"><iframe class="door-frame" src="../works/"></iframe></div>'
          : `<button aria-label="Back to town" onclick="parent.document.querySelector('iframe').remove()">Private label</button>
             <script>onpagehide=()=>{const end=performance.now()+9000;while(performance.now()<end){}}</script>`;
        return new Response(
          `<script src="../guard.js" data-guard data-page="${town ? "town" : "works"}" data-version="fixture" data-build="${"a".repeat(40)}"></script>${contents}`,
          { headers: { "content-type": "text/html", "set-cookie": "test=1; Path=/" } },
        );
      }
      const file = Bun.file(join(site, rest.endsWith("/") ? `${rest}index.html` : rest));
      if (c && rest === `${c.page}/`) seen.loads++;
      if (c && rest.startsWith(`${c.page}/index-`) && rest.endsWith(`.${c.missing}`) && seen.asks++ < c.fails) {
        const keep = c.kept ? "public, max-age=31536000, immutable" : "no-store";
        return Response.json({ code: "not_found" }, { status: 404, headers: { "cache-control": keep } });
      }
      if (!(await file.exists())) return new Response("no", { status: 404, headers: { "cache-control": "no-store" } });
      if (c?.foreign && rest === `${c.page}/`) {
        const beacon = '<script defer src="http://127.0.0.1:9/beacon.min.js/v0"></script>';
        return new Response((await file.text()).replace("</body>", `${beacon}</body>`), {
          headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" },
        });
      }
      const hashed = /\/index-[0-9a-z]+\.(js|css)$/.test(path);
      return new Response(file, {
        headers: { "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache" },
      });
    },
  });
  return { server, seen };
}

const { browser, home, port } = testBrowser({
  engine: "chromium",
  args: ["--disable-extensions", "about:blank"],
});
process.on("exit", () => {
  browser.kill();
  rmSync(home, { recursive: true, force: true });
  if (given === undefined) rmSync(site, { recursive: true, force: true });
});

const field = (x: unknown, key: string): unknown =>
  typeof x === "object" && x !== null ? Reflect.get(x, key) : undefined;

async function tab(tries = 80): Promise<string> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
    const address = field(await res.json(), "webSocketDebuggerUrl");
    if (typeof address !== "string") throw new Error("no socket address");
    return address;
  } catch (e) {
    if (tries <= 0) throw e;
    await Bun.sleep(100);
    return tab(tries - 1);
  }
}

async function open(): Promise<{ send: (method: string, params?: object) => Promise<unknown>; close: () => void }> {
  const ws = new WebSocket(await tab());
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const pending = new Map<number, (v: unknown) => void>();
  ws.addEventListener("message", (e) => {
    const msg: unknown = JSON.parse(String(e.data));
    const n = field(msg, "id");
    if (typeof n === "number") pending.get(n)?.(field(msg, "result"));
  });
  const send = (method: string, params: object = {}) =>
    new Promise<unknown>((resolve) => {
      const n = ++id;
      pending.set(n, resolve);
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  return { send, close: () => ws.close() };
}

const READ = `(() => ({
  said: document.body ? document.body.innerText.trim().slice(0, 80) : "",
  styled: [...document.styleSheets].some((s) => { try { return s.cssRules.length > 100; } catch { return false; } }),
  hidden: getComputedStyle(document.documentElement).visibility === "hidden",
}))()`;

async function check(c: Case): Promise<boolean> {
  const { server, seen } = serve(c);
  const { send, close } = await open();
  await send("Network.enable");
  await send("Network.clearBrowserCache");
  await send("Page.enable");
  await send("Page.navigate", { url: `http://127.0.0.1:${server.port}/play/${c.page}/` });
  await Bun.sleep(6000);
  const read = field(
    field(await send("Runtime.evaluate", { expression: READ, returnByValue: true }), "result"),
    "value",
  );
  const said = field(read, "said");
  const styled = field(read, "styled") === true;
  const updating = said === UPDATING;
  const assets = seen.reports.filter((r) => field(r, "kind") === "assets");
  const ok =
    seen.loads === c.expect.loads &&
    updating === c.expect.updating &&
    assets.length === c.expect.reports &&
    field(read, "hidden") === false &&
    (updating || c.missing === "js" || styled);
  const what = updating ? "says Leaf is updating" : styled ? "styled" : "UNSTYLED";
  console.log(`${ok ? "ok  " : "FAIL"} ${c.name}: loaded ${seen.loads}x, ${what}, ${assets.length} report(s)`);
  for (const r of assets) console.log(`       ${JSON.stringify(r)}`);
  await send("Page.navigate", { url: "about:blank" });
  close();
  await server.stop(true);
  return ok;
}

// A busy pagehide on the outgoing frame must not prevent the parent worker's report.
async function freezeCheck(): Promise<boolean> {
  const { server, seen } = serve(null);
  const { send, close } = await open();
  try {
    await send("Page.bringToFront");
    await send("Page.navigate", { url: `http://127.0.0.1:${server.port}/play/activity/` });
    await Bun.sleep(1400);
    const at = { x: 40, y: 28, button: "left", clickCount: 1 };
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...at });
    const up = send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at });
    await Bun.sleep(6500);
    const [report] = seen.reports;
    await up;
    await send("Runtime.evaluate", { expression: "document.readyState" });
    const ok =
      seen.reports.length === 1 &&
      !seen.cookie &&
      field(report, "kind") === "freeze" &&
      field(report, "press") === "town" &&
      field(report, "view") === "yard" &&
      field(report, "page") === "works" &&
      field(report, "presses") === 1 &&
      field(report, "build") === "a".repeat(40) &&
      !JSON.stringify(report).includes("Private");
    console.log(ok ? "One Works report during a frozen frame close" : "Missing or invalid frame close report");
    if (freezeOnly) await send("Browser.close");
    return ok;
  } finally {
    close();
    await server.stop(true);
  }
}

let failed = (await freezeCheck()) ? 0 : 1;
for (const c of freezeOnly ? [] : CASES) {
  // oxlint-disable-next-line no-await-in-loop -- one case at a time: each waits a while on its page
  if (!(await check(c))) failed++;
}
console.log(failed === 0 ? "Every case did as it should." : `${failed} case(s) did not.`);
// The profile goes once Chromium has let go of it.
if (!freezeOnly) browser.kill();
await browser.exited;
process.exit(failed === 0 ? 0 : 1);
