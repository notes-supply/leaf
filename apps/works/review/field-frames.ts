/** ./leaf journeys --part frames. Measure the same windows the page sends in play.
 * The reference screens (LEAF_FRAME_CASE=wide|sharp|fractional|laptop|fast|desk) ran with LEAF_GPU=610m,
 * which is refused since 16 Dec (`refuse610m` in kit's browser.ts): without it the screen is 1920x1080 at 60 Hz. Chromium's
 * headless display runs at 60 Hz. Firefox also sets the compositor's refresh rate.
 * LEAF_FRAMES_MAP=1 fills a dozen neighbouring homes, pans at two pixels a tile and zooms back.
 * LEAF_FRAMES_CARTS=1 puts four carts on three routes apiece from forty synthetic homes.
 * LEAF_FRAMES_ALLOCATIONS=1 counts new elements and canvas sizes during the visit.
 * LEAF_FRAMES_BUILD=1 places, turns and removes a splitter beside the working lines.
 * LEAF_FRAMES_RESUME=1 leaves at 32 pixels a tile and checks for a redundant resize on return.
 * LEAF_FRAMES_LAPS=1 reports the most expensive work at each zoom step, even under 50 ms.
 * PROFILE=path with Firefox marks long frame intervals in its local profile.
 * LEAF_FRAMES_PLAY_ONLY=1 ends the measurement before the minute away. */
/* oxlint-disable no-await-in-loop -- each move is a trusted input on the next frame */
import { cartsMost, kind } from "@sequoia-leaf/factory";
import { townWays, type World } from "@sequoia-leaf/world";

import type { Journey } from "../../../packages/kit/tools/journey.ts";
import { card, type Near, placed } from "./line.ts";

const screens = {
  wide: { size: "3440x1305", dpr: 1, hz: 167 },
  sharp: { size: "2048x1006", dpr: 2, hz: 60 },
  fractional: { size: "3200x1588", dpr: 0.8, hz: 164 },
  laptop: { size: "1920x953", dpr: 1, hz: 72 },
  fast: { size: "1920x927", dpr: 1, hz: 164 },
  desk: { size: "2560x1307", dpr: 1, hz: 164 },
};

export function frameScreen(engine: string) {
  const name = process.env.LEAF_FRAME_CASE ?? (engine === "firefox" ? "wide" : "sharp");
  if (process.env.LEAF_GPU !== "610m") return { size: "1920x1080", dpr: 1, hz: 60 };
  for (const [k, v] of Object.entries(screens)) if (name === k) return v;
  throw Error("Unknown frame case " + name);
}

// The play server has no other yards shipping to town. Supply their timetables
// with the very same gates, town squares and road lengths that the map uses.
const HOMES = 40;
const ROADS = 3;
export function frameTraffic(world: World): string {
  if (!process.env.LEAF_FRAMES_CARTS) return "";
  const routes = world.sites
    .filter((s) => s.kind === "home")
    .slice(0, HOMES)
    .flatMap((s) =>
      townWays(world, s.node)
        .flatMap((tiles, town) => {
          if (tiles === null) return [];
          const length = Math.round(tiles);
          return [{ site: s.id, town, length, carts: Math.min(4, cartsMost(length)) }];
        })
        .toSorted((a, b) => a.length - b.length)
        .slice(0, ROADS),
    );
  return `if (path === "/v1/game/world/carts" && reply.ok) {
    const since = Date.now() - 60000;
    return Response.json({ carts: ${JSON.stringify(routes)}.map((r, i) => ({...r, since: since - 1200 * i})) });
  }`;
}

// The play server gets the original request. Keep just the frame measurements for this visit.
export const watchGaps = `if (window !== top) {
  ${
    process.env.PROFILE
      ? `let previous = 0;
  function observe(at) {
    if (previous && at - previous > 40 && !document.hidden)
      performance.mark("Works gap " + Math.round(at-previous) + " ms");
    previous = at;
    requestAnimationFrame(observe);
  }
  window.addEventListener("load", () => requestAnimationFrame(observe), {once:true});
  window.addEventListener("wheel", () => performance.mark("Works wheel"), {passive:true});`
      : ""
  }
  ${
    process.env.LEAF_FRAMES_LAPS
      ? `const peaks = window.framePeaks = {};
  let last = 0;
  function sample() {
    const row = window.worksFrameParts?.();
    if (row && row.at > last) {
      last = row.at;
      const step = row.px <= 8 ? String(row.px) : "near";
      const times = peaks[step] ??= {};
      for (const [part, ms] of Object.entries(row.ms)) {
        if (part === "after" || part === "delivery" || ms < 0.5) continue;
        times[part] = Math.max(times[part] || 0, Math.round(ms * 10)/10);
      }
    }
    requestAnimationFrame(sample);
  }
  window.addEventListener("load", () => requestAnimationFrame(sample), {once:true});`
      : ""
  }
  ${
    process.env.LEAF_FRAMES_ALLOCATIONS
      ? `const made = {nodes:{}, sizes:{}};
  const count = (index, key) => { index[key] = (index[key] || 0) + 1; };
  const paths = {};
  const make = Document.prototype.createElement;
  Document.prototype.createElement = function (tag, ...args) {
    count(made.nodes, tag);
    return make.call(this, tag, ...args);
  };
  const get = HTMLCanvasElement.prototype.getContext;
  const seen = new WeakSet();
  HTMLCanvasElement.prototype.getContext = function (...args) {
    if (!seen.has(this)) {
      const size = this.width + "x" + this.height;
      count(made.sizes, size);
      if (made.sizes[size] % 32 === 24) {
        const frames = (new Error().stack || "").split(String.fromCharCode(10)).slice(1,8);
        const names = frames.map(v => v.split("@")[0].split(" (")[0].trim()).filter(v=>v&&!v.includes(":"));
        count(paths, size + " " + names.join(" "));
      }
      seen.add(this);
    }
    return get.apply(this, args);
  };
  window.allocations = () => {
    const top = index => Object.entries(index).sort((a,b) => b[1]-a[1]).slice(0,12);
    return [top(made.nodes), top(made.sizes), top(paths)];
  };`
      : ""
  }
  const send = window.fetch;
  const windows = window.frameWindows = [];
  window.fetch = (...args) => {
    if(args[0] === "/v1/game/page-errors" && args[1]?.body) {
      const row = JSON.parse(args[1].body);
      if (row.kind === "slow" && row.page === "works") {
        const { frames, watchedSeconds, worstGapMs, refreshHz, slow, works, focused, embedded } = row;
        windows.push({frames, watchedSeconds, worstGapMs, refreshHz, slow, works, focused, embedded});
      }
    }
    return send(...args);
  };
}`;

const pixels = "Math.round((win.worksScreenAt(1,0).x-win.worksScreenAt(0,0).x)*win.devicePixelRatio*1000)/1000";
const reference = process.env.LEAF_GPU === "610m";

async function results(j: Journey, since: number, name: string) {
  await j.until("the page's frame report after hiding the tab", `win.frameWindows.length > ${since}`);
  const summary = await j.read(`(() => {
    const rows = win.frameWindows.slice(${since});
    return rows.map(({frames,watchedSeconds,worstGapMs,refreshHz,slow,works,focused,embedded}) => ({
      seconds:+watchedSeconds.toFixed(2), frames, fps:+(frames/watchedSeconds).toFixed(2), refreshHz,
      over50:slow[50],over250:slow[250],worst:+worstGapMs.toFixed(2),parts:works?.parts,
      worstFrame:works?.worst, renderer:works?.renderer,focused,embedded
    }));
  })()`);
  if (!Array.isArray(summary) || !summary.length) throw Error("No frame reports");
  for (const row of summary) {
    console.log("Field frames", name, JSON.stringify(row));
    if (!row.embedded || row.renderer !== "hardware" || !row.frames)
      throw Error("Expected Works on hardware inside Town");
    if (row.over50 || Math.round(row.fps) < 60)
      j.fail(`${name} ran at ${row.fps} fps with ${row.over50} gaps over 50 ms`);
  }
}

export async function frameVisit(j: Journey, near: Near, edit: () => Promise<void>) {
  const screen = frameScreen(process.env.LEAF_JOURNEY_ENGINE ?? "");
  const [w = 0, h = 0] = screen.size.split("x").map(Number);
  const x = Math.round(w / 2),
    y = Math.round(h / 2);
  const since = () => j.read("win.frameWindows.length").then(Number);
  const buffer = async (at: number) => {
    const expected = Math.round(w * screen.dpr) + "x" + Math.round(h * screen.dpr);
    const size = await j.read('(() => {const c=document.querySelector("#view");return c.width+"x"+c.height})()');
    if (size !== expected) j.fail(`At ${at} px the map resized the ${expected} buffer to ${String(size)}`);
  };
  // Follow every wheel stop between the fixed sizes we measure. The
  // number of turns depends on both the screen and the starting zoom.
  const wheelTo = async (target: number) => {
    const from = Number(await j.read(pixels));
    const stops = await j.read("win.worksRests().map(px => Math.round(px * win.devicePixelRatio * 1000) / 1000)");
    if (!Array.isArray(stops) || !stops.includes(target)) throw Error(`No zoom stop at ${target} px`);
    const outward = target < from;
    for (const at of outward ? stops.toReversed() : stops) {
      if (typeof at !== "number" || (outward ? at >= from || at < target : at <= from || at > target)) continue;
      await j.input("wheel", x, y, outward ? 100 : -100);
      await j.until(`zoom to ${at} px per tile`, `${pixels}===${at}`);
      if (at <= 16) await buffer(at);
    }
    await j.until(`the requested ${target} px view`, `${pixels}===${target}`);
  };
  await j.rows([
    [
      "Open a smelter beside the loaded belts and drag the yard",
      async () => {
        await j.until(
          "the busy yard on the requested screen",
          `win.worksPieces('Belt').length > 500 && win.worksPieces('Loading dock').length >= 12 && win.innerWidth===${w} && win.innerHeight===${h} && Math.abs(win.devicePixelRatio-${screen.dpr})<0.001`,
        );
        if (process.env.LEAF_FRAMES_CARTS)
          await j.until("the other yards' carts on the road", `win.worksCarts?.().routes === ${HOMES * ROADS}`);
        await j.tap("Smelter", await near(-4, 0));
        await j.until("the placed smelter", placed(kind("smelter")));
        if (reference) await Bun.sleep(2000);
        if (process.env.LEAF_FRAMES_CARTS)
          console.log("Carts on opening", JSON.stringify(await j.read("[win.worksCarts(), win.framePeaks?.near]")));
        if (process.env.LEAF_FRAMES_ALLOCATIONS)
          console.log("Created opening", JSON.stringify(await j.read("win.allocations()")));
        await j.input("key", "Escape");
        await j.until("the closed card", `!document.querySelector("${card}")`);
        if (process.env.LEAF_FRAMES_BUILD) await edit();
        await j.input("down", x, y);
        const n = reference ? 20 : 2;
        for (let i = 1; i <= n; i++) await j.input("move", x + Math.round((160 * i) / n), y + Math.round((80 * i) / n));
        await j.input("up", x + 160, y + 80);
      },
    ],
    [
      "Zoom through the kept yard to the plan at four pixels a tile",
      async () => {
        await wheelTo(4);
        if (reference) await Bun.sleep(2000);
        if (process.env.LEAF_FRAMES_MAP) {
          await wheelTo(2);
          await j.until("the surrounding homes", "win.worksVisit().neighbours >= 4", 10_000);
          if (reference) await Bun.sleep(1500);
          console.log("Yards held around the plan", await j.read("win.worksVisit().neighbours"));
          await j.input("down", x, y);
          for (let i = 1; i <= 20; i++) await j.input("move", x + 20 * i, y + 5 * i);
          await j.input("up", x + 400, y + 100);
        }
        await wheelTo(16);
      },
    ],
  ]);
  if (process.env.LEAF_FRAMES_LAPS)
    console.log("Peak frame work by zoom", JSON.stringify(await j.read("win.framePeaks")));
  if (process.env.LEAF_FRAMES_ALLOCATIONS)
    console.log("Created through zoom", JSON.stringify(await j.read("win.allocations()")));
  if (!reference) return;
  if (process.env.PROFILE) await j.read('win.performance.mark("Works tab switch").startTime');
  if (process.env.LEAF_FRAMES_PLAY_ONLY) {
    await j.input("away", 300);
    await results(j, 0, "open, card, pan and zoom");
    return;
  }
  await j.rows([
    [
      "Catch up after a minute in another tab",
      async () => {
        if (process.env.LEAF_FRAMES_RESUME) {
          await wheelTo(32);
          // Watch the existing canvas across the real tab switch. A smaller
          // budget can stick, but a trip down and back to the same size is waste.
          await j.read(`(() => {
            const c = document.querySelector("#view");
            const size = () => c.width + "x" + c.height;
            const sizes = [size()];
            const observer = new win.MutationObserver(() => sizes.push(size()));
            observer.observe(c, { attributes: true, attributeFilter: ["width", "height"] });
            win.returnSizes = () => { observer.disconnect(); return sizes; };
            return true;
          })()`);
        }
        const tick = Number(await j.read("win.worksVisit().tick"));
        const reads = Number(await j.read("win.worksVisit().reads"));
        await j.input("away", 63_000);
        const count = await since();
        await results(j, 0, "open, card, pan and zoom");
        // Firefox can advance at reduced rate in a hidden tab. Chrome stops entirely and
        // normally takes a fresh copy. Both must show the elapsed minute on the yard's clock.
        await j.until("the elapsed minute on the yard clock", `win.worksVisit().tick >= ${tick + 600}`, 10_000);
        const countRead = Number(await j.read("win.worksVisit().reads")) - reads;
        console.log("New yard reads on return", countRead);
        if (countRead) console.log("Yard read on return", await j.read("win.worksVisit().readCost"));
        await Bun.sleep(3500);
        if (process.env.LEAF_FRAMES_RESUME) {
          const sizes = await j.read("win.returnSizes()");
          if (!Array.isArray(sizes) || !sizes.length) throw Error("No picture sizes on return");
          console.log("Picture sizes across the tab switch", sizes.join(" → "));
          if (sizes.length > 1 && sizes[0] === sizes.at(-1)) j.fail("The hidden yard resized and restored its picture");
        }
        await j.input("away", 300);
        await results(j, count, "return");
      },
    ],
  ]);
}
