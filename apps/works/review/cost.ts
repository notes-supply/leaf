/**
 * One ref at a time, as pair.ts builds it. The launcher (cost-run.sh) holds a heavy slot and pins
 * the browser. Run from this checkout, without an outer lock. Two fresh launches of each timed view
 * check repeatability under load. A spread over 5% gets one retry with both slots held.
 * bun apps/works/review/cost.ts <ref> vulkan|gl|swiftshader|firefox [--world 1|10|stress] [--seconds 2]
 *     [--scene all|near|yard|stand|rest|walk|pan|large|bench|zoom|visit|door|door-walk|door-zoom|door-floor|door-city|door-hunt] [--size 1920x953] [--px 3] [--dpr 1|2]
 *     [--out dir] [--shots] [--gc] [--profile] [--uncapped] [--settle 2.5] [--exclusive]
 * --scene door-hunt times the first trail, warning, fight and pickup through the Town door.
 * --scene door-city records a walk to the inn and every zoom from close up to the whole country.
 * Add --zoom-in to start on the country map and zoom back in to street level instead.
 * --scene door --shots also captures Town and the standalone yard after recording.
 * --scene door-floor records the first jump to 16 px/tile inside Town. It seeds a slow previous
 * floor link. Firefox without parallel shader compilation then uses the CPU floor, as in play.
 * Use --size 2560x1307 --seconds 6. Browsers with parallel link keep using the card.
 * --scene bench --pieces 4836|14508|24180|48360 stages a running yard (1, 3, 5 or 10 times the
 * largest saved on 12 December). Add --rules for the page and server hour, tick and encode costs.
 * Use --size 1920x1080 to fit the 10x yard, if the whole view reports it was cropped.
 * --scene door-zoom --px 4 --knockout omits ground, sites, far tiles and dusk in turn, then
 * ground and sites together (land), then all map draws. --detail excludes land and varies each
 * overlay, then excludes ground and varies each site pass. Knockouts read one pixel back per frame
 * to count completed draws with an uncapped software renderer. Use for attribution only.
 * At --px 16, --knockout measures the near yard after six seconds for the floor to settle.
 * Add --detail to separate the layers of the floor, standing pieces and lamplight.
 * --drawn with --px uses the same one-pixel readback on the unmodified page, with both A/A
 * launches. Compare like with like. This includes the readback and prevents frames queuing up.
 * --patch <file> applies a local git diff to the measured ref. Both controls must use the same diff.
 * --tiles with --scene zoom or door-zoom and one --px below 8 waits at least eight seconds on the
 * rung, then records after 12 consecutive draws from kept tiles. Prints time to the first such draw
 * and counts live draws before and during the sample. Reports gaps over 50 ms, the worst gap and
 * the end of the last slow interval from zoom request until sampling. Older refs draw live.
 * Add --from-px 6 to pause eight seconds on the preceding rung (here, 6 before 4). This isolates
 * one step from work still queued by the climb out of the yard. The default steps every 350 ms.
 * --exclusive goes straight to the both-slots retry after an interrupted or noisy run.
 * --settle sets seconds between the first frame and recording (the page itself uses the first two).
 * Chromium runs paced at 60 Hz unless --uncapped is given. Firefox takes REFRESH and RENDER as in
 * real-firefox.ts. The rest row includes the deliberate 20 Hz gaps. * means resolution lowered.
 * Work is the page's laps. Task ms/s in Chromium includes the rest of the renderer's main thread.
 * The gap less frame work includes renderer wait, browser scheduling and other callbacks.
 * Behind is the percentage of late renderer fences at the start of the frame.
 * The GC run estimates V8 heap growth or Firefox nursery allocations, interpolated at view edges.
 * The default is 46 occupied sites, --world 10 is 460 on ten times the land, --world stress is
 * 215 on the smallest country they fit. Reuse COST_REGION_CACHE for the play server's grown regions.
 * Repeat with --gc for allocation and collection rates or --profile for a Chromium CPU profile
 * of one view (e.g. --scene door or --scene zoom --px 3). Only the profiling build splits the
 * page’s plan and card laps at the painter calls. The profiler affects frame times.
 * A pre-country ref plays its own yard with the country closed. Each ref uses its own rules,
 * tour, workers and play server. For long yard samples run stand, walk, pan and rest separately.
 */
/* oxlint-disable no-await-in-loop -- wait for this server before starting its browser */
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { loadavg, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { firefoxViews, type GcView } from "../../../packages/kit/tools/gc.ts";
import { button, centre } from "../../../packages/kit/tools/journey.ts";
import { countryRests, mapFar, natural } from "../src/zoom.ts";
import type { PlayerFacts } from "./as-players.ts";
import type { Sample } from "./cost-page.ts";
import { omissionsFor, stages } from "./cost-stages.ts";
import type { Population } from "./cost-world.ts";
import type { Entry } from "./entry-page.ts";
import { entrySteps, markEntry } from "./entry.ts";
import { watchGaps } from "./field-frames.ts";

const {
  values,
  positionals: [ref, machine],
} = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: {
    size: { type: "string", default: "1920x953" },
    world: { type: "string", default: "1" },
    seconds: { type: "string", default: "2" },
    scene: { type: "string", default: "all" },
    px: { type: "string" },
    "from-px": { type: "string" },
    pieces: { type: "string" },
    rules: { type: "boolean" },
    knockout: { type: "boolean" },
    tiles: { type: "boolean" },
    drawn: { type: "boolean" },
    detail: { type: "boolean" },
    patch: { type: "string" },
    dpr: { type: "string", default: "1" },
    cpu: { type: "string", default: "1" },
    out: { type: "string" },
    shots: { type: "boolean" },
    buggy: { type: "boolean" },
    estate: { type: "boolean" },
    phone: { type: "boolean" },
    "zoom-in": { type: "boolean" },
    uncapped: { type: "boolean" },
    exclusive: { type: "boolean" },
    settle: { type: "string", default: "2.5" },
    gc: { type: "boolean" },
    profile: { type: "boolean" },
  },
});
const [width = 0, height = 0] = values.size.split("x").map(Number);
const ms = Number(values.seconds) * 1000;
const scale = values.world === "stress" || values.world === "field" ? values.world : Number(values.world);
const scene = values.scene;
const entry = scene === "entry";
const profileTrip = values.profile && scene === "door-study" ? scene : "";
const pieces = Number(values.pieces ?? 0);
const from = Number(values["from-px"] ?? 0);
const zoom = scene === "zoom" || scene === "door-zoom";
const settle = Number(values.settle) * 1000;
if (
  (values["from-px"] !== undefined && (!values.tiles || !Number.isFinite(from) || !(from > Number(values.px)))) ||
  (values.tiles &&
    (!zoom || !(Number(values.px) < 8) || values.knockout || values.drawn || values.gc || values.profile)) ||
  (values.pieces !== undefined && (scene !== "bench" || ![4836, 14508, 24180, 48360].includes(pieces))) ||
  (values.rules && (!pieces || values.profile || values.gc)) ||
  (values.detail && !values.knockout) ||
  (values.drawn && (!values.px || values.profile || values.gc)) ||
  (values.knockout &&
    (scene !== "door-zoom" || ![4, 16].includes(Number(values.px)) || values.gc || values.profile || values.shots)) ||
  !(Number.isInteger(width) && width > 0) ||
  !(Number.isInteger(height) && height > 0) ||
  !ref ||
  !machine ||
  !["vulkan", "gl", "swiftshader", "firefox"].includes(machine) ||
  (scale !== 1 && scale !== 10 && scale !== "stress" && scale !== "field") ||
  !(Number(values.dpr) >= 1 && Number(values.dpr) <= 4) ||
  !(Number(values.cpu) >= 1 && Number(values.cpu) <= 20) ||
  (values.cpu !== "1" && machine === "firefox") ||
  (scene === "door-map" && !values.phone) ||
  ![
    "all",
    "near",
    "yard",
    "stand",
    "pan",
    "rest",
    "walk",
    "large",
    "bench",
    "zoom",
    "visit",
    "entry",
    "door",
    "door-walk",
    "door-zoom",
    "door-map",
    "door-floor",
    "door-city",
    "door-hunt",
    "door-lap",
    "door-study",
  ].includes(scene) ||
  (entry && (machine === "firefox" || values.gc || values.profile || ms > 10000)) ||
  (values.phone && machine === "firefox") ||
  (scene === "door-lap" && ms < 20_000) ||
  (scene === "door-study" && (!values.estate || ms < 14_000 || machine === "firefox")) ||
  (values.estate && (scene === "large" || scene === "bench")) ||
  ((values.buggy || values["zoom-in"]) && scene !== "door-city") ||
  !(settle >= 2100 && settle <= 60000) ||
  (values.uncapped && machine === "firefox") ||
  (values.px !== undefined && (!(Number(values.px) > 0) || !zoom)) ||
  !(ms >= 500 && ms <= 120000)
)
  throw new Error(
    "Usage: bun apps/works/review/cost.ts <ref> vulkan|gl|swiftshader|firefox [--world 1|10|stress|field] [--scene all|near|yard|stand|rest|walk|pan|large|bench|zoom|visit|entry|door|door-walk|door-zoom|door-map|door-floor|door-city|door-hunt|door-lap|door-study] [--buggy] [--estate] [--phone] [--dpr 2.625] [--cpu 4] [--tiles --px 4]",
  );
if (machine === "gl" && process.platform === "linux" && !process.env["DISPLAY"])
  throw new Error("ANGLE GL on Linux needs an X display");
if (values.profile) {
  if (machine === "firefox" || scene === "all" || scene === "near" || values.gc || (zoom && !values.px))
    throw new Error("Use --profile on a single Chromium view, without --gc");
  process.env["PAGES_KEEP_NAMES"] = "1";
}
const group = scene === "all" || scene === "near";
const yard = group || scene === "yard" || scene === "large" || scene === "bench";

/** Lower bound for one launch. A/A can split between launches, never in the middle of one.
 * No allowance for building, opening or the card falling behind. The HUD and extra regions can
 * only add zoom steps to the first region's ladder on a clear screen. */
function checkHold(): void {
  let views = pieces ? 3 : group ? 7 : yard || scene === "door-walk" ? 4 : 1;
  let waits = settle * (group ? 4 : scene === "visit" ? 2 : 1);
  if (pieces) waits += 1500;
  else if (yard || scene === "rest") waits += 2400;
  // The waits after a Works navigation may overlap its settling time. Count only those in town.
  if (group) waits += 2 * 1200 + 600;
  else if (scene.startsWith("door")) waits += 600;
  if (scene === "door-hunt") {
    views = 3;
    waits += 22500;
  }
  if (scene === "door-map") {
    const stops = mapFar(width * Number(values.dpr), height * Number(values.dpr)).filter((px) => px < 8);
    views = stops.length + 1;
    waits += 900 + stops.length * 350 + stops.filter((px) => px >= 2).length * 1600;
  }
  if (scene === "door-city")
    views =
      5 +
      countryRests(
        mapFar(width * Number(values.dpr), height * Number(values.dpr)),
        natural(width * Number(values.dpr), height * Number(values.dpr)) + 3,
      ).length;
  if (values.buggy) {
    views++;
    waits += 3000;
  }
  if (scene === "door" && values.shots) waits += 500 + 400 + 1200 + settle;
  if (values.tiles) waits += from ? 16000 : 8000;
  if (values.knockout) {
    views = omissionsFor(!!values.detail, Number(values.px)).length;
    if (Number(values.px) === 16) waits += 6000;
    waits += views * 600;
  } else if ((zoom || scene === "all") && !values.px) {
    const w = width * Number(values.dpr);
    const h = height * Number(values.dpr);
    const base = natural(w, h);
    const world = Bun.spawnSync(["git", "cat-file", "-e", ref + ":packages/world/src/regions.ts"], {
      cwd: import.meta.dir,
      stderr: "ignore",
    });
    const rungs = world.exitCode === 0 ? countryRests(mapFar(w, h), base).slice(0, -1) : [];
    const count = rungs.length || Math.max(1, base - 1);
    views = (group ? views : 0) + count;
    waits += count * 350 + rungs.filter((z) => z >= 2 / 16 && z <= 8 / 16).length * 1600;
  }
  if (values.profile) views += pieces ? 2 : scene === "door-walk" ? 3 : 1;
  if (views * ms + waits < 176_000) return;
  throw new Error(
    `${views} recordings and waits need at least ${Math.floor((views * ms + waits) / 1000)} s in one 176 s hold. ` +
      "Shorten --seconds or --settle. Run --scene stand, walk, pan, rest, visit, large and door separately. " +
      "For zoom or door-zoom use --px for one step.",
  );
}
if (!process.env["COST_SCOPED"]) {
  checkHold();
  const cmd = Bun.spawn(["bash", join(import.meta.dir, "cost-run.sh"), ...process.argv.slice(2)], {
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
  process.exit(await cmd.exited);
}
const root = resolve(import.meta.dir, "../../..");
function run(cwd: string, ...args: string[]): string {
  const p = Bun.spawnSync(args, { cwd, env: process.env, stderr: "pipe", stdout: "pipe" });
  if (p.exitCode) throw new Error(args.join(" ") + "\n" + (p.stdout.toString() + p.stderr.toString()).slice(-2500));
  return p.stdout.toString().trim();
}
const git = (...args: string[]) => run(root, "git", ...args);
const sha = git("rev-parse", "--verify", ref + "^{commit}");
const patch = values.patch ? resolve(values.patch) : null;
const patchId = patch ? git("hash-object", patch) : null;
const part = values.tiles ? `${scene}-tiles-${values.px}` : scene;
const out = resolve(values.out ?? join(tmpdir(), `cost-${sha.slice(0, 9)}-${machine}-${scale}-${part}`));
mkdirSync(out, { recursive: true });
const scratch = mkdtempSync(join(tmpdir(), "works-cost-"));
const tree = join(scratch, "ref");
const site = join(scratch, "site");
const port = (): number => {
  const socket = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data: () => undefined } });
  const n = socket.port;
  socket.stop(true);
  return n;
};
const base = "http://127.0.0.1:" + (process.env["COST_PORT"] ?? port());
const path = "/play/works/index.html" + (pieces ? "?running=" + pieces : scene === "bench" ? "?pieces=5500" : "");
const door = scene.startsWith("door");
const omissions: string[] = [];
const includeDoor = entry || door || scene === "all" || scene === "near";

function steps(visit: string, country: boolean): unknown[][] {
  const list: unknown[][] = [];
  const ev = (expr: string) => list.push(["eval", expr]);
  const call = (expr: string) => ev("window.cost." + expr);
  if (!door) call(`ready(${settle})`);
  const shot = (name: string) => {
    if (values.shots) list.push(["shot", "ui-" + name]);
    if (values.profile && !profileTrip) list.push(["profile", name, ms]);
  };
  if (pieces) {
    ev("window.startTick = works.state().tick");
    call(`measure("bench",${ms})`);
    shot("bench");
    call(`measure("pan",${ms})`);
    ev('(()=>{if(works.state().tick<=window.startTick) throw Error("The factory did not run");return true})()');
    ev("window.whole = bench.whole().fits");
    list.push(["wait", 1500]);
    ev(`cost.measure(window.whole ? "whole" : "cropped",${ms})`);
    shot("whole");
    ev(`({factory:bench.facts(), holds:works.holds(), page:${values.rules ? "bench.cost()" : "null"}})`);
    return list;
  }
  if (yard || scene === "stand") {
    const name = scene === "large" || scene === "bench" ? scene : "small";
    call(`measure("${name}",${ms})`);
    shot(name);
  }
  if (yard || scene === "walk") {
    ev("window.feet = works.state().you?.x");
    list.push(["keyDown", "d", "KeyD"]);
    if (scene === "walk" && values.profile) shot("walk");
    call(`measure("walk",${ms})`);
    if (scene === "walk" && !values.profile) shot("walk");
    list.push(["keyUp", "d", "KeyD"]);
    ev('(function(){if(works.state().you?.x===window.feet) throw Error("Did not walk"); return true})()');
  }
  if (yard || scene === "pan") call(`measure("pan",${ms})`);
  if (scene === "pan") {
    if (values.profile) ev("(window.stopPan = cost.pan(), true)");
    shot("pan");
    if (values.profile) ev("(window.stopPan(), true)");
  }
  if (yard || scene === "rest") {
    call("rest(true)");
    list.push(["wait", 2400]);
    call(`measure("rest",${ms})`);
    if (scene === "rest") shot("rest");
    call("rest(false)");
  }
  const zooms = (frame: string): void => {
    const only = values.px ? Number(values.px) : null;
    for (let i = 0; i < (only === null ? 40 : 1); i++) {
      ev(
        `${frame}out(${JSON.stringify(only)},${Boolean(values.drawn || values.knockout)},${Boolean(values.tiles)},${from}).then(next => window.toMeasure = next)`,
      );
      if (omissions.length) {
        if (only === 16) list.push(["wait", 6000]);
        for (const stage of omissions) {
          ev(`(document.querySelector('.door-frame').focus(), ${frame}omit("${stage}"))`);
          ev(`${frame}measure("${stage}",${ms})`);
        }
      } else ev(`window.toMeasure ? ${frame}measure("zoom",${ms}) : null`);
    }
    shot("zoom");
  };
  if (scene === "all" || scene === "zoom") {
    zooms("window.cost.");
    if (scene === "all") call("resetZoom()");
  }
  if (group || scene === "visit") {
    ev(`(location.href=${JSON.stringify(path + "?of=" + encodeURIComponent(visit))},true)`);
    list.push(["wait", 1200]);
    call(`ready(${settle})`);
    ev(`(async()=>{const before=works.state(); const result=await cost.measure("visit",${ms});
      const after=works.state(); if(!before.visit || after.tick<=before.tick) throw Error("Visited yard did not run");
      return result})()`);
    shot("visit");
  }
  if (includeDoor) {
    if (!door) {
      ev("(location.href='/play/town/',true)");
      list.push(["wait", 1200]);
    }
    if (scene === "door-floor")
      ev('(localStorage.setItem("works.floor-link.v1",JSON.stringify({ms:1181,at:Date.now()})),true)');
    ev(`(async () => {
      const end = Date.now()+30000;
      const wait = async (test) => {while(!test()){if (Date.now()>end) throw Error('Door never opened '+JSON.stringify([window.town?.door(),window.town?.link?.()?.state?.at, document.querySelector('.door-frame')?.contentWindow.works?.view()?.opening, location.pathname])); await new Promise(r=>setTimeout(r,100))}};
      await wait(()=>window.town);
      town.enter(); document.querySelector('#arrival .k-btn')?.click();
      await new Promise(r=>setTimeout(r,600));
      await wait(()=>town.link().state?.at==='in' && (town.mayAct?.() ?? true)); town.tp(380,145); town.inside('works');
      await wait(()=>town.door()==='inside');
      return true;
    })()`);
    const frame = "document.querySelector('.door-frame').contentWindow.cost.";
    ev(frame + `ready(${settle})`);
    if (scene === "door-study") {
      const room = "document.querySelector('.door-frame').contentWindow";
      const press = (name: string, query = button(name), wait = 720) => {
        list.push(
          [
            "tapAt",
            `((document) => {
          const p=${centre(query)};
          if(!p) throw Error(${JSON.stringify("Cannot reach " + name)});
          if(window.studyActions) window.studyActions.push({at: document.defaultView.performance.now()-window.studyStart, name:${JSON.stringify(name)}});
          return p;
        })(${room}.document)`,
          ],
          ["wait", wait],
        );
      };
      ev(`(() => {
        const w = ${room};
        if (w.document.body.classList.contains("on-foot")) throw Error("No yard");
        window.studyActions = [];
        window.studyStart = w.performance.now();
        window.studySample = w.cost.measure("door-study",${ms});
        return true;
      })()`);
      list.push(["wait", 440]);
      if (values.phone) press("More");
      press("Equipment");
      press("Rides");
      press(
        "Ridge buggy",
        '[...document.querySelectorAll("#panel .k-card.goal")].find(b=>b.innerText.includes("Ridge buggy"))?.querySelector("button")',
        1150,
      );
      ev(`(() => {
        const d=${room}.document, step=d.querySelector('.study-step[aria-pressed=true]')?.getBoundingClientRect();
        const chart=d.querySelector('.study-chart')?.getBoundingClientRect();
        if (!d.querySelector(".study-price")?.offsetHeight) throw Error("Research cost is hidden");
        if (!chart || !step || step.left<chart.left || step.top<chart.top || step.right>chart.right || step.bottom>chart.bottom)
          throw Error("The selected drawing is clipped");
        return true;
      })()`);
      shot("drawing");
      press("Study", button("Study", ".study-detail button"), 2600);
      ev(`(() => {
        const step = ${room}.document.querySelector('.study-step[aria-pressed=true]');
        if (!step?.getAttribute("aria-label")?.includes("Known")) throw Error("Research did not finish");
        return true;
      })()`);
      shot("known");
      press("Find workshop", button("Find workshop", ".study-detail button"), 1130);
      shot("workshop");
      press("Make one · Ridge buggy");
      shot("order");
      ev(`(() => {
        if (!${room}.document.querySelector('[aria-label="Making · Ridge buggy"]')) throw Error("The workshop did not take the order");
        return true;
      })()`);
      press("Close");
      ev(`(async () => {
        const sample = await window.studySample;
        const actions = window.studyActions;
        if (actions.at(-1).at >= sample.ms) throw Error("The last press fell outside the study sample");
        return {...sample,actions};
      })()`);
      return list;
    }
    if (scene === "door-lap") {
      const room = "document.querySelector('.door-frame').contentWindow";
      const press = (which: string) =>
        list.push(
          [
            "tapAt",
            `(() => {
           const w = ${room}, b=w.document.querySelector("#corner .${which}");
           const r = b?.getBoundingClientRect();
           if(!r?.width || !r?.height) throw Error("No ${which}");
           return { x:r.x+r.width/2, y:r.y+r.height/2 };
        })()`,
          ],
          ["wait", 1550],
        );
      const checkMap = (shown: boolean, walking: boolean) =>
        ev(`(() => {
        const w=${room}, states=w.document.body.classList, px=w.works.view().z*16;
        if (states.contains("on-foot")!==${walking} || states.contains("on-map")!==${shown} || (${shown} ? px>1 : px<8))
          throw Error("Expected ${walking ? "street" : "yard"} ${shown ? "map" : "close up"}, saw "+states+" at "+px);
        return true;
      })()`);
      const x = Math.round(width * 0.48),
        y = Math.round(height * 0.54);
      const zoom = (out: boolean) => {
        for (let i = 0; i < (values.phone ? 5 : 32); i++) {
          if (values.phone) list.push(["pinch", x, y, out ? 172 : 78, out ? 78 : 172]);
          else list.push(["wheel", x, y, out ? 100 : -100]);
          list.push(["wait", values.phone ? 185 : 90]);
        }
      };
      ev(`(() => {
        const w = ${room};
        if (!w.document.querySelector("#words")?.textContent.includes("Enter The Nightjar"))
          throw Error("No Guild City at the Works door");
        window.lapSample = w.cost.measure("door-lap",${ms});
        window.readsBeforeTrip = w.worksVisit().reads;
        w.readYard();
        return true;
      })()`);
      press("map-out");
      checkMap(true, true);
      press("map-out");
      checkMap(false, true);
      press("way-home");
      checkMap(false, false);
      ev(`(() => {
        const w = ${room};
        const {x,y,w:width,h}=w.worksYardBox(), a=w.worksScreenAt(x,y), b=w.worksScreenAt(x+width,y+h);
        if(!(Math.min(innerWidth,b.x)-Math.max(0,a.x)>32 && Math.min(innerHeight,b.y)-Math.max(0,a.y)>32))
          throw Error("My yard left the camera outside the yard");
        window.nearYard = w.works.view().z;
        w.readYard();
        return true;
      })()`);
      zoom(true);
      ev(`(() => {
        const w = ${room};
        if (w.works.view().z >= window.nearYard || w.works.view().z*16>6)
          throw Error("The yard did not reach its plan. From "+16*window.nearYard+" to "+16*w.works.view().z+" px.");
        return true;
      })()`);
      zoom(false);
      checkMap(false, false);
      press("map-out");
      checkMap(true, false);
      press("map-out");
      checkMap(false, false);
      ev(`(async () => {
        const sample=await window.lapSample;
        const w=${room};
        if(w.worksVisit().reads-window.readsBeforeTrip<2)throw Error("Missing confirming yard reads");
        return sample;
      })()`);
      return list;
    }
    if (scene === "door-hunt") {
      const room = "document.querySelector('.door-frame').contentWindow";
      const field = (action: string) =>
        ev(`(async () => {
        const w=${room}, d=w.document;
        const wait=async(selector,words="")=>{
          const end=Date.now()+25000;
          while(Date.now()<end) {
            const b=[...d.querySelectorAll(selector)].find(b=>selector.startsWith("#words") ? b.textContent.includes(words) : b.offsetWidth && b.innerText.includes(words));
            if(b) return b;
            await new Promise(resolve=>w.requestAnimationFrame(resolve));
          }
          throw Error("No "+selector+" "+words);
        };
        ${action}
      })()`);
      field(`
        document.querySelector(".door-frame").focus();
        if(!d.querySelector("#books [data-book=equipment]")?.offsetWidth) (await wait("#more-books")).click();
        (await wait("#books [data-book=equipment]")).click();
        (await wait("#panel button","Hunts")).click();
        (await wait("#panel button","Briar Hollow")).click();
        return w.cost.measure("trail",${Math.max(ms, 12500)});
      `);
      field(`
        (await wait("#words button","Briar Hollow")).click();
        (await wait("#words button","Enter clearing")).click();
        return w.cost.measure("clearing",${Math.max(1800, ms)});
      `);
      shot("charge");
      field('await wait("#words button","Strike"); return true;');
      list.push(["keyDown", "f", "KeyF"]);
      ev(frame + `measure("fight",${Math.max(5300, ms)})`);
      list.push(["keyUp", "f", "KeyF"]);
      field('await wait("#words [aria-keyshortcuts=V]","Visit "); return true;');
      shot("pickup");
      return list;
    }
    if (scene === "door-city") {
      const room = "document.querySelector('.door-frame').contentWindow";
      ev(`(() => {
        const w = ${room};
        if(!w.document.querySelector("#words")?.textContent.includes("Enter The Nightjar")) throw Error("No city at the Works door");
        document.querySelector(".door-frame").focus();
        return true;
      })()`);
      ev(frame + `measure("city",${ms})`);
      shot("city");
      ev(
        `(() => {const w=${room}; w.document.querySelector("#corner .map-out").click(); return w.cost.measure("streets",Math.max(2600,${ms}))})()`,
      );
      shot("streets");
      ev(
        `(() => {const w=${room}; w.document.querySelector("#corner .map-out").click(); return w.cost.measure("return",Math.max(2600,${ms}))})()`,
      );
      const enter = `(() => {const w=${room}; w.document.querySelector("#words button").click(); return w.cost.measure("entry",${Math.max(ms, 1600)})})()`;
      ev(enter);
      shot("inn");
      ev(`(() => {
        const w=${room};
        if(!w.document.querySelector("#words").textContent.includes("Talk to Nell")) throw Error("Never entered");
        return true;
      })()`);
      list.push(["keyDown", "s", "KeyS"]);
      ev(frame + `measure("exit",${Math.max(ms, 800)})`);
      list.push(["keyUp", "s", "KeyS"]);
      if (values.buggy) {
        list.push([
          "tapAt",
          `(() => {
          const p=${room}.worksScreenAt(1962.25,1816.125);
          const r=document.querySelector(".door-frame").getBoundingClientRect();
          return {x:p.x+r.x,y:p.y+r.y};
        })()`,
        ]);
        ev(`(async () => {
          const w=${room}, d=w.document;
          const until=async name=>{
            const end=Date.now()+7000;
            while(Date.now()<end) {
              const b=[...d.querySelectorAll("#words button")].find(b=>b.textContent===name);
              if(b) return b;
              await new Promise(resolve=>w.requestAnimationFrame(resolve));
            }
            throw Error("No "+name+" at West Gate");
          };
          for(const name of ["West Gate Garage","Fit the engine","Juniper","Drive Ridge buggy"]) (await until(name)).click();
          await until("Park");
          window.bay=w.worksScreenAt(1976,1828.625).x;
          return true;
        })()`);
        list.push(["keyDown", "w", "KeyW"]);
        ev(frame + `measure("buggy",${Math.max(ms, 1400)})`);
        list.push(["keyUp", "w", "KeyW"], ["wait", 750]);
        ev(`(() => {
          const w=${room};
          if(w.worksScreenAt(1976,1828.625).x>window.bay-120) throw Error("Buggy stayed at the garage");
          return true;
        })()`);
        shot("buggy");
      }
      const zoomIn = values["zoom-in"];
      ev(`(async () => {
        const w=${room};
        if(w.document.querySelector("#words").textContent.includes("Talk to Nell")) throw Error("Never exited");
        const stops=w.worksRests().map(px=>px*w.devicePixelRatio);
        ${zoomIn ? "" : "stops.reverse();"}
        const steps=stops.length;
        if(steps>80) throw Error("City measurement has too few steps");
        for(let i=0;i<steps;i++) w.document.querySelector("#words").dispatchEvent(new w.WheelEvent("wheel",{deltaY:${zoomIn ? 100 : -100},clientX:w.innerWidth/2,clientY:w.innerHeight/2}));
        await new Promise(resolve=>w.requestAnimationFrame(()=>w.requestAnimationFrame(resolve)));
        window.cityStops=stops;
        return true;
      })()`);
      for (let i = 0; i < 80; i++) {
        ev(`(async () => {
          if(${i} >= window.cityStops.length) return null;
          const w=${room};
          if(${i}) w.document.querySelector("#words").dispatchEvent(new w.WheelEvent("wheel",{deltaY:${zoomIn ? -100 : 100},clientX:w.innerWidth/2,clientY:w.innerHeight/2}));
          const sample=await w.cost.measure("zoom",${ms});
          const px=w.works.view().z*16;
          if(Math.abs(window.cityStops[${i}]-px)>0.01)throw Error("Skipped city zoom "+window.cityStops[${i}]+" at "+px);
          return {...sample,px};
        })()`);
      }
      shot(zoomIn ? "street" : "country");
      return list;
    }
    ev(`(() => {
      const home=document.querySelector('.door-frame').contentDocument.querySelector("#corner .way-home");
      home?.click();
      return true;
    })()`);
    if (scene === "door-map") {
      const room = "document.querySelector('.door-frame').contentWindow";
      ev(`(async () => {
        const w=${room};
        const end=Date.now()+30000;
        while (!w.worksRests || !w.document.querySelector("#corner .map-out")) {
          if (Date.now()>end) throw Error("No country "+JSON.stringify(w.works.view()));
          await new Promise(r=>setTimeout(r,100));
        }
        document.querySelector(".door-frame").focus();
        const stops=w.worksRests().map(px=>px*w.devicePixelRatio);
        const from=stops.findIndex(px=>Math.abs(px-w.works.view().z*16)<1e-9);
        if (from<0 || !stops.includes(8)) throw Error("No map ladder");
        w.works.zoom(stops.indexOf(8)-from);
        return true;
      })()`);
      list.push(["wait", 900]);
      zooms(frame);
      ev(`(() => {
        const w=${room};
        window.farPx=w.works.view().z*16;
        if(!w.document.body.classList.contains("on-map") || Math.abs(window.farPx-w.worksRests()[0]*w.devicePixelRatio)>1e-9)
          throw Error("Not at the whole map");
        window.pinchSample=w.cost.measure("pinch",Math.max(1500,${ms}));
        return true;
      })()`);
      const x = Math.round(width / 2),
        y = Math.round(height / 2);
      list.push(["pinch", x, y, 80, 224], ["wait", 160]);
      ev(`(() => {
        if (${room}.works.view().z*16<=window.farPx) throw Error("Pinch did not zoom in");
        return true;
      })()`);
      list.push(["pinch", x, y, 240, 64], ["wait", 160]);
      ev(`(async () => {
        const sample=await window.pinchSample;
        if (${room}.works.view().z*16!==window.farPx) throw Error("Pinch missed the far map");
        return {...sample,peaks:${room}.framePeaks};
      })()`);
    } else if (scene === "door-zoom") zooms(frame);
    else if (scene === "door-floor") {
      const floorSteps = countryRests([], natural(width * Number(values.dpr), height * Number(values.dpr))).length - 1;
      if (floorSteps < 1) throw Error("The view already opens at 16 px");
      // Change rung and begin recording in one turn, before the first frame paints the exposed land.
      ev(`(() => {
        const w = document.querySelector('.door-frame').contentWindow;
        w.works.zoom(-${floorSteps});
        if (w.works.view().z !== 1) throw Error('The yard did not reach 16 px');
        return w.cost.measure("door-floor",${ms});
      })()`);
      shot("door-floor");
    } else {
      ev(frame + 'measure("door",' + ms + ")");
      shot("door");
    }
    if (scene === "door" && values.shots) {
      ev(`(async () => {
        town.leave();
        const end = Date.now() + 10000;
        while (town.door() !== "town") {
          if (Date.now() > end) throw Error("Door never closed");
          await new Promise(r => setTimeout(r, 50));
        }
        return true;
      })()`);
      // Use the Town picture tool's pose with both clocks held between runs.
      list.push(["wait", 500]);
      ev("(town.pose(240, 214, 100000, Date.UTC(2026, 11, 12, 12)), true)");
      list.push(["wait", 400], ["shot", "ui-town"]);
      ev(`(location.href=${JSON.stringify(path)}, true)`);
      list.push(["wait", 1200]);
      call(`ready(${settle})`);
      list.push(["shot", "ui-yard"]);
    }
    if (scene === "door-walk") {
      const w = "document.querySelector('.door-frame').contentWindow.works";
      ev(`(document.querySelector('.door-frame').focus(), window.feet = ${w}.state().you?.x)`);
      list.push(["keyDown", "d", "KeyD"]);
      ev(frame + 'measure("walk",' + ms + ")");
      list.push(["keyUp", "d", "KeyD"]);
      ev(
        `(function(){if(${w}.state().you?.x===window.feet) throw Error("Did not walk inside the door"); return true})()`,
      );
      for (const step of [1, 2]) {
        ev(frame + 'out(null).then(ok=>{if(!ok) throw Error("No zoom step"); return true})');
        ev(frame + `measure("out${step}",${ms})`);
        shot("out" + step);
      }
    }
  }
  if (group) {
    // Close the live yard before replacing it on the play server.
    ev("(location.href='/play/town/', true)");
    list.push(["wait", 1200]);
    ev(`(async () => {
      const post = async (game, op) => {
        const res = await fetch('/test/play/'+game, {method: "POST", headers:{"content-type":"application/json"}, body: JSON.stringify({stage:[op]})});
        if(!res.ok) throw Error("Could not stage large yard");
        return (await res.json()).made;
      };
      const home = ${country ? "(await (await fetch('/v1/game/world')).json()).mine" : "null"};
      await post("works", {yard:"large"});
      if(home!==null && (await post("world",{home})).is!=="held") throw Error("Could not place large yard");
      return true;
    })()`);
    ev("(location.href='/play/works/index.html',true)");
    list.push(["wait", 1200]);
    call(`ready(${settle})`);
    call(`measure("large",${ms})`);
    shot("large");
  }
  return list;
}

const n = (v: number) => v.toFixed(2);
const fps = (s: Sample) => (1000 * s.frames) / s.gaps.reduce((a, b) => a + b, 0);
const spread = (a: number, b: number) => (a === b ? 0 : (100 * Math.abs(a - b)) / Math.max(a, b));
function compare(a: Sample, b: Sample, key: "gaps" | "work"): number[] {
  const x = a[key].toSorted((l, r) => l - r);
  const y = b[key].toSorted((l, r) => l - r);
  return [0.5, 0.95].map((p) => spread(x[Math.floor(p * x.length)] ?? 0, y[Math.floor(p * y.length)] ?? 0));
}

function table(samples: Sample[], gc: GcView[]): void {
  if (values.gc) {
    console.log("profile only, frame times excluded");
    console.log("view px | allocation MB/min minor/min major/min GC-ms/min | worker MB/min");
    for (const s of samples) {
      const match = gc.find((g) => g.view === s.view + "/" + s.px);
      if (!match) throw new Error("No GC markers for " + s.view + "/" + s.px);
      const minute = 60000 / match.ms;
      console.log(
        s.view,
        n(s.px),
        "|",
        n((match.allocated * minute) / 1e6),
        n(match.minor * minute),
        n(match.major * minute),
        n(match.pauseMs * minute),
        "|",
        n((match.workers.allocated * minute) / 1e6),
      );
    }
    return;
  }
  console.log(
    "view px frames s fps | gap p50 p95 | work ms p50 p95 max | gpu p50 gap-work ms/frame behind % | >50/min max-gap | work ms/s task ms/s | Live B/s msg/s | heaviest ms/frame",
  );
  for (const s of samples) {
    if (s.tiles) console.log("Tiles", JSON.stringify(s.tiles));
    const work = s.work.toSorted((a, b) => a - b);
    const gaps = s.gaps.toSorted((a, b) => a - b);
    const gpu = s.gpu.toSorted((a, b) => a - b);
    const at = (a: number[], p: number) => n(a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? NaN);
    const second = 1000 / s.ms;
    const top = Object.entries(s.parts)
      .toSorted((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k, v]) => k + " " + n(v / s.frames));
    console.log(
      [
        s.view + (s.lowered ? "*" : ""),
        n(s.px),
        s.frames,
        n(s.ms / 1000),
        n(fps(s)),
        "|",
        at(gaps, 0.5),
        at(gaps, 0.95),
        "|",
        at(work, 0.5),
        at(work, 0.95),
        at(work, 1),
        "|",
        gpu.length ? at(gpu, 0.5) : "-",
        n(s.outside / s.frames),
        s.fences === 0 ? "-" : n((100 * s.behind) / s.fences),
        "|",
        n(s.slow * 60 * second),
        n(s.worst),
        "|",
        n(work.reduce((a, b) => a + b, 0) * second),
        s.taskMs === undefined ? "-" : n(s.taskMs * second),
        "|",
        Math.round(s.bytes * second),
        n(s.messages * second),
        "|",
        top.join(", "),
      ].join(" "),
    );
  }
}

async function drive(visit: string, country: boolean, throughTown = door): Promise<void> {
  const target = throughTown ? "/play/town/" : entry ? "/play/works/" : path;
  const url = base + "/sign-in?return_to=" + encodeURIComponent(base + target);
  const file = join(out, "steps.json");
  writeFileSync(file, JSON.stringify(entry ? entrySteps(url, throughTown, !!values.shots, ms) : steps(visit, country)));
  const init = await Bun.build({
    entrypoints: [join(import.meta.dir, entry ? "entry-page.ts" : "cost-page.ts")],
    target: "browser",
    format: "iife",
  });
  if (!init.success || !init.outputs[0]) throw new AggregateError(init.logs, "Preload failed");
  const script = join(out, "init.js");
  const street = scene === "door-city" || scene === "door-lap" || scene === "door-hunt";
  const link = 'if (location.pathname === "/play/works/index.html") history.replaceState(null, "", "?at=city");';
  const preload = scene === "door-map" && process.env.LEAF_FRAMES_LAPS ? watchGaps : street ? link : "";
  await Bun.write(script, preload ? preload + "\n" + (await init.outputs[0].text()) : init.outputs[0]);
  const cmd =
    machine === "firefox"
      ? ["bun", "apps/works/review/real-firefox.ts", url, "cost", values.size, String(Math.max(ms, settle) / 1000), out]
      : ["bun", "packages/kit/tools/drive.ts", url, out, file];
  const load = [loadavg()[0] ?? 0];
  const watch = setInterval(() => load.push(loadavg()[0] ?? 0), 1000);
  const trace = join(scratch, "profile.json");
  const proc = Bun.spawn(cmd, {
    cwd: root,
    env: {
      ...process.env,
      ...(values.gc ? { [machine === "firefox" ? "PROFILE" : "DRIVE_GC"]: trace } : {}),
      DRIVE_PORT: String(port()),
      DRIVE_ANGLE: machine,
      DRIVE_PACED: values.uncapped ? "0" : "1",
      DRIVE_DPR: values.dpr,
      DRIVE_CPU: values.cpu,
      DRIVE_TOUCH: values.phone ? "1" : "",
      DRIVE_SIZE: values.size,
      DRIVE_CORES: machine === "swiftshader" ? "6" : "",
      COST_DPR: values.dpr,
      DRIVE_INIT: script,
      DRIVE_PROFILE: profileTrip,
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [said, err, code] = await Promise.all([
    (async () => {
      const decode = new TextDecoder();
      let result = "";
      let read = 0;
      let since = 0;
      for await (const chunk of proc.stdout) {
        result += decode.decode(chunk, { stream: true });
        if (values.knockout || scene === "door-map") {
          writeFileSync(join(out, "stages.log"), result);
          const end = result.lastIndexOf("\n") + 1;
          for (const line of result.slice(read, end).split("\n")) {
            if (!line.startsWith('{"view":')) continue;
            const row: Sample = JSON.parse(line);
            console.log(
              values.knockout ? "Omit" : row.px,
              row.view,
              n(fps(row)),
              "fps",
              "peak",
              Math.max(...load.slice(since), loadavg()[0] ?? 0),
            );
            since = load.length;
          }
          read = end;
        }
      }
      return result + decode.decode();
    })(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  clearInterval(watch);
  const peak = Math.max(...load);
  console.log("load at start", load[0], "peak", peak, process.env["COST_MODE"], "slot mode");
  if (err) console.warn(err.slice(0, 1500));
  if (code) throw new Error("Driver failed: " + said.slice(-350) + "\n" + err.slice(-2000));
  if (entry) {
    const rows = said.split("\n").filter((line) => line.startsWith('{"entry":'));
    const mode = throughTown ? "door" : "direct";
    if (rows.length !== 2) throw Error("Missing cold or warm visit");
    for (const [i, row] of rows.entries()) {
      const result: Entry = JSON.parse(row);
      if (result.screen.join("x") !== [width, height, values.dpr].join("x")) throw Error("Unexpected viewport: " + row);
      if (result.entry !== mode || result.cache !== (i === 0 ? "cold" : "warm"))
        throw Error("Unexpected entry: " + row);
      console.log(row);
    }
    writeFileSync(join(out, `${mode}-${process.env["COST_PASS"]}.json`), `[${rows.join(",\n")}]\n`);
    return;
  }
  const samples: Sample[] = [];
  const openings = [];
  const study = [];
  for (const line of said.split("\n")) {
    if (!line.startsWith("{")) continue;
    const value:
      | Sample
      | { factory: unknown; holds: unknown; page: unknown }
      | { facts: PlayerFacts; opened: number; pieces: number }
      | { profile: string; top: string[] } = JSON.parse(line);
    if ("factory" in value) {
      console.log("factory", JSON.stringify(value));
      study.push(value);
      continue;
    }
    if ("profile" in value) {
      console.log(value.profile, "CPU profile", ...value.top);
      continue;
    }
    if ("facts" in value) {
      const { facts: f, opened } = value;
      openings.push(value);
      console.log("open", Math.round(opened), "ms", value.pieces, "pieces", JSON.stringify(f));
      if (
        !f.focus ||
        f.resting ||
        !f.guard ||
        !f.painter?.webgl ||
        f.screen.dpr !== Number(values.dpr) ||
        f.screen.w !== width ||
        f.screen.h !== height ||
        (machine === "swiftshader") !== /swiftshader/i.test(f.painter.renderer) ||
        (machine !== "swiftshader" && !f.painter.fine)
      )
        throw new Error("Unexpected page or renderer");
    } else samples.push(value);
  }
  if (!samples.length) throw new Error("No measurements");
  if (values.px && samples.some((s) => s.px !== Number(values.px))) throw Error("Zoom did not reach " + values.px);
  const home = samples.find((s) => s.view === "small");
  if (home && samples.some((s) => s.view !== "zoom" && s.px !== home.px))
    throw new Error("Expected the opening zoom in every close view");
  const gc: GcView[] = values.gc
    ? machine === "firefox"
      ? firefoxViews(await Bun.file(trace).json())
      : await Bun.file(trace).json()
    : [];
  const data = {
    sha,
    patchId,
    machine,
    scale,
    scene,
    settle,
    uncapped: Boolean(values.uncapped),
    readback: Boolean(values.drawn || values.knockout),
    phone: Boolean(values.phone),
    cpu: Number(values.cpu),
    estate: Boolean(values.estate),
    study,
    load,
    openings,
    samples,
    gc,
  };
  const first = process.env["COST_FIRST"];
  if (first && process.env["COST_PASS"] === "1") {
    writeFileSync(first, JSON.stringify(data));
    return;
  }
  writeFileSync(join(out, values.gc ? "gc.json" : values.profile ? "cpu.json" : "result.json"), JSON.stringify(data));
  if (first) {
    const other: typeof data = await Bun.file(first).json();
    copyFileSync(first, join(out, "repeat.json"));
    if (other.sha !== sha || other.patchId !== patchId || other.samples.length !== samples.length)
      throw Error("The control changed between runs");
    let worst = 0;
    for (const [i, s] of samples.entries()) {
      const t = other.samples[i];
      if (!t || s.px !== t.px || s.view !== t.view) throw Error("The control changed view");
      const work = compare(s, t, "work");
      const gaps = compare(s, t, "gaps");
      const rate = spread(fps(s), fps(t));
      console.log(
        "A/A",
        s.view,
        n(s.px),
        "spread % work p50/p95",
        work.map(n).join("/"),
        "gap p50/p95",
        gaps.map(n).join("/"),
        "fps",
        n(rate),
      );
      // In an uncapped run the question is how fast the renderer can deliver frames. At 60 Hz
      // the screen sets their pace, so compare the measured work instead.
      worst = Math.max(worst, ...(values.uncapped ? [...gaps, rate] : work));
    }
    console.log(
      "A/A",
      values.uncapped ? "gap and fps" : "work",
      "max spread %",
      n(worst),
      "peak load",
      Math.max(peak, ...other.load),
      worst > 5 ? "NOISY" : "pass",
    );
    if (worst > 5) process.exitCode = 42;
  }
  if (values.knockout) {
    const a = samples[0];
    const b = samples.at(-1);
    if (!a || !b) throw Error("Missing controls");
    console.log(
      "A/A controls spread % fps",
      n(spread(fps(a), fps(b))),
      "gap p50/p95",
      compare(a, b, "gaps").map(n).join("/"),
      "peak load",
      peak,
    );
  }
  if (values.profile) {
    for (const sample of samples) console.log("attribution only", sample.view, JSON.stringify(sample.parts));
  } else table(samples, gc);
}

async function oldYard(): Promise<string> {
  for (const other of [false, true]) {
    const res = await fetch(base + "/test/play/works", {
      method: "POST",
      headers: {
        origin: base,
        "content-type": "application/json",
        cookie: other ? "seq_session=as-birchwood" : "seq_session=tester",
      },
      body: JSON.stringify({
        stage: [{ yard: other ? "mid" : scene === "large" ? "large" : "small" }],
      }),
    });
    if (!res.ok) throw new Error("Could not stage old yard " + res.status);
  }
  return "7e570000-0000-4000-8000-000000000002";
}

/** Split a profile's anonymous time on either side of the last batch. Never change timed builds. */
async function splitMapLaps(): Promise<void> {
  const sceneFile = join(tree, "apps/works/src/scene.ts");
  const source = await Bun.file(sceneFile).text();
  const behind = join(tree, "apps/works/src/country-behind.ts");
  if (!(await Bun.file(behind).exists())) return;
  const country = await Bun.file(behind).text();
  writeFileSync(
    behind,
    'import {lap as costLap} from "./spent.ts";\n' +
      country
        .replace("  joined.over(p, corner);", '  costLap("country below"); joined.over(p, corner); costLap("sites");')
        .replace("  names(p, corner);", '  costLap("signposts"); names(p, corner); costLap("names");'),
  );
  const top = "inFrame(() => drawCountryTop(g, at));";
  writeFileSync(
    sceneFile,
    source
      .replace(top, top + ' lap("carts and trap");')
      .replace("  g.end();", '  lap("release"); g.end();')
      .replace('lap("card");', 'lap("last batch");'),
  );
}

async function measure(population: Population): Promise<void> {
  let server: Bun.Subprocess<"ignore", "ignore", "inherit"> | undefined;
  try {
    git("worktree", "add", "--detach", tree, sha);
    if (patch) {
      run(tree, "git", "apply", "--", patch);
      console.log("Applied patch", patchId);
    }
    run(tree, "bun", "install", "--frozen-lockfile");
    const country = scene !== "bench" && (await Bun.file(join(tree, "packages/world/src/regions.ts")).exists());
    const fixture = country ? await import("./cost-world.ts") : null;
    if (fixture) {
      // The play server named its crowd inline before home colours.
      for (const f of ["apps/api/test/stage-world.ts", "packages/factory/test/crowd.ts"])
        copyFileSync(join(root, f), join(tree, f));
      // Older play servers passed the member's id alone to this staging helper.
      const play = join(tree, "apps/api/test/play.ts");
      const source = await Bun.file(play).text();
      if (source.includes("stageWorld(who.id, ops)"))
        writeFileSync(play, source.replace("stageWorld(who.id, ops)", "stageWorld(who, ops)"));
    }
    const flags = fixture
      ? await fixture.prepareWorld(tree, process.env["COST_REGION_CACHE"] ?? scratch, population)
      : [];
    if (!flags) {
      // The launcher gives the slot back between batches of region growth.
      process.exitCode = 43;
      return;
    }
    if (pieces) {
      for (const f of [
        "apps/works/review/bench.ts",
        "packages/factory/test/running.ts",
        "packages/factory/review/size.ts",
      ])
        copyFileSync(join(root, f), join(tree, f));
      if (values.rules) {
        const load = [loadavg()[0] ?? 0];
        const watch = setInterval(() => load.push(loadavg()[0] ?? 0), 1000);
        const proc = Bun.spawn(["bun", "packages/factory/review/size.ts", String(pieces)], {
          cwd: tree,
          stdout: "pipe",
          stderr: "inherit",
        });
        const text = await new Response(proc.stdout).text();
        const code = await proc.exited;
        clearInterval(watch);
        if (code) throw new Error("Rules study failed");
        console.log("server", text.trim(), "peak load", Math.max(...load));
        writeFileSync(join(out, "server-" + process.env["COST_PASS"] + ".json"), text);
      }
    }
    if (scene === "bench")
      copyFileSync(join(tree, "apps/works/review/bench.ts"), join(tree, "apps/works/review/tour.ts"));
    const builder = "packages/kit/tools/build-pages.ts";
    if (values.profile) {
      copyFileSync(join(root, builder), join(tree, builder));
      if (zoom) await splitMapLaps();
    }
    if (values.knockout) omissions.push(...stages(tree, Boolean(values.detail), Number(values.px)));
    if (values.tiles) {
      // Check the draw itself. The camera can be at the right scale for seconds before the map
      // stops drawing live. The hook exists only in this temporary staging tree.
      const file = join(tree, "apps/works/src/country-behind.ts");
      const source = await Bun.file(file).text();
      const draw = "joined.over(p, corner);";
      if (source.split(draw).length !== 2) throw Error("Cannot locate the country draw");
      const probe = source.includes("export const countryBaked =") ? "countryBaked()" : "null";
      writeFileSync(file, source.replace(draw, draw + ` window.cost.tileDraw(${probe});`));
    }
    if (values.drawn || values.knockout) console.log("One pixel read back per frame");
    if (scene === "door-lap") {
      const file = join(tree, "apps/works/review/tour.ts");
      writeFileSync(
        file,
        (await Bun.file(file).text()) +
          '\nimport { watchingYard } from "../src/yard.ts";\nReflect.set(window, "readYard", watchingYard);\n',
      );
    }
    if (entry) markEntry(tree);
    if (includeDoor) run(tree, "bun", builder, site);
    if (!entry) {
      run(tree, "bun", "apps/works/review/build-tour.ts", site);
      mkdirSync(join(site, "works"), { recursive: true });
      for (const f of new Bun.Glob("*").scanSync(join(site, "works-tour")))
        copyFileSync(join(site, "works-tour", f), join(site, "works", f === "tour.html" ? "index.html" : f));
    }
    console.log(
      sha.slice(0, 9),
      machine,
      scene,
      country
        ? population === "stress"
          ? "215 homes"
          : "country " + population + "x"
        : scene === "bench"
          ? (pieces || 5500) + " pieces"
          : "pre-country",
    );
    server = Bun.spawn(["bun", "apps/api/test/play.ts", new URL(base).port, site, ...flags], {
      cwd: tree,
      stdout: "ignore",
      stderr: "inherit",
    });
    const deadline = Date.now() + 90000;
    while (
      !(await fetch(base + path).then(
        (r) => r.ok,
        () => false,
      ))
    ) {
      if (server.exitCode !== null || Date.now() > deadline) throw new Error("Play server unavailable");
      await Bun.sleep(200);
    }
    if (fixture) {
      const world = await fixture.stageWorld(base, population, values.buggy, values.estate);
      if (scene === "large") await fixture.largeYard(base);
      console.log(world.yards, "yards", world.homes, "homes");
      if (entry) await drive(world.visit, true, true);
      await drive(world.visit, true);
    } else await drive(scene === "bench" ? "" : await oldYard(), false);
  } finally {
    server?.kill();
    await server?.exited;
    if (await Bun.file(join(tree, ".git")).exists()) git("worktree", "remove", "--force", tree);
    rmSync(scratch, { recursive: true, force: true });
  }
}
await measure(scale);
