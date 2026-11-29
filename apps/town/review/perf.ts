/**
 * Repeatable performance probe and soak runner for Guild Town and The Little Raid, in both headless
 * Chromium (CDP) and headless Firefox (WebDriver BiDi), against a local `apps/api/test/play.ts`.
 *
 * Usage (from repo root):
 *   bun apps/town/review/perf.ts [options]
 *
 * Options:
 *   --suite <all|town|raid|soak-town|soak-raid|under-door>  Which suite to run (default: all)
 *   --browser <chromium|firefox|both>                       Which browser(s) (default: both)
 *   --throttle <1|4>                              Chromium CPU throttle factor (default: 1)
 *   --sample <seconds>                            Focused sample duration (default: 6)
 *   --soak <seconds>                              Soak duration (default: 300)
 *   --profile                                     Collect V8 CPU profile top functions in Chromium
 *   --json <file>                                 Write structured results JSON
 */
/* oxlint-disable no-await-in-loop -- scenarios run sequentially in real time */
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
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
const MIRRORS = hasFlag("--mirrors");
const JSON_OUT = flag("--json", "");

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
  const tab = kind === "chromium" ? await launchChromium(1280, 760) : await launchFirefox(1280, 760);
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
  }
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

// ---------- Town scenarios ----------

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
  // 1. First load + town alone (--crowd 0) + door open (real works & real raid)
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

    // Door open -> real Works (measures tap to Works first frame)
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

    // Close Works door
    await runMeasured(tab, "town-door-close-works", async () => {
      await tab.eval(`window.town.leave()`);
      const until = Date.now() + 10_000;
      while (Date.now() < until) {
        if ((await tab.eval<string>("window.town.door()")) === "town") break;
        await Bun.sleep(50);
      }
      await Bun.sleep(1000);
    });

    // Door open -> real Raid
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

  // 2. Town with 8+ walking players (--crowd 8) + standin door (isolates town's own cost under open door) + settings + Discord sizing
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

    // Walk around town while 8+ others walk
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

    // Under an open stand-in door: isolates town's own background cost (frames, timers, sockets, layout/paint)
    await tab.eval(`window.town.inside('works')`);
    {
      const until = Date.now() + 15_000;
      while (Date.now() < until) {
        if ((await tab.eval<string>("window.town.door()")) === "inside") break;
        await Bun.sleep(50);
      }
      // Let closing/opening animations settle completely.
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

    // Close stand-in door and verify instant wake
    await runMeasured(tab, "town-door-wake", async () => {
      await tab.eval(`window.town.leave()`);
      const until = Date.now() + 10_000;
      while (Date.now() < until) {
        if ((await tab.eval<string>("window.town.door()")) === "town") break;
        await Bun.sleep(50);
      }
      await Bun.sleep(1200);
    });

    // Settings menu + panels ("Who is about", Quests, Treasury)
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

    // Discord Activity frame sizing (1066x600 focused, then unfocused -> 20fps rest)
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

// ---------- Raid scenarios ----------

async function stageCrowdedRaid(tab: ProbeTab): Promise<Record<string, unknown>> {
  // Endless Wilds at room 24 gives max level (9 chairs) + crowded foe party + plenty of acorns & items.
  await tab.eval(`window.raid.taught()`);
  await tab.eval(`window.raid.endless('wilds', 24, 500)`);
  await tab.eval(`window.raid.items({ thorn: 15, plume: 15, glowcap: 15, bark: 15, chestnut: 15 })`);
  await tab.eval(`window.raid.plan()`);
  await tab.eval(`window.raid.settled()`);
  // Fill every open board chair up to level and hand out combined items so late-game fights hit full complexity.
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
  // 1. First load of shipped battler/index.html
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

  // 2. Crowded solo raid + 8-seat live table + stage changes + skip + watch again + Discord sizing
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
        // Hover across board & items while measuring planning frames.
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

    // Start crowded fight (measures playsAsKept -> resolveFight + openPlayback + run-in)
    await runMeasured(tab, "raid-fight-start", async () => {
      await tab.eval(`window.raid.fight()`);
      await Bun.sleep(1500);
      return { state: await tab.eval("window.raid.state()") };
    });

    // Crowded fight running at 1x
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

    // Crowded fight running at 4x (stresses stepFight + tally + fx)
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

    // Carry on to next room, plan, start a fight, then test Skip (playOut + fightsheet played)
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

    // Carry on, clear any room picks, test Last Fight sheet (fightsheet.played), then Watch Again (againOf -> resolveFight)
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

      // Return to front page, open endless return card, click Watch it again (#back-watch)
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
      // Wait for the watched fight's 0.7s finish pause to return to planning before going to front.
      {
        const until = Date.now() + 5000;
        while (Date.now() < until && (await tab.eval<string>("window.raid.state().mode")) !== "plan") {
          await Bun.sleep(100);
        }
      }
    }

    // 3. 8-seat live table: advance to active mid-game crowded spar room, measure plan, scouting, stage changes, fight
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

    // Discord Activity frame sizing: 1066x600 focused & unfocused, plus 480x360 PiP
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

// ---------- Soaks ----------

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
          // Solo crowded round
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
        } catch {
          // Ignore.
        }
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
      } catch {
        // Ignore.
      }
    }
    await sim.catch(() => {});
    await tab.close();
    await server.stop();
  }
}

// ---------- main ----------

const work = mkdtempSync(join(tmpdir(), "leaf-perf-site-"));
try {
  const siteReal = join(work, "real");
  const siteStandin = join(work, "standin");
  const siteReview = join(work, "review");
  mkdirSync(siteReal, { recursive: true });
  mkdirSync(siteStandin, { recursive: true });
  mkdirSync(siteReview, { recursive: true });

  console.log(`Building pages into ${work} (machine load: ${machineLoad()})...`);
  buildApp(join(ROOT, "apps/town"), "index.html", join(siteReal, "town"));
  buildApp(join(ROOT, "apps/works"), "index.html", join(siteReal, "works"));
  buildApp(join(ROOT, "apps/battler"), "index.html", join(siteReal, "battler"));

  cpSync(join(siteReal, "town"), join(siteStandin, "town"), { recursive: true });
  buildApp(join(ROOT, "apps/town"), "review/standin/index.html", join(siteStandin, "works"));
  cpSync(join(siteReal, "battler"), join(siteStandin, "battler"), { recursive: true });

  cpSync(join(siteReal, "town"), join(siteReview, "town"), { recursive: true });
  cpSync(join(siteReal, "works"), join(siteReview, "works"), { recursive: true });
  buildApp(join(ROOT, "apps/battler"), "review/index.html", join(siteReview, "battler"));

  console.log(
    `Running suite=${SUITE} browser=${BROWSER_ARG} throttle=${THROTTLE}x sample=${SAMPLE_SEC}s soak=${SOAK_SEC}s`,
  );

  for (const browser of BROWSERS) {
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
