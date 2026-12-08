/* oxlint-disable no-await-in-loop -- a run is one step after another, in time */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = new URL("../../..", import.meta.url).pathname;
const [roundsText = "5", downText = "15", portText = "4100"] = process.argv.slice(2);
const rounds = Number(roundsText);
const downMs = Number(downText) * 1000;
const port = Number(portText);
if (!Number.isInteger(rounds) || rounds < 1 || !(downMs >= 0) || !Number.isInteger(port)) {
  console.error("Usage: bun apps/town/review/reconnect.ts [rounds] [down-seconds] [port]");
  process.exit(2);
}
const origin = `http://127.0.0.1:${port}`;
const work = mkdtempSync(join(tmpdir(), "town-reconnect-"));

const built = Bun.spawnSync(["bun", "build", "index.html", "--outdir", join(work, "public", "town"), "--minify"], {
  cwd: join(ROOT, "apps/town"),
  stdout: "ignore",
  stderr: "inherit",
});
if (built.exitCode !== 0) throw new Error("the town did not build");

let leaf: ReturnType<typeof Bun.spawn> | null = null;

function startLeaf(): void {
  leaf = Bun.spawn(["bun", join(ROOT, "apps/api/test/play.ts"), String(port), join(work, "public")], {
    cwd: ROOT,
    stdout: "ignore",
    stderr: "ignore",
  });
}

async function stopLeaf(): Promise<void> {
  const was = leaf;
  leaf = null;
  if (!was) return;
  was.kill("SIGTERM");
  await was.exited;
}

async function healthy(within = 60_000): Promise<number> {
  const until = Date.now() + within;
  while (Date.now() < until) {
    try {
      const res = await fetch(`${origin}/healthz`, { signal: AbortSignal.timeout(500) });
      if (res.ok) return Date.now();
    } catch {}
    await Bun.sleep(20);
  }
  throw new Error("Leaf did not answer /healthz");
}

const RECORD = `(() => {
  if (window.__wire) return "recording";
  const log = (window.__wire = []);
  const Real = WebSocket;
  window.WebSocket = class extends Real {
    constructor(url, protocols) {
      super(url, protocols);
      const e = { made: Date.now(), opened: null, welcomed: null, closed: null, code: null };
      log.push(e);
      this.addEventListener("open", () => { e.opened = Date.now(); });
      this.addEventListener("message", (m) => {
        if (e.welcomed === null && typeof m.data === "string" && m.data.includes('"welcome"')) e.welcomed = Date.now();
      });
      this.addEventListener("close", (c) => { e.closed = Date.now(); e.code = c.code; });
    }
  };
  return "recording";
})()`;

const OPEN = `new Promise((resolve) => {
  const t = setInterval(() => {
    if (window.town?.link().state?.at === "in" && window.town.link().you !== null) { clearInterval(t); resolve("open"); }
  }, 10);
})`;

const ROUND = `new Promise((resolve) => {
  const log = window.__wire;
  const from = log.length;
  let down = null;
  const t = setInterval(() => {
    if (down === null && window.town.link().state?.at !== "in") down = Date.now();
    if (down === null) return;
    const tries = log.slice(from);
    const ok = tries.find((e) => e.welcomed !== null);
    if (!ok) return;
    clearInterval(t);
    resolve({ down, opened: ok.opened, welcomed: ok.welcomed, tries: tries.map((e) => [e.made, e.opened, e.closed, e.code]) });
  }, 5);
})`;

const steps = [
  ["size", 1280, 760],
  ["eval", RECORD],
  ["eval", OPEN],
  ...Array.from({ length: rounds }, () => ["eval", ROUND]),
];
const stepsPath = join(work, "steps.json");
await Bun.write(stepsPath, JSON.stringify(steps));

startLeaf();
await healthy();

const page = `${origin}/sign-in?return_to=${encodeURIComponent(`${origin}/play/town/`)}`;
const drive = Bun.spawn(["bun", join(ROOT, "packages/kit/tools/drive.ts"), page, join(work, "shots"), stepsPath], {
  cwd: ROOT,
  stdout: "pipe",
  stderr: "inherit",
});

async function* lines(stream: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let held = "";
  for await (const chunk of stream) {
    held += decoder.decode(chunk, { stream: true });
    let at = held.indexOf("\n");
    while (at >= 0) {
      yield held.slice(0, at);
      held = held.slice(at + 1);
      at = held.indexOf("\n");
    }
  }
  if (held !== "") yield held;
}
const said = lines(drive.stdout);
async function next(): Promise<unknown> {
  const line = await said.next();
  if (line.done) throw new Error("the driver stopped early");
  return JSON.parse(line.value);
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const num = (v: unknown): number => (typeof v === "number" ? v : NaN);

try {
  if ((await next()) !== "recording") throw new Error("the page is not being watched");
  if ((await next()) !== "open") throw new Error("the page never got into the room");
  const results: { opened: number; welcomed: number; tries: number }[] = [];
  for (let round = 1; round <= rounds; round++) {
    await stopLeaf();
    const stopped = Date.now();
    await Bun.sleep(Math.max(0, stopped + downMs - Date.now()));
    startLeaf();
    const back = await healthy();
    const r = await next();
    if (!isRecord(r) || !Array.isArray(r.tries)) throw new Error(`no round: ${JSON.stringify(r)}`);
    const opened = num(r.opened) - back;
    const welcomed = num(r.welcomed) - back;
    const away = Array.isArray(r.tries) ? r.tries.length : 0;
    results.push({ opened, welcomed, tries: away });
    const after = r.tries
      .map((t: unknown) => (Array.isArray(t) ? num(t[0]) - num(r.down) : NaN))
      .map((ms: number) => (ms / 1000).toFixed(2));
    console.log(
      `round ${round}: open ${(opened / 1000).toFixed(2)} s and welcomed ${(welcomed / 1000).toFixed(2)} s after Leaf answered /healthz ` +
        `(down ${((back - stopped) / 1000).toFixed(1)} s; ${away} tries, made at ${after.join(", ")} s after the drop)`,
    );
  }
  const opens = results.map((r) => r.opened / 1000);
  console.log(
    `open after Leaf answered: ${opens.map((s) => s.toFixed(2)).join(", ")} s; ` +
      `median ${opens.toSorted((a, b) => a - b)[Math.floor(opens.length / 2)]?.toFixed(2)} s, worst ${Math.max(...opens).toFixed(2)} s`,
  );
} finally {
  const ended = await Promise.race([drive.exited.then(() => true), Bun.sleep(5000).then(() => false)]);
  if (!ended) {
    drive.kill();
    await drive.exited;
    Bun.spawnSync(["pkill", "-f", `grove-drive-[0-9]+-${drive.pid}`]);
  }
  await stopLeaf();
  rmSync(work, { recursive: true, force: true });
}
