/* oxlint-disable no-await-in-loop -- scenarios run sequentially in real time */
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  type AllocEntry,
  type CpuProfileEntry,
  launchChromium,
  launchFirefox,
  machineLoad,
  type MetricsDelta,
  type ProbeSnapshot,
  type ProbeTab,
  type TraceSummary,
} from "./perf-drivers.ts";

const ROOT = resolve(import.meta.dir, "..", "..", "..");

function flag(name: string, fallback: string): string {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] !== undefined ? (process.argv[i + 1] ?? fallback) : fallback;
}
const hasFlag = (name: string): boolean => process.argv.includes(name);

const SUITE = flag("--suite", "all");
const BROWSER_ARG = flag("--browser", "both");
const THROTTLE = Number(flag("--throttle", "1"));
const SAMPLE_SEC = Number(flag("--sample", "6"));
const SOAK_SEC = Number(flag("--soak", "300"));
const PROFILE = hasFlag("--profile");
// Samples where the page allocates in each measured scenario, instead of where it spends time.
const ALLOC_PROFILE = hasFlag("--alloc-profile");
const MIRRORS = hasFlag("--mirrors");
const JSON_OUT = flag("--json", "");
// A town page built before (`bun build index.html --outdir <dir>`), played instead of this checkout's.
const TOWN_BUILT = flag("--town", "");
// A second built town page, played at /play/town-b/ beside --town for the `same` suite.
const TOWN_B = flag("--town-b", "");
// Chromium's ANGLE backend: `gl` on the machine's GPU, or `swiftshader` for a device with none.
const ANGLE = flag("--angle", "gl");
// Where the walk suite leaves its pictures.
const PICTURES = flag("--pictures", "");
// The size the critters suite opens at: width x height, and @dpr.
const CRITTERS_SIZE = flag("--size", "1280x760@1").split(/[x@]/).map(Number);
// How many times the `first` suite opens a fresh browser for each kind of first input.
const REPEAT = Number(flag("--repeat", "1"));

type BrowserKind = "chromium" | "firefox";
const BROWSERS: BrowserKind[] =
  BROWSER_ARG === "both" ? ["chromium", "firefox"] : BROWSER_ARG === "firefox" ? ["firefox"] : ["chromium"];

interface ScenarioResult {
  readonly scenario: string;
  readonly browser: BrowserKind;
  readonly throttle: number;
  readonly load: string;
  readonly probe: ProbeSnapshot;
  readonly trace: TraceSummary | null;
  readonly metrics: MetricsDelta | null;
  readonly profile: readonly CpuProfileEntry[];
  readonly allocs?: readonly AllocEntry[];
  readonly notes?: Record<string, unknown>;
}

const results: ScenarioResult[] = [];

function freePort(): number {
  const probe = Bun.serve({ port: 0, fetch: () => new Response(null) });
  const port = probe.port ?? 0;
  void probe.stop(true);
  return port;
}

function buildApp(cwd: string, entry: string, outdir: string): void {
  const res = Bun.spawnSync(["bun", "build", entry, "--outdir", outdir, "--minify", "--splitting"], {
    cwd,
    stdout: "ignore",
    stderr: "pipe",
  });
  if (res.exitCode !== 0) {
    throw new Error(`Build failed for ${cwd}/${entry}:\n${res.stderr.toString()}`);
  }
}

async function waitForOutput(stream: ReadableStream<Uint8Array>, needle: string): Promise<void> {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new Error(`play.ts exited before "${needle}":\n${text}`);
    text += dec.decode(value, { stream: true });
    if (text.includes(needle)) {
      reader.releaseLock();
      return;
    }
  }
}

interface PlayServer {
  readonly origin: string;
  stop(): Promise<void>;
}

async function startPlay(publicDir: string, extraArgs: readonly string[] = []): Promise<PlayServer> {
  const port = freePort();
  const proc = Bun.spawn(
    ["bun", join(ROOT, "apps/api/test/play.ts"), String(port), publicDir, "--dice", "1", ...extraArgs],
    {
      cwd: ROOT,
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  if (!(proc.stdout instanceof ReadableStream)) throw new Error("play.ts has no stdout");
  await waitForOutput(proc.stdout, "Leaf is playing");
  return {
    origin: `http://127.0.0.1:${port}`,
    async stop() {
      proc.kill("SIGTERM");
      await proc.exited;
    },
  };
}

async function openBrowser(kind: BrowserKind): Promise<ProbeTab> {
  const angle =
    ANGLE === "swiftshader" ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [`--use-angle=${ANGLE}`];
  const tab = kind === "chromium" ? await launchChromium(1280, 760, angle) : await launchFirefox(1280, 760);
  if (kind === "chromium" && THROTTLE > 1) await tab.setThrottle(THROTTLE);
  return tab;
}

function printResult(r: ScenarioResult): void {
  const p = r.probe;
  const t = r.trace;
  const m = r.metrics;
  const parts = [
    `[${r.browser}${r.throttle > 1 ? ` ${r.throttle}x` : ""}] ${r.scenario}`,
    `load=[${r.load}]`,
    `raf=${p.rafCount} (${p.fps}fps)`,
    `work(med/p99/max)=${p.work.median}/${p.work.p99}/${p.work.worst}ms`,
    `gap(p99/max)=${p.gap.p99}/${p.gap.worst}ms`,
    `jsMs/s=${p.msPerSec}`,
  ];
  if (p.allocBytesPerFrame.samples > 0) {
    parts.push(
      `alloc/f=${Math.round(p.allocBytesPerFrame.median / 1024)}KB(avg ${Math.round(p.allocBytesPerFrame.mean / 1024)}KB,gc=${p.allocBytesPerFrame.gcDrops})`,
    );
  }
  if (m) {
    parts.push(
      `cdpTask/s=${m.taskMsPerSec}ms(script=${m.scriptMs},lay=${m.layoutMs}/${m.layouts},sty=${m.styleMs}/${m.styles},heap=${m.heapMb}MB)`,
    );
  }
  if (t) {
    parts.push(`tasks(>16/>33/>50/max)=${t.over16}/${t.over33}/${t.over50}/${t.worstMs}ms main/s=${t.mainMsPerSec}ms`);
    parts.push(`gc=${t.gcCount}(${t.gcMs}ms)`);
  }
  parts.push(`gaps>50=${p.gapOver50}`);
  if (p.ws.count > 0) parts.push(`ws=${p.ws.count}(${p.ws.totalMs}ms,max=${p.ws.maxMs}ms)`);
  if (p.sse.count > 0) parts.push(`sse=${p.sse.count}(${p.sse.totalMs}ms,max=${p.sse.maxMs}ms)`);
  if (p.timers.count > 0) parts.push(`timers=${p.timers.count}(${p.timers.totalMs}ms,max=${p.timers.maxMs}ms)`);
  console.log(parts.join(" | "));
  if (t && t.topTasks.length > 0) {
    const shown = t.topTasks
      .slice(0, 6)
      .map((x) => `${x.durMs}ms(${x.top})`)
      .join("; ");
    console.log(`    long tasks: ${shown}`);
  }
  if (p.loaf.length > 0) {
    const shown = p.loaf
      .slice(-5)
      .map((x) => `${x.dur}ms[${x.scripts}]`)
      .join("; ");
    console.log(`    LoAF: ${shown}`);
  }
  if (r.allocs && r.allocs.length > 0) {
    console.log(
      `    allocs: ${r.allocs
        .slice(0, 10)
        .map((x) => `${x.fn}=${x.kb}KB`)
        .join(", ")}`,
    );
  }
  if (r.profile.length > 0) {
    const top = r.profile
      .slice(0, 8)
      .map((x) => `${x.fn}=${x.selfMs}ms`)
      .join(", ");
    console.log(`    CPU top: ${top}`);
  }
  if (r.notes && Object.keys(r.notes).length > 0) {
    console.log(`    notes: ${JSON.stringify(r.notes)}`);
  }
}

async function runMeasured(
  tab: ProbeTab,
  scenario: string,
  fn: () => Promise<Record<string, unknown> | void>,
  opts: { trace?: boolean; profile?: boolean; reset?: boolean; minTaskMs?: number; alloc?: boolean } = {},
): Promise<ScenarioResult> {
  const { trace = true, profile = PROFILE, reset = true, minTaskMs = THROTTLE > 1 ? 33 : 16, alloc = false } = opts;
  if (reset) await tab.resetProbe();
  let notes: Record<string, unknown> | undefined;
  let traceRes: TraceSummary | null = null;
  let metricsRes: MetricsDelta | null = null;
  let profRes: readonly CpuProfileEntry[] = [];
  let allocRes: readonly AllocEntry[] = [];

  const inner = async (): Promise<void> => {
    const out = await fn();
    if (out) notes = out;
  };
  const withMetrics = async (): Promise<void> => {
    const m = await tab.measureMetrics(inner);
    metricsRes = m.metrics;
  };
  const withTrace = async (): Promise<void> => {
    if (trace) {
      const tr = await tab.trace(withMetrics, minTaskMs);
      traceRes = tr.trace;
    } else {
      await withMetrics();
    }
  };
  if (profile && tab.browser === "chromium") {
    const pr = await tab.cpuProfile(withTrace);
    profRes = pr.top;
  } else if (ALLOC_PROFILE && tab.browser === "chromium") {
    const ar = await tab.allocProfile(withTrace);
    allocRes = ar.top;
  } else {
    await withTrace();
  }
  let probe = await tab.readProbe();
  if (alloc && tab.browser === "chromium") {
    await tab.eval("window.__perf?.setAlloc(true)");
    await Bun.sleep(1200);
    const allocBytesPerFrame = await tab.eval<ProbeSnapshot["allocBytesPerFrame"]>("window.__perf.readAlloc()");
    await tab.eval("window.__perf?.setAlloc(false)");
    probe = { ...probe, allocBytesPerFrame };
  }
  const res: ScenarioResult = {
    scenario,
    browser: tab.browser,
    throttle: tab.browser === "chromium" ? THROTTLE : 1,
    load: machineLoad(),
    probe,
    trace: traceRes,
    metrics: metricsRes,
    profile: profRes,
    allocs: allocRes,
    ...(notes ? { notes } : {}),
  };
  results.push(res);
  printResult(res);
  return res;
}

const signInUrl = (origin: string, path: string): string => {
  const full = new URL(path, origin);
  if (MIRRORS) full.searchParams.set("mirrors", "1");
  return `${origin}/sign-in?return_to=${encodeURIComponent(full.href)}`;
};

async function dismissArrival(tab: ProbeTab): Promise<void> {
  await tab.eval(`(() => {
    if (window.town) window.town.enter();
    const b = document.querySelector('#arrival .k-btn');
    if (b) b.click();
  })()`);
  await Bun.sleep(600);
}

async function waitForTownLive(tab: ProbeTab): Promise<void> {
  const until = Date.now() + 15_000;
  while (Date.now() < until) {
    const ok = await tab.eval<boolean>(`Boolean(window.town && window.town.link().state?.at === 'in')`);
    if (ok) return;
    await Bun.sleep(100);
  }
}

async function runTownSuite(browser: BrowserKind, siteReal: string, siteStandin: string): Promise<void> {
  const aloneServer = await startPlay(siteReal, ["--crowd", "0"]);
  let tab = await openBrowser(browser);
  try {
    await runMeasured(
      tab,
      "town-load",
      async () => {
        const loadMs = await tab.go(signInUrl(aloneServer.origin, "/play/town/"), "Boolean(window.town)");
        await Bun.sleep(500);
        return { loadMs };
      },
      { reset: false, minTaskMs: 16 },
    );
    await dismissArrival(tab);
    await waitForTownLive(tab);

    await runMeasured(
      tab,
      "town-alone",
      async () => {
        await Bun.sleep(SAMPLE_SEC * 1000);
      },
      { alloc: true },
    );

    await runMeasured(
      tab,
      "town-door-open-works",
      async () => {
        await tab.eval(`(() => { window.town.tp(380, 145); window.town.inside('works'); })()`);
        const until = Date.now() + 20_000;
        while (Date.now() < until) {
          const st = await tab.eval<string>(`window.town.door()`);
          if (st === "inside") break;
          await Bun.sleep(50);
        }
        await Bun.sleep(1500);
        return { doorState: await tab.eval<string>("window.town.door()") };
      },
      { minTaskMs: 16 },
    );

    await runMeasured(tab, "town-door-close-works", async () => {
      await tab.eval(`window.town.leave()`);
      const until = Date.now() + 10_000;
      while (Date.now() < until) {
        if ((await tab.eval<string>("window.town.door()")) === "town") break;
        await Bun.sleep(50);
      }
      await Bun.sleep(1000);
    });

    await runMeasured(
      tab,
      "town-door-open-raid",
      async () => {
        await tab.eval(`window.town.inside('table')`);
        const until = Date.now() + 20_000;
        while (Date.now() < until) {
          if ((await tab.eval<string>("window.town.door()")) === "inside") break;
          await Bun.sleep(50);
        }
        await Bun.sleep(1500);
        return { doorState: await tab.eval<string>("window.town.door()") };
      },
      { minTaskMs: 16 },
    );
    await tab.eval(`window.town.leave()`);
    await Bun.sleep(1000);
  } finally {
    await tab.close();
    await aloneServer.stop();
  }

  const crowdServer = await startPlay(siteStandin, ["--crowd", "8"]);
  tab = await openBrowser(browser);
  try {
    await tab.go(signInUrl(crowdServer.origin, "/play/town/"), "Boolean(window.town)");
    await dismissArrival(tab);
    await waitForTownLive(tab);
    await Bun.sleep(1200);

    await runMeasured(
      tab,
      "town-crowd-8-still",
      async () => {
        await Bun.sleep(SAMPLE_SEC * 1000);
        const others = await tab.eval<number>("window.town.players().length");
        return { liveOthers: others };
      },
      { alloc: true },
    );

    await runMeasured(
      tab,
      "town-crowd-8-walk",
      async () => {
        const pts: readonly [number, number][] = [
          [240, 210],
          [380, 195],
          [170, 240],
          [310, 260],
        ];
        const end = Date.now() + SAMPLE_SEC * 1000;
        let i = 0;
        while (Date.now() < end) {
          const pt = pts[i++ % pts.length] ?? [240, 210];
          await tab.eval(`window.town.walk(${pt[0]}, ${pt[1]})`);
          await Bun.sleep(1500);
        }
        return { liveOthers: await tab.eval<number>("window.town.players().length") };
      },
      { alloc: true },
    );

    await tab.eval(`window.town.inside('works')`);
    {
      const until = Date.now() + 15_000;
      while (Date.now() < until) {
        if ((await tab.eval<string>("window.town.door()")) === "inside") break;
        await Bun.sleep(50);
      }
      await Bun.sleep(1200);
    }
    await runMeasured(
      tab,
      "town-under-door-standin",
      async () => {
        await Bun.sleep(Math.max(SAMPLE_SEC, 8) * 1000);
        return {
          doorState: await tab.eval<string>("window.town.door()"),
          linkState: await tab.eval("window.town.link()"),
        };
      },
      { minTaskMs: 16 },
    );

    await runMeasured(tab, "town-door-wake", async () => {
      await tab.eval(`window.town.leave()`);
      const until = Date.now() + 10_000;
      while (Date.now() < until) {
        if ((await tab.eval<string>("window.town.door()")) === "town") break;
        await Bun.sleep(50);
      }
      await Bun.sleep(1200);
    });

    await runMeasured(tab, "town-panels-settings", async () => {
      await tab.eval(`window.town.about()`);
      await Bun.sleep(1200);
      await tab.eval(`window.town.open('quests')`);
      await Bun.sleep(1000);
      await tab.eval(`window.town.open('treasury')`);
      await Bun.sleep(1000);
      await tab.eval(`window.town.close()`);
      await tab.eval(`document.querySelector('#corner [aria-label="Settings"]')?.click()`);
      await Bun.sleep(1000);
      await tab.key("Escape");
      await Bun.sleep(800);
    });

    await tab.size(1066, 600);
    await runMeasured(tab, "town-discord-focused", async () => {
      await Bun.sleep(SAMPLE_SEC * 1000);
    });
    await tab.setFocused(false);
    await Bun.sleep(2200);
    await runMeasured(tab, "town-discord-unfocused", async () => {
      await Bun.sleep(SAMPLE_SEC * 1000);
    });
    await tab.setFocused(true);
  } finally {
    await tab.close();
    await crowdServer.stop();
  }
}

async function stageCrowdedRaid(tab: ProbeTab): Promise<Record<string, unknown>> {
  await tab.eval(`window.raid.taught()`);
  await tab.eval(`window.raid.endless('wilds', 24, 500)`);
  await tab.eval(`window.raid.items({ thorn: 15, plume: 15, glowcap: 15, bark: 15, chestnut: 15 })`);
  await tab.eval(`window.raid.plan()`);
  await tab.eval(`window.raid.settled()`);
  await tab.eval(`(async () => {
    const r = window.raid;
    const kinds = ['barrowgnome', 'glorp', 'mossmote', 'emberkit', 'moth', 'finch', 'kettle', 'slug', 'chickaree'];
    let k = 0;
    while ((r.copy()?.board.filter(Boolean).length ?? 0) < (r.copy()?.level ?? 9) && k < kinds.length) {
      const id = await r.give(kinds[k++], 3);
      if (id >= 0) await r.plan();
    }
    await r.settled();
    const rackItems = ['thorn', 'plume', 'glowcap', 'bark', 'chestnut'];
    let ri = 0;
    for (const p of r.copy()?.board.filter(Boolean) ?? []) {
      for (let g = 0; g < 6; g++) {
        const cur = r.copy()?.board.find((x) => x && x.id === p.id);
        if (!cur || cur.items.length >= 3) break;
        const it = rackItems[ri++ % rackItems.length];
        try { r.hand(it, p.id); await r.settled(); } catch { break; }
      }
    }
    await r.settled();
  })()`);
  await Bun.sleep(600);
  const info = await tab.eval<Record<string, unknown>>(`(() => {
    const r = window.raid.copy();
    return {
      room: r?.room,
      level: r?.level,
      board: r?.board.filter(Boolean).length ?? 0,
      bench: r?.bench.filter(Boolean).length ?? 0,
      foes: r?.foe.figures.length ?? 0,
      itemsHeld: [...(r?.board ?? []), ...(r?.bench ?? [])].filter(Boolean).reduce((n, p) => n + p.items.length, 0),
    };
  })()`);
  return info;
}

async function runRaidSuite(browser: BrowserKind, siteReal: string, siteReview: string): Promise<void> {
  const realServer = await startPlay(siteReal, ["--crowd", "0"]);
  let tab = await openBrowser(browser);
  try {
    await runMeasured(
      tab,
      "raid-load",
      async () => {
        const loadMs = await tab.go(
          signInUrl(realServer.origin, "/play/battler/"),
          "Boolean(document.querySelector('#view') && (document.querySelector('#modal')?.children.length ?? 0) > 0)",
        );
        await Bun.sleep(500);
        return { loadMs };
      },
      { reset: false, minTaskMs: 16 },
    );
  } finally {
    await tab.close();
    await realServer.stop();
  }

  const revServer = await startPlay(siteReview, ["--crowd", "0"]);
  tab = await openBrowser(browser);
  try {
    await tab.go(signInUrl(revServer.origin, "/play/battler/"), "Boolean(window.raid && window.tables)");
    await Bun.sleep(500);
    const staged = await stageCrowdedRaid(tab);

    await runMeasured(
      tab,
      "raid-plan-crowded",
      async () => {
        const end = Date.now() + SAMPLE_SEC * 1000;
        let step = 0;
        while (Date.now() < end) {
          await tab.move(420 + (step % 5) * 90, 240 + (step % 3) * 65);
          step++;
          await Bun.sleep(250);
        }
        return staged;
      },
      { alloc: true },
    );

    await runMeasured(tab, "raid-fight-start", async () => {
      await tab.eval(`window.raid.fight()`);
      await Bun.sleep(1500);
      return { state: await tab.eval("window.raid.state()") };
    });

    await tab.eval(`window.raid.speed(1)`);
    await runMeasured(
      tab,
      "raid-fight-crowded-1x",
      async () => {
        await Bun.sleep(SAMPLE_SEC * 1000);
        return { fight: await tab.eval("window.raid.state().fight") };
      },
      { alloc: true },
    );

    await tab.eval(`window.raid.speed(4)`);
    await runMeasured(tab, "raid-fight-crowded-4x", async () => {
      const end = Date.now() + SAMPLE_SEC * 1000;
      while (Date.now() < end) {
        const mode = await tab.eval<string>("window.raid.state().mode");
        if (mode !== "fight") break;
        await Bun.sleep(200);
      }
      return { state: await tab.eval("window.raid.state()") };
    });

    await tab.eval(`(() => { if (window.raid.state().mode === 'after') window.raid.carry(); })()`);
    await Bun.sleep(500);
    await tab.eval(`window.raid.settled()`);
    const modeNow = await tab.eval<string>("window.raid.state().mode");
    if (modeNow !== "plan") await stageCrowdedRaid(tab);
    else {
      await tab.eval(`window.raid.plan()`);
      await tab.eval(`window.raid.settled()`);
    }
    await tab.eval(`window.raid.speed(1)`);
    await tab.eval(`window.raid.fight()`);
    await Bun.sleep(800);
    await runMeasured(tab, "raid-fight-skip", async () => {
      await tab.eval(`document.getElementById('skip')?.click()`);
      await Bun.sleep(1200);
      return { mode: await tab.eval<string>("window.raid.state().mode") };
    });

    await tab.eval(`(() => { if (window.raid.state().mode === 'after') window.raid.carry(); })()`);
    await Bun.sleep(500);
    await tab.eval(`(async () => {
      await window.raid.settled();
      for (let i = 0; i < 6 && window.raid.state().choice; i++) {
        await window.raid.send({ do: 'choose', option: 0 });
        await window.raid.settled();
      }
    })()`);
    if ((await tab.eval<string>("window.raid.state().mode")) === "plan") {
      await runMeasured(tab, "raid-last-fight-sheet", async () => {
        const sheet = await tab.eval<string>(`window.raid.last()`);
        await Bun.sleep(800);
        await tab.eval(`window.raid.last()`);
        await Bun.sleep(300);
        return { sheet };
      });

      await tab.eval(`window.raid.to('front')`);
      await Bun.sleep(400);
      await tab.eval(`document.getElementById('carryon-endless')?.click()`);
      await Bun.sleep(400);
      await runMeasured(tab, "raid-watch-again", async () => {
        await tab.eval(`document.getElementById('back-watch')?.click()`);
        await Bun.sleep(1500);
        return { mode: await tab.eval<string>("window.raid.state().mode") };
      });
      await tab.eval(`document.getElementById('skip')?.click()`);
      {
        const until = Date.now() + 5000;
        while (Date.now() < until && (await tab.eval<string>("window.raid.state().mode")) !== "plan") {
          await Bun.sleep(100);
        }
      }
    }

    await tab.eval(`window.raid.to('front')`);
    await Bun.sleep(500);
    await tab.eval(`document.querySelector('#k-ways-to-play-versus')?.click()`);
    await Bun.sleep(500);
    await tab.eval(`document.querySelector('#live-open')?.click()`);
    await Bun.sleep(600);
    await tab.eval(`document.querySelector('#live-start')?.click()`);
    {
      const until = Date.now() + 8000;
      while (Date.now() < until && (await tab.eval<string>("window.tables.state()")) === "no table") {
        await Bun.sleep(100);
      }
    }
    await tab.eval(`(async () => {
      await window.tables.to('spar');
      await window.tables.plan();
      await window.tables.settled();
    })()`);
    await Bun.sleep(600);

    await runMeasured(
      tab,
      "raid-live-8seat-plan-scout",
      async () => {
        await Bun.sleep(2000);
        for (const seat of [1, 2, 3, 4, 0]) {
          await tab.eval(`window.tables.scout(${seat})`);
          await Bun.sleep(600);
        }
        return { live: await tab.eval<string>("window.tables.state()") };
      },
      { alloc: true },
    );

    await runMeasured(tab, "raid-live-8seat-stage-to-fight", async () => {
      await tab.eval(`window.tables.next()`);
      await Bun.sleep(Math.min(SAMPLE_SEC, 5) * 1000);
      return { live: await tab.eval<string>("window.tables.state()") };
    });

    await runMeasured(tab, "raid-live-8seat-stage-to-plan", async () => {
      await tab.eval(`window.tables.next()`);
      await Bun.sleep(2000);
      return { live: await tab.eval<string>("window.tables.state()") };
    });

    await tab.size(1066, 600);
    await runMeasured(tab, "raid-discord-focused", async () => {
      await Bun.sleep(SAMPLE_SEC * 1000);
    });
    await tab.setFocused(false);
    await Bun.sleep(2200);
    await runMeasured(tab, "raid-discord-unfocused", async () => {
      await Bun.sleep(SAMPLE_SEC * 1000);
    });
    await tab.setFocused(true);
    await tab.size(480, 360);
    await runMeasured(tab, "raid-discord-pip", async () => {
      await Bun.sleep(Math.min(SAMPLE_SEC, 4) * 1000);
    });
  } finally {
    await tab.close();
    await revServer.stop();
  }
}

async function runTownSoak(browser: BrowserKind, siteReal: string): Promise<void> {
  const server = await startPlay(siteReal, ["--crowd", "8"]);
  const tab = await openBrowser(browser);
  try {
    await tab.go(signInUrl(server.origin, "/play/town/"), "Boolean(window.town)");
    await dismissArrival(tab);
    await waitForTownLive(tab);
    await Bun.sleep(1000);

    await runMeasured(
      tab,
      `soak-town-${SOAK_SEC}s`,
      async () => {
        const end = Date.now() + SOAK_SEC * 1000;
        let cycle = 0;
        const pts: readonly [number, number][] = [
          [240, 210],
          [380, 195],
          [175, 235],
          [300, 260],
        ];
        while (Date.now() < end) {
          const phase = cycle % 6;
          if (phase === 0) {
            const pt = pts[cycle % pts.length] ?? [240, 210];
            await tab.eval(`window.town.walk(${pt[0]}, ${pt[1]})`);
            await Bun.sleep(3000);
          } else if (phase === 1) {
            await tab.eval(`window.town.about()`);
            await Bun.sleep(2000);
            await tab.eval(`window.town.open('quests')`);
            await Bun.sleep(1500);
            await tab.eval(`window.town.close()`);
          } else if (phase === 2) {
            await tab.eval(`document.querySelector('#corner [aria-label="Settings"]')?.click()`);
            await Bun.sleep(1500);
            await tab.key("Escape");
            await Bun.sleep(1000);
          } else if (phase === 3) {
            await tab.eval(`window.town.inside('table')`);
            const until = Date.now() + 12_000;
            while (Date.now() < until && (await tab.eval<string>("window.town.door()")) !== "inside")
              await Bun.sleep(100);
            await Bun.sleep(4000);
            await tab.eval(`window.town.leave()`);
            const backUntil = Date.now() + 8000;
            while (Date.now() < backUntil && (await tab.eval<string>("window.town.door()")) !== "town")
              await Bun.sleep(100);
            await Bun.sleep(1500);
          } else if (phase === 4) {
            await tab.eval(`window.town.camp.go()`);
            await Bun.sleep(4000);
            await tab.eval(`window.town.camp.town()`);
            await Bun.sleep(4000);
          } else {
            await tab.eval(`window.town.inside('works')`);
            const until = Date.now() + 12_000;
            while (Date.now() < until && (await tab.eval<string>("window.town.door()")) !== "inside")
              await Bun.sleep(100);
            await Bun.sleep(4000);
            await tab.eval(`window.town.leave()`);
            const backUntil = Date.now() + 8000;
            while (Date.now() < backUntil && (await tab.eval<string>("window.town.door()")) !== "town")
              await Bun.sleep(100);
            await Bun.sleep(1500);
          }
          cycle++;
        }
        return { cycles: cycle, errors: tab.errors.length };
      },
      { minTaskMs: THROTTLE > 1 ? 33 : 16 },
    );
  } finally {
    await tab.close();
    await server.stop();
  }
}

async function runRaidSoak(browser: BrowserKind, siteReview: string): Promise<void> {
  const server = await startPlay(siteReview, ["--crowd", "0"]);
  const tab = await openBrowser(browser);
  try {
    await tab.go(signInUrl(server.origin, "/play/battler/"), "Boolean(window.raid && window.tables)");
    await Bun.sleep(600);
    await stageCrowdedRaid(tab);

    await runMeasured(
      tab,
      `soak-raid-${SOAK_SEC}s`,
      async () => {
        const end = Date.now() + SOAK_SEC * 1000;
        let rounds = 0;
        while (Date.now() < end) {
          const mode = await tab.eval<string>("window.raid.state().mode");
          if (mode === "after") {
            await tab.eval("window.raid.carry()");
            await Bun.sleep(500);
          } else if (mode === "front" || mode === "over") {
            await stageCrowdedRaid(tab);
          } else if (mode === "plan") {
            await tab.eval("window.raid.plan()");
            await tab.eval("window.raid.settled()");
            await tab.eval(`document.querySelector('#corner [aria-label="Settings"]')?.click()`);
            await Bun.sleep(600);
            await tab.key("Escape");
            await Bun.sleep(400);
            await tab.eval(`window.raid.speed(${rounds % 2 === 0 ? 1 : 4})`);
            await tab.eval("window.raid.fight()");
            const fightEnd = Date.now() + 12_000;
            while (Date.now() < Math.min(end, fightEnd)) {
              const m = await tab.eval<string>("window.raid.state().mode");
              if (m !== "fight") break;
              if (rounds % 3 === 2 && Date.now() > fightEnd - 9000) {
                await tab.eval("document.getElementById('skip')?.click()");
              }
              await Bun.sleep(300);
            }
            rounds++;
          } else {
            await Bun.sleep(400);
          }
        }
        return { rounds, errors: tab.errors.length };
      },
      { minTaskMs: THROTTLE > 1 ? 33 : 16 },
    );
  } finally {
    await tab.close();
    await server.stop();
  }
}

const SIM_CROWD = [
  "thistledown",
  "brackenfoot",
  "hollyhock",
  "larkspur",
  "cobblestep",
  "dewberry",
  "nettlebrook",
  "rushlight",
] as const;

async function runUnderDoorSoak(browser: BrowserKind, siteStandin: string): Promise<void> {
  const server = await startPlay(siteStandin, ["--busy", "--crowd", "8", "--at", "works:4:1,table:4:1,grove:2"]);
  const tab = await openBrowser(browser);
  const simState = { stop: false };
  const sockets = new Set<WebSocket>();
  const wsUrl = server.origin.replace(/^http/, "ws");
  const sim = (async () => {
    let round = 0;
    while (!simState.stop) {
      round++;
      const wave: WebSocket[] = [];
      for (let i = 0; i < SIM_CROWD.length && !simState.stop; i++) {
        const bearer = `as-${SIM_CROWD[i]}`;
        try {
          const ws: WebSocket = Reflect.construct(WebSocket, [
            `${wsUrl}/v1/game/live?room=town`,
            { headers: { Authorization: `Bearer ${bearer}` } },
          ]);
          sockets.add(ws);
          wave.push(ws);
          await fetch(`${server.origin}/v1/game/presence`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
            body: JSON.stringify({ place: i % 2 === 0 ? "town" : "works", stay: true, device: "desktop" }),
          });
        } catch {
          // Ignore shutdown races.
        }
        await Bun.sleep(400);
      }
      await fetch(`${server.origin}/test/play/pulls`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: [{ leaf: 50 + round * 5 }] }),
      }).catch(() => {});
      await Bun.sleep(4000);
      for (const ws of wave) {
        try {
          ws.close();
        } catch {}
        sockets.delete(ws);
        await Bun.sleep(250);
      }
      await Bun.sleep(2000);
    }
  })();
  try {
    await tab.go(signInUrl(server.origin, "/play/town/"), "Boolean(window.town)");
    await dismissArrival(tab);
    await tab.eval(`document.querySelector("#about")?.click()`);
    await Bun.sleep(300);
    await tab.eval(`document.querySelector('#dock button[aria-label="Quest board"]')?.click()`);
    await Bun.sleep(300);
    await tab.eval(`(() => { window.town.tp(380, 145); window.town.inside('works'); })()`);
    const until = Date.now() + 15_000;
    while (Date.now() < until && (await tab.eval<string>("window.town.door()")) !== "inside") await Bun.sleep(50);
    await Bun.sleep(800);

    const windows = Math.max(1, Math.round(SOAK_SEC / 30));
    for (let w = 0; w < windows; w++) {
      await runMeasured(
        tab,
        `under-door-w${w + 1}-of-${windows}`,
        async () => {
          await Bun.sleep(15_000);
          if (w === 1) await tab.size(1100, 700);
          if (w === 2) await tab.size(1280, 760);
          await Bun.sleep(15_000);
          return { door: await tab.eval<string>("window.town.door()") };
        },
        { minTaskMs: 4 },
      );
    }
  } finally {
    simState.stop = true;
    for (const ws of sockets) {
      try {
        ws.close();
      } catch {}
    }
    await sim.catch(() => {});
    await tab.close();
    await server.stop();
  }
}

/** The key walks' start: the clear stretch of street found first, which the camera follows along. */
const WALK_FROM = { x: 165, y: 214 };

/** Finds a row the player can walk 2.5 s to the right along, off the clock, and starts the walks there. */
async function findStreet(tab: ProbeTab): Promise<void> {
  const found = await tab.eval<{ y: number; walked: number }>(`(() => {
    let best = { y: 0, walked: 0 };
    for (let y = 140; y <= 330; y += 3) {
      window.town.tp(${WALK_FROM.x}, y);
      const at = window.town.me();
      if (Math.abs(at.y - y) > 1 || Math.abs(at.x - ${WALK_FROM.x}) > 1) continue;
      const f = window.town.follow(60, 2.5, 0);
      const walked = (f.x.at(-1) ?? 0) - (f.x[0] ?? 0);
      if (walked > best.walked) best = { y, walked };
    }
    return best;
  })()`);
  WALK_FROM.y = found.y;
  console.log(`street y=${found.y} walked ${Math.round(found.walked)}px in 2.5s from x=${WALK_FROM.x}`);
}
const STEADY_AFTER_MS = 800;

const hundredths = (v: number): number => Math.round(v * 100) / 100;

// In milliseconds: the longest step the town takes in one frame (kit pace's STEP_MOST); a longer frame falls behind
// the clock, so a straight line in time no longer fits it.
const STEP_MOST_MS = 50;

/**
 * How far each sample strays from the straight line through its four neighbours each side, in pixels. With
 * `capped`, samples whose neighbourhood holds a frame longer than the town's longest step are left out.
 */
function strays(t: readonly number[], x: readonly number[], capped = false): { worst: number; p95: number; n: number } {
  const off: number[] = [];
  const K = 4;
  for (let i = K; i < t.length - K; i++) {
    let long = false;
    for (let j = i - K; j < i + K; j++) if ((t[j + 1] ?? 0) - (t[j] ?? 0) > STEP_MOST_MS + 0.5) long = true;
    if (capped && long) continue;
    let st = 0;
    let sx = 0;
    let stt = 0;
    let stx = 0;
    const n = 2 * K;
    for (let j = i - K; j <= i + K; j++) {
      if (j === i) continue;
      const tj = (t[j] ?? 0) - (t[i] ?? 0);
      const xj = x[j] ?? 0;
      st += tj;
      sx += xj;
      stt += tj * tj;
      stx += tj * xj;
    }
    const slope = (n * stx - st * sx) / Math.max(1e-9, n * stt - st * st);
    const at = (sx - slope * st) / n;
    off.push(Math.abs((x[i] ?? 0) - at));
  }
  const sorted = off.toSorted((a, b) => a - b);
  return {
    worst: hundredths(sorted.at(-1) ?? 0),
    p95: hundredths(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
    n: sorted.length,
  };
}

/** Frame-to-frame steps, in pixels: how many frames moved by each amount. */
function steps(x: readonly number[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 1; i < x.length; i++) {
    const k = String(Math.round(((x[i] ?? 0) - (x[i - 1] ?? 0)) * 10) / 10);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

/** Answers a newcomer's guide with Later once it has walked over, if one comes. */
const GUIDE_LATER = `new Promise((done) => {
  const t0 = Date.now();
  const look = () => {
    const b = document.querySelector('[data-guide="later"]');
    if (b) {
      b.click();
      done("later");
    } else if (Date.now() - t0 > 6000) done("no guide");
    else setTimeout(look, 100);
  };
  look();
})`;

async function openTown(tab: ProbeTab, origin: string, query = ""): Promise<void> {
  await tab.go(signInUrl(origin, `/play/town/${query}`), "Boolean(window.town)");
  await dismissArrival(tab);
  await waitForTownLive(tab);
  await Bun.sleep(800);
  // A newcomer's guide would walk about in the pictures: say Later to it.
  await tab.eval(GUIDE_LATER);
  await Bun.sleep(200);
}

async function keyWalk(tab: ProbeTab, key: string, ms: number): Promise<void> {
  await tab.keyDown(key);
  await Bun.sleep(ms);
  await tab.keyUp(key);
}

interface Judder {
  readonly view: string;
  readonly z: number;
  readonly dpr: number;
  readonly frames: number;
  readonly walked: number;
  readonly you: { readonly x: ReturnType<typeof strays>; readonly y: ReturnType<typeof strays> };
  readonly ground: { readonly x: ReturnType<typeof strays>; readonly y: ReturnType<typeof strays> };
  /** Frames longer than the town's longest step, and the strays away from them. */
  readonly longFrames: number;
  readonly youShort: ReturnType<typeof strays>;
  readonly groundShort: ReturnType<typeof strays>;
  readonly youSteps: Record<string, number>;
  readonly groundSteps: Record<string, number>;
  /** Each steady frame: its time (ms), and where the player and a ground point were drawn (canvas px). */
  readonly series: { readonly t: number[]; readonly you: number[]; readonly ground: number[] };
}

/** Walks right with the arrow key and reads where each frame drew the player and the ground. */
async function judder(tab: ProbeTab, view: string): Promise<Judder> {
  await tab.eval(`window.town.tp(${WALK_FROM.x}, ${WALK_FROM.y})`);
  await Bun.sleep(1200);
  await tab.eval("window.town.track(true)");
  const t0 = await tab.eval<number>("performance.now()");
  await keyWalk(tab, "ArrowRight", 2400);
  const t1 = await tab.eval<number>("performance.now()");
  await tab.eval("window.town.track(false)");
  const got = await tab.eval<{ z: number; dpr: number; frames: number[] }>("window.town.tracked()");
  const rows: number[][] = [];
  for (let i = 0; i + 5 <= got.frames.length; i += 5) rows.push(got.frames.slice(i, i + 5));
  const steady = rows.filter((r) => (r[0] ?? 0) > t0 + STEADY_AFTER_MS && (r[0] ?? 0) < t1 - 50);
  if (steady.length === 0) throw new Error(`no frames tracked while walking (${rows.length} in all)`);
  const col = (k: number): number[] => steady.map((r) => r[k] ?? 0);
  const t = col(0);
  const youX = col(3);
  const youY = col(4);
  const groundX = col(1).map((v) => -v);
  const groundY = col(2).map((v) => -v);
  return {
    view,
    z: got.z,
    dpr: got.dpr,
    frames: steady.length,
    walked: Math.round(((youX.at(-1) ?? 0) - (youX[0] ?? 0) - ((groundX.at(-1) ?? 0) - (groundX[0] ?? 0))) / got.z),
    you: { x: strays(t, youX), y: strays(t, youY) },
    ground: { x: strays(t, groundX), y: strays(t, groundY) },
    longFrames: t.filter((v, i) => i > 0 && v - (t[i - 1] ?? 0) > STEP_MOST_MS + 0.5).length,
    youShort: strays(t, youX, true),
    groundShort: strays(t, groundX, true),
    youSteps: steps(youX),
    groundSteps: steps(groundX),
    series: {
      t: t.map((v) => Math.round(v - (t[0] ?? 0))),
      you: youX.map((v) => v - (youX[0] ?? 0)),
      ground: groundX.map((v) => v - (groundX[0] ?? 0)),
    },
  };
}

const VIEWS = [
  { name: "z2-dpr1", w: 1280, h: 760, dpr: 1, query: "?zoom=2" },
  { name: "z2-dpr2", w: 1280, h: 760, dpr: 2, query: "?zoom=2" },
  { name: "1440p-dpr1", w: 2560, h: 1440, dpr: 1, query: "" },
  { name: "1440p-dpr2", w: 1280, h: 720, dpr: 2, query: "" },
] as const;

// The game clock well past any page's own, so names and fades start the picture settled.
const POSE = { x: 240, y: 214, t: 100_000 } as const;

async function runWalkSuite(browser: BrowserKind, site: string): Promise<void> {
  const tag = `${browser}${ANGLE === "gl" || browser === "firefox" ? "" : `-${ANGLE}`}`;
  const alone = await startPlay(site, ["--crowd", "0"]);
  let tab = await openBrowser(browser);
  const now = Math.floor(Date.now() / 60_000) * 60_000;
  try {
    for (const v of VIEWS) {
      await tab.size(v.w, v.h, v.dpr);
      await openTown(tab, alone.origin, v.query);
      if (v === VIEWS[0]) await findStreet(tab);
      const j = await judder(tab, v.name);
      console.log(`[${tag}] judder ${JSON.stringify({ ...j, series: undefined })}`);
      results.push({
        scenario: `judder-${v.name}`,
        browser,
        throttle: 1,
        load: machineLoad(),
        probe: await tab.readProbe(),
        trace: null,
        metrics: null,
        profile: [],
        notes: { ...j },
      });
      if (v.dpr === 2 && v.query === "?zoom=2") continue;
      await tab.eval(`window.town.pose(${POSE.x}, ${POSE.y}, ${POSE.t}, ${now})`);
      await Bun.sleep(400);
      const pic = await tab.eval<{ w: number; h: number; hashes: number[] }>("window.town.picture(64)");
      if (PICTURES) {
        mkdirSync(PICTURES, { recursive: true });
        writeFileSync(join(PICTURES, `still-${tag}-${v.name}.png`), await tab.screenshot());
        const canvas = await tab.eval<string>(`document.querySelector("#view").toDataURL("image/png")`);
        writeFileSync(join(PICTURES, `canvas-${tag}-${v.name}.png`), Buffer.from(canvas.split(",")[1] ?? "", "base64"));
      }
      results.push({
        scenario: `still-picture-${v.name}`,
        browser,
        throttle: 1,
        load: machineLoad(),
        probe: await tab.readProbe(),
        trace: null,
        metrics: null,
        profile: [],
        notes: { ...pic, now },
      });
      console.log(
        `[${tag}] still-picture-${v.name} ${pic.w}x${pic.h} hash=${pic.hashes.reduce((a, b) => (a * 31 + b) >>> 0, 7)}`,
      );
      await tab.eval("window.town.hold(false)");
    }

    await tab.size(2560, 1440, 1);
    await openTown(tab, alone.origin);
    const curves: Record<string, { x: number[]; lag: number[] }> = {};
    for (const hz of [30, 60, 144]) {
      await tab.eval(`window.town.tp(${WALK_FROM.x}, ${WALK_FROM.y})`);
      curves[hz] = await tab.eval<{ x: number[]; lag: number[] }>(`window.town.follow(${hz}, 1.5, 1)`);
      const c = curves[hz];
      const at = Math.round(1.5 * hz) - 1;
      console.log(
        `[${tag}] follow ${hz}Hz walked=${Math.round((c?.x[at] ?? 0) - (c?.x[0] ?? 0))}px lagWalking=${Math.round((c?.lag[at] ?? 0) * 100) / 100}px lagAfter0.25s=${Math.round((c?.lag[at + Math.round(0.25 * hz)] ?? 0) * 100) / 100}px`,
      );
    }
    results.push({
      scenario: "camera-follow",
      browser,
      throttle: 1,
      load: machineLoad(),
      probe: await tab.readProbe(),
      trace: null,
      metrics: null,
      profile: [],
      notes: { curves },
    });

    await tab.eval(`window.town.tp(${POSE.x}, ${POSE.y})`);
    await Bun.sleep(1500);
    const changes = await tab.eval<Record<string, unknown>>("window.town.changes(120)");
    console.log(`[${tag}] still town changes ${JSON.stringify(changes)}`);
    await runMeasured(
      tab,
      "town-still-1440p",
      async () => {
        await tab.eval("window.__perf?.setAlloc(true)");
        await Bun.sleep(SAMPLE_SEC * 1000);
        const alloc = await tab.eval<ProbeSnapshot["allocBytesPerFrame"]>("window.__perf.readAlloc()");
        await tab.eval("window.__perf?.setAlloc(false)");
        return { changes, alloc };
      },
      { minTaskMs: 16 },
    );
  } finally {
    await tab.close();
    await alone.stop();
  }

  const crowd = await startPlay(site, ["--crowd", "8"]);
  tab = await openBrowser(browser);
  try {
    await openTown(tab, crowd.origin);
    await Bun.sleep(1200);
    await runMeasured(tab, "town-crowd-8-walk", async () => {
      await tab.eval("window.__perf?.setAlloc(true)");
      const pts: readonly [number, number][] = [
        [240, 210],
        [380, 195],
        [170, 240],
        [310, 260],
      ];
      const end = Date.now() + SAMPLE_SEC * 1000;
      let i = 0;
      while (Date.now() < end) {
        const pt = pts[i++ % pts.length] ?? [240, 210];
        await tab.eval(`window.town.walk(${pt[0]}, ${pt[1]})`);
        await Bun.sleep(1500);
      }
      const alloc = await tab.eval<ProbeSnapshot["allocBytesPerFrame"]>("window.__perf.readAlloc()");
      await tab.eval("window.__perf?.setAlloc(false)");
      return { liveOthers: await tab.eval<number>("window.town.players().length"), alloc };
    });

    await tab.size(2560, 1440, 1);
    await Bun.sleep(600);
    await runMeasured(tab, "town-keys-walk-1440p", async () => {
      await tab.eval(`window.town.tp(${WALK_FROM.x}, ${WALK_FROM.y})`);
      await Bun.sleep(300);
      await tab.eval("window.__perf?.setAlloc(true)");
      const end = Date.now() + SAMPLE_SEC * 1000;
      let right = true;
      let walked = 0;
      while (Date.now() < end) {
        const from = await tab.eval<{ x: number; y: number }>("window.town.me()");
        await keyWalk(tab, right ? "ArrowRight" : "ArrowLeft", 2000);
        const to = await tab.eval<{ x: number; y: number }>("window.town.me()");
        walked += Math.abs(to.x - from.x);
        right = !right;
      }
      const alloc = await tab.eval<ProbeSnapshot["allocBytesPerFrame"]>("window.__perf.readAlloc()");
      await tab.eval("window.__perf?.setAlloc(false)");
      return { walked, liveOthers: await tab.eval<number>("window.town.players().length"), alloc };
    });
  } finally {
    await tab.close();
    await crowd.stop();
  }
}

interface FirstInput {
  /** The longest gap between frames, and the longest task, from the input to a second after it. */
  readonly gapMs: number;
  readonly taskMs: number;
  /** The longest task Chromium's trace saw in that second (0 in Firefox). */
  readonly traceMs: number;
  /** Each AudioContext the page made, when (ms after it began) and for how long it held the thread; the sounds started from the input on; each context's state and clock after. */
  readonly audio: { made: { at: number; ms: number }[]; started: number; states: string[] };
  /** The trusted key presses and pointer presses the page saw, to tell a run whose input never arrived. */
  readonly inputs: { keydown: number; pointerdown: number };
  /** How far the player walked for it, in world pixels: each 9 is a footstep's sound. */
  readonly moved: number;
  /** From the input to the first sound the page started after it, in ms; -1 for none. */
  readonly soundMs: number;
}

/** The first key press or tap of a visit, in a browser of its own, the town settled: what it holds up, and whether sound plays. */
async function firstInput(
  browser: BrowserKind,
  origin: string,
  input: "key" | "tap",
): Promise<{ first: FirstInput; probe: ProbeSnapshot }> {
  const tab = await openBrowser(browser);
  try {
    await tab.size(2560, 1440, 1);
    await openTown(tab, origin);
    await tab.eval(`window.town.tp(${POSE.x}, ${POSE.y})`);
    await Bun.sleep(2000);
    await tab.resetProbe();
    const before = await tab.eval<number>("window.__perfAudio.started");
    const from = await tab.eval<{ x: number; y: number }>("window.town.me()");
    const press = async (): Promise<void> => {
      if (input === "key") await keyWalk(tab, "ArrowLeft", 600);
      // Left of the player and inside Firefox's window, which is smaller than its viewport.
      else await tab.click(1000, 700);
      await Bun.sleep(input === "key" ? 400 : 1000);
    };
    const traced = tab.browser === "chromium" ? (await tab.trace(press, 16)).trace : (await press(), null);
    const probe = await tab.readProbe();
    const to = await tab.eval<{ x: number; y: number }>("window.town.me()");
    const { inputs, ...audio } = await tab.eval<FirstInput["audio"] & Pick<FirstInput, "inputs">>(
      `({ made: window.__perfAudio.made, started: window.__perfAudio.started - ${before}, states: window.__perfAudio.contexts.map((c) => c.state + " " + c.currentTime.toFixed(2) + "s"), inputs: window.__perfAudio.inputs })`,
    );
    const first = {
      gapMs: Math.round(probe.gap.worst),
      taskMs: Math.max(0, ...probe.longTasks.map((t) => t.dur)),
      traceMs: Math.round(traced?.worstMs ?? 0),
      audio,
      inputs,
      moved: Math.round(Math.hypot(to.x - from.x, to.y - from.y)),
      soundMs: await tab.eval<number>(
        "window.__perfAudio.soundAt ? Math.round(window.__perfAudio.soundAt - window.__perfAudio.inputAt) : -1",
      ),
    };
    return { first, probe };
  } finally {
    await tab.close();
  }
}

/** The first key press and the first tap of a visit, each in a fresh browser, `--repeat` times. */
async function runFirstSuite(browser: BrowserKind, site: string): Promise<void> {
  const tag = `${browser}${ANGLE === "gl" || browser === "firefox" ? "" : `-${ANGLE}`}`;
  const alone = await startPlay(site, ["--crowd", "0"]);
  try {
    for (let i = 0; i < REPEAT; i++) {
      for (const input of ["key", "tap"] as const) {
        const { first, probe } = await firstInput(browser, alone.origin, input);
        console.log(`[${tag}] first-${input} ${JSON.stringify(first)}`);
        results.push({
          scenario: `first-${input}`,
          browser,
          throttle: 1,
          load: machineLoad(),
          probe,
          trace: null,
          metrics: null,
          profile: [],
          notes: { ...first },
        });
      }
    }
  } finally {
    await alone.stop();
  }
}

/** A player's critters for the critters suite: a party of four at home, a bag, and one sighting on the shore. */
const CRITTERS_STAGE = [
  { fresh: true },
  {
    hollow: [
      { species: "tump", level: 14, party: true },
      { species: "smudge", level: 12, party: true },
      { species: "coo", level: 9, party: true },
      { species: "bumble", level: 10, party: true },
    ],
    bag: { clay: 9, glass: 3, amber: 6, sap: 5, honey: 2 },
    sightings: [{ species: "skitter", level: 16, place: "saltby-shore" }],
  },
];

/**
 * The Critters screen, each round in a fresh browser: opening it on the hollow, setting off on a walk (the lanes
 * of Guild Town, a habitat not yet painted) and opening a catch on the shore (another): the longest task and the
 * longest gap between frames each step holds.
 */
async function runCrittersSuite(browser: BrowserKind, site: string): Promise<void> {
  const tag = `${browser}${ANGLE === "gl" || browser === "firefox" ? "" : `-${ANGLE}`}`;
  const play = await startPlay(site, ["--crowd", "0"]);
  try {
    for (let i = 0; i < REPEAT; i++) {
      const tab = await openBrowser(browser);
      try {
        await tab.size(CRITTERS_SIZE[0] ?? 1280, CRITTERS_SIZE[1] ?? 760, CRITTERS_SIZE[2] ?? 1);
        await tab.go(signInUrl(play.origin, "/play/town/"), "Boolean(window.town)");
        const staged = await tab.eval<string>(
          `fetch('/test/play/critters', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify({ stage: CRITTERS_STAGE }))} }).then((r) => r.status + ' ' + r.statusText)`,
        );
        if (!staged.startsWith("2")) throw new Error(`staging critters: ${staged}`);
        await tab.go(signInUrl(play.origin, "/play/town/"), "Boolean(window.town)");
        await dismissArrival(tab);
        await waitForTownLive(tab);
        await tab.eval(`document.querySelector('[data-guide="close"]')?.click()`);
        await Bun.sleep(2000);
        const byStep: Record<string, { taskMs: number; gapMs: number; tasks: number[] }> = {};
        const measure = async (name: string, act: string, ms: number): Promise<void> => {
          await tab.resetProbe();
          const run = async (): Promise<void> => {
            await tab.eval(act);
            await Bun.sleep(ms);
          };
          if (PROFILE && tab.browser === "chromium") {
            const { top } = await tab.cpuProfile(run);
            console.log(`[${tag}] critters ${name} profile ${JSON.stringify(top.slice(0, 25))}`);
          } else await run();
          const probe = await tab.readProbe();
          byStep[name] = {
            taskMs: Math.max(0, ...probe.longTasks.map((t) => t.dur)),
            gapMs: Math.round(probe.gap.worst),
            tasks: probe.longTasks.map((t) => Math.round(t.dur)),
          };
          if (PICTURES) {
            mkdirSync(PICTURES, { recursive: true });
            writeFileSync(join(PICTURES, `critters-${tag}-${i}-${name}.png`), await tab.screenshot());
          }
        };
        await measure("open", "(window.town.critters(), 'open')", 4000);
        await measure(
          "walk",
          `(() => { document.querySelector('[data-tab=walk]')?.click(); setTimeout(() => document.querySelector('.cr-sheet .k-btn.wide')?.click(), 400); return 'walk'; })()`,
          5000,
        );
        await measure("catch", `(document.querySelector('.cr-sights .cr-row')?.click(), 'catch')`, 4000);
        const scene = await tab.eval<string>("document.querySelector('#critters')?.dataset.sheet ?? ''");
        console.log(`[${tag}] critters ${JSON.stringify({ steps: byStep, scene, errors: tab.errors.slice(0, 3) })}`);
        results.push({
          scenario: "critters",
          browser,
          throttle: 1,
          load: machineLoad(),
          probe: await tab.readProbe(),
          trace: null,
          metrics: null,
          profile: [],
          notes: { steps: byStep, scene },
        });
      } finally {
        await tab.close();
      }
    }
  } finally {
    await play.stop();
  }
}

const differ = (a: readonly number[], b: readonly number[]): number => a.filter((h, i) => h !== b[i]).length;

/**
 * Whether two builds draw the same standing picture: each page opened from the same play server, held at the same
 * spot and clocks, and every 32-pixel square of its canvas hashed. The first page is opened again after the second,
 * so a difference the town's own motion makes shows as a difference between the first page and itself.
 */
// A collector's pulls, as `collection.json` stages them: most figures had, some in copies, three new, five shown.
const COLLECTOR = {
  stage: [
    { fresh: true },
    {
      have: [
        "figure:emberkit",
        "figure:mossmote",
        "figure:moth",
        "figure:worm",
        "figure:finch",
        "figure:crab7",
        "figure:barrowgnome",
        "figure:peep",
        "figure:dibs",
        "figure:vi",
        "figure:kettle",
        "figure:slug",
        "figure:glorp",
        "figure:chickaree",
        "figure:jay",
        "figure:crab12",
        "figure:lanterngnome",
        "figure:flop",
        "figure:leafling",
        "figure:cindernewt",
        "figure:drizzlefrog",
        "figure:rock",
        "figure:bushgnome",
        "figure:crab23",
        "figure:crab31",
        "figure:larp",
        "figure:bhlue",
        "figure:badger",
        "figure:fogowl",
        "figure:pomp",
        "figure:crab40",
        "figure:apothecary",
        "figure:greg",
        "figure:whitefox",
        "figure:seqwawa",
        "figure:crab8",
      ],
      ago: 300,
    },
    {
      have: [
        "figure:moth",
        "figure:moth",
        "figure:moth",
        "figure:moth",
        "figure:moth",
        "figure:moth",
        "figure:worm",
        "figure:worm",
        "figure:finch",
        "figure:finch",
        "figure:finch",
        "figure:greg",
        "figure:greg",
        "figure:slug",
        "figure:badger",
        "figure:badger",
        "figure:badger",
        "figure:crab40",
        "figure:rock",
        "figure:rock",
        "figure:rock",
        "figure:rock",
      ],
      ago: 120,
    },
    { have: ["figure:flurry", "figure:ace", "headliner:penguin-month"], ago: 2, pool: "penguin-month" },
    {
      looked: 24,
      showcase: ["figure:greg", "headliner:penguin-month", "figure:moth", "figure:seqwawa", "figure:badger"],
    },
  ],
};
const SHELF = `document.querySelector(".cl-shelf")`;

// The collection as it costs to use: still, scrolled end to end, swept with the pointer, a card opened and flipped through.
async function runCollectionSuite(browser: BrowserKind, site: string): Promise<void> {
  const server = await startPlay(site, ["--crowd", "0"]);
  const tab = await openBrowser(browser);
  const ms = SAMPLE_SEC * 1000;
  try {
    await tab.size(1280, 720, 1);
    await tab.go(signInUrl(server.origin, "/play/town/"), "Boolean(window.town)");
    await tab.eval(
      `fetch("/test/play/pulls", { method: "POST", headers: { "Content-Type": "application/json" }, body: ${JSON.stringify(JSON.stringify(COLLECTOR))} }).then((r) => r.status)`,
    );
    await tab.go(signInUrl(server.origin, "/play/town/"), "Boolean(window.town)");
    await dismissArrival(tab);
    await waitForTownLive(tab);
    const opened = await tab.eval<number>(
      `new Promise((done) => { const from = performance.now(); window.town.collection(); const seen = () => (document.querySelector(".cs") ? requestAnimationFrame(() => done(Math.round(performance.now() - from))) : requestAnimationFrame(seen)); seen(); })`,
    );
    console.log(`    collection: first opened and drawn in ${opened} ms`);
    await Bun.sleep(1500);
    await runMeasured(tab, "collection: the shelf, still", () => Bun.sleep(ms));
    await runMeasured(tab, "collection: the shelf scrolled end to end", () =>
      tab.eval(
        `new Promise((done) => { const el = ${SHELF}; const far = el.scrollHeight - el.clientHeight; const from = performance.now(); const step = (t) => { const k = (t - from) / ${ms}; el.scrollTop = far * (0.5 - 0.5 * Math.cos(k * Math.PI * 4)); if (k < 1) requestAnimationFrame(step); else done(); }; requestAnimationFrame(step); })`,
      ),
    );
    await tab.eval(`${SHELF}.scrollTop = 0`);
    await runMeasured(tab, "collection: the pointer swept over the cards", async () => {
      for (let t = 0; t < ms; t += 16) {
        await tab.move(420 + ((t / 4) % 800), 200 + 260 * (0.5 + 0.5 * Math.sin(t / 700)));
        await Bun.sleep(16);
      }
    });
    await tab.eval(`document.querySelector(".cl-group[data-rarity=Treant] .cs .cc").click()`);
    await Bun.sleep(900);
    await runMeasured(tab, "collection: a card opened, still", () => Bun.sleep(ms));
    await runMeasured(tab, "collection: flipped through the cards, 5 a second", async () => {
      for (let t = 0; t < ms; t += 200) {
        await tab.key("ArrowRight");
        await Bun.sleep(200);
      }
    });
  } finally {
    await tab.close();
    await server.stop();
  }
}

async function runSameSuite(browser: BrowserKind, site: string): Promise<void> {
  const tag = `${browser}${ANGLE === "gl" || browser === "firefox" ? "" : `-${ANGLE}`}`;
  const alone = await startPlay(site, ["--crowd", "0"]);
  const tab = await openBrowser(browser);
  try {
    for (const v of VIEWS) {
      if (v.name === "z2-dpr2") continue;
      await tab.size(v.w, v.h, v.dpr);
      const now = await tab.eval<number>("Date.now()").catch(() => Date.now());
      const at = Math.floor(now / 1000) * 1000;
      const pics: { page: string; hashes: number[] }[] = [];
      for (const page of ["town", "town-b", "town"]) {
        await tab.go(signInUrl(alone.origin, `/play/${page}/${v.query}`), "Boolean(window.town)");
        await dismissArrival(tab);
        await waitForTownLive(tab);
        await tab.eval(GUIDE_LATER);
        await Bun.sleep(1500);
        await tab.eval(`window.town.pose(${POSE.x}, ${POSE.y}, ${POSE.t}, ${at})`);
        await Bun.sleep(400);
        const pic = await tab.eval<{ w: number; h: number; hashes: number[] }>("window.town.picture(32)");
        pics.push({ page, hashes: pic.hashes });
        if (PICTURES) {
          mkdirSync(PICTURES, { recursive: true });
          const canvas = await tab.eval<string>(`document.querySelector("#view").toDataURL("image/png")`);
          writeFileSync(
            join(PICTURES, `same-${tag}-${v.name}-${pics.length}-${page}.png`),
            Buffer.from(canvas.split(",")[1] ?? "", "base64"),
          );
        }
      }
      const [a1, b, a2] = pics.map((p) => p.hashes);
      const notes = {
        squares: a1?.length ?? 0,
        firstAgainstItself: differ(a1 ?? [], a2 ?? []),
        secondAgainstFirst: differ(b ?? [], a1 ?? []),
        secondAgainstFirstAgain: differ(b ?? [], a2 ?? []),
      };
      console.log(`[${tag}] same-picture-${v.name} ${JSON.stringify(notes)}`);
      results.push({
        scenario: `same-picture-${v.name}`,
        browser,
        throttle: 1,
        load: machineLoad(),
        probe: await tab.readProbe(),
        trace: null,
        metrics: null,
        profile: [],
        notes,
      });
    }
  } finally {
    await tab.close();
    await alone.stop();
  }
}

const work = mkdtempSync(join(tmpdir(), "leaf-perf-site-"));
try {
  const siteReal = join(work, "real");
  const siteStandin = join(work, "standin");
  const siteReview = join(work, "review");
  mkdirSync(siteReal, { recursive: true });
  mkdirSync(siteStandin, { recursive: true });
  mkdirSync(siteReview, { recursive: true });

  console.log(`Building pages into ${work} (machine load: ${machineLoad()})...`);
  if (SUITE === "walk" || SUITE === "same" || SUITE === "first" || SUITE === "collection" || SUITE === "critters") {
    if (TOWN_B) cpSync(resolve(TOWN_B), join(siteStandin, "town-b"), { recursive: true });
    if (TOWN_BUILT) cpSync(resolve(TOWN_BUILT), join(siteStandin, "town"), { recursive: true });
    else buildApp(join(ROOT, "apps/town"), "index.html", join(siteStandin, "town"));
    buildApp(join(ROOT, "apps/town"), "review/standin/index.html", join(siteStandin, "works"));
  } else {
    buildApp(join(ROOT, "apps/town"), "index.html", join(siteReal, "town"));
    buildApp(join(ROOT, "apps/works"), "index.html", join(siteReal, "works"));
    buildApp(join(ROOT, "apps/battler"), "index.html", join(siteReal, "battler"));

    cpSync(join(siteReal, "town"), join(siteStandin, "town"), { recursive: true });
    buildApp(join(ROOT, "apps/town"), "review/standin/index.html", join(siteStandin, "works"));
    cpSync(join(siteReal, "battler"), join(siteStandin, "battler"), { recursive: true });

    cpSync(join(siteReal, "town"), join(siteReview, "town"), { recursive: true });
    cpSync(join(siteReal, "works"), join(siteReview, "works"), { recursive: true });
    buildApp(join(ROOT, "apps/battler"), "review/index.html", join(siteReview, "battler"));
  }

  console.log(
    `Running suite=${SUITE} browser=${BROWSER_ARG} throttle=${THROTTLE}x sample=${SAMPLE_SEC}s soak=${SOAK_SEC}s`,
  );

  for (const browser of BROWSERS) {
    if (SUITE === "walk") await runWalkSuite(browser, siteStandin);
    if (SUITE === "same") await runSameSuite(browser, siteStandin);
    if (SUITE === "first") await runFirstSuite(browser, siteStandin);
    if (SUITE === "critters") await runCrittersSuite(browser, siteStandin);
    if (SUITE === "collection") await runCollectionSuite(browser, siteStandin);
    if (SUITE === "all" || SUITE === "town") await runTownSuite(browser, siteReal, siteStandin);
    if (SUITE === "all" || SUITE === "raid") await runRaidSuite(browser, siteReal, siteReview);
    if (SUITE === "soak-town") await runTownSoak(browser, siteReal);
    if (SUITE === "soak-raid") await runRaidSoak(browser, siteReview);
    if (SUITE === "under-door") await runUnderDoorSoak(browser, siteStandin);
  }

  if (JSON_OUT) {
    writeFileSync(
      resolve(JSON_OUT),
      JSON.stringify({ at: new Date().toISOString(), load: machineLoad(), results }, null, 2),
    );
    console.log(`Wrote ${JSON_OUT}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
