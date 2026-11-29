/**
 * A review entry like tour.ts, served by the local play server. Stage a yard before opening it so
 * loading, commands, clock recovery and the simulation all use the ordinary Leaf connection.
 * In the console, await profile.sample("still" | "pan" | "far" | "rest", milliseconds).
 * Pass ?gpu to sample the GPU clock separately. Headless Firefox needs reduced timer precision off.
 */
import { ALL_GOALS, GOALS, isNode, NONE, studyRefusal } from "@sequoia-leaf/factory";
import { Scope, scope } from "@sequoia-leaf/kit/scope.ts";

import { pan, zoom } from "../src/camera.ts";
import { floorWaiting, picture } from "../src/scene.ts";
import { S } from "../src/state.ts";
import { exercise } from "./exercise.ts";
import { installHandles } from "./handles.ts";

type Scene = "still" | "pan" | "far" | "rest";
const wait = (ms: number): Promise<void> => new Promise((done) => scope().after(ms, done));
const heapSize = (): number =>
  (performance as Performance & { readonly memory?: { readonly usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
const elapsed = new Float64Array(131072);
const native = Object.getOwnPropertyDescriptor(Scope.prototype, "frame");
const callFrame: (this: Scope, fn: FrameRequestCallback) => () => void = native?.value;
const seen = new WeakMap<FrameRequestCallback, FrameRequestCallback>();
const gpuMs: number[] = [];
let active: Scene | null = null;
let n = 0;
let previousHeap = 0;
let allocated = 0;
let last = -1;
let maxGap = 0;
let focused = true;
Document.prototype.hasFocus = (): boolean => focused;

function gpuClock(context: WebGL2RenderingContext) {
  const ext: unknown = context.getExtension("EXT_disjoint_timer_query_webgl2");
  if (!ext || typeof ext !== "object" || !("TIME_ELAPSED_EXT" in ext) || !("GPU_DISJOINT_EXT" in ext)) return null;
  const clock = Number(ext.TIME_ELAPSED_EXT);
  const disjoint = Number(ext.GPU_DISJOINT_EXT);
  const q = context.createQuery();
  let pending = false;
  return {
    begin(): boolean {
      if (pending) {
        if (!context.getQueryParameter(q, context.QUERY_RESULT_AVAILABLE)) return false;
        if (!context.getParameter(disjoint))
          gpuMs.push(Number(context.getQueryParameter(q, context.QUERY_RESULT)) / 1e6);
        pending = false;
      }
      context.beginQuery(clock, q);
      return true;
    },
    end(): void {
      context.endQuery(clock);
      pending = true;
    },
  };
}

let gpu: ReturnType<typeof gpuClock> = null;
function timed(fn: FrameRequestCallback): FrameRequestCallback {
  return (t) => {
    if (!active) return fn(t);
    const query = n % 17 === 0 && gpu?.begin();
    const start = performance.now();
    if (active === "pan") pan(Math.cos(t / 1200) * 4, 0);
    fn(t);
    const end = performance.now();
    if (query) gpu?.end();
    // Several callbacks can share a frame, including a card being placed beside the yard.
    if (last !== t) {
      if (last >= 0) maxGap = Math.max(maxGap, t - last);
      last = t;
      if (n >= elapsed.length) throw new Error("Shorten the sample");
      elapsed[n++] = 0;
    }
    elapsed[n - 1] = (elapsed[n - 1] ?? 0) + end - start;
    const heap = heapSize();
    if (heap) {
      if (heap >= previousHeap) allocated += heap - previousHeap;
      previousHeap = heap;
    }
  };
}
Scope.prototype.frame = function (fn) {
  let wrapped = seen.get(fn);
  if (!wrapped) seen.set(fn, (wrapped = timed(fn)));
  return callFrame.call(this, wrapped);
};
const { page } = await import("../src/main.ts");
const opened = await page;
if (!opened) throw new Error("The Works did not open");
installHandles(opened);
const context = picture.getContext("webgl2");
if (context && new URLSearchParams(location.search).has("gpu")) gpu = gpuClock(context);
const works = window.works;
if (!works) throw new Error("Missing review handles");

const usualZoom = S.view.z;
const profile = {
  settled: () => floorWaiting() === 0,
  /** Advance just the simulation target, as on the first frame after the machine slept. */
  jump(ms: number): void {
    opened.advance(0, performance.now() + ms);
  },
  free() {
    const w = S.world;
    const tile = w.kind.findIndex((k, i) => {
      const plot = w.land.plots[w.land.plot[i] ?? -1];
      return (
        k === NONE &&
        w.part[i] === 0 &&
        w.land.water[i] !== 1 &&
        (w.land.tree[i] ?? -1) < 0 &&
        plot !== undefined &&
        w.plots.includes(plot.plot)
      );
    });
    if (tile < 0) throw new Error("No free tile");
    return { x: tile % w.land.w, y: Math.floor(tile / w.land.w), tile };
  },
  undo: () => works.act({ do: "undo", entry: S.world.history.at(-1)?.id }),
  research: () => {
    const target = ALL_GOALS.find((k) => !isNode(k) && studyRefusal(S.world, k) === null);
    return target !== undefined ? works.act({ do: "study", research: GOALS[target]?.id }) : "No research available";
  },
  async sample(scene: Scene, ms = 8000) {
    if (active) throw new Error("A sample is running");
    if (scene === "far") while (S.view.z > 1 && zoom(-1, innerWidth / 2, innerHeight / 2)) {}
    if (scene !== "far") while (S.view.z < usualZoom && zoom(1, innerWidth / 2, innerHeight / 2)) {}
    focused = scene !== "rest";
    window.dispatchEvent(new Event("focus"));
    await wait(2500);
    n = maxGap = allocated = 0;
    last = -1;
    previousHeap = heapSize();
    gpuMs.length = 0;
    active = scene;
    const started = performance.now();
    await wait(ms);
    active = null;
    const seconds = (performance.now() - started) / 1000;
    const sorted = elapsed.subarray(0, n).toSorted();
    return {
      scene,
      frames: n,
      fps: n / seconds,
      maxGap,
      p50: sorted[Math.floor(n / 2)],
      p99: sorted[Math.floor(n * 0.99)],
      worst: sorted.at(-1),
      msPerSecond: sorted.reduce((a, b) => a + b, 0) / seconds,
      bytesPerFrame: previousHeap ? allocated / n : null,
      gpuMedianMs: gpuMs.toSorted((a, b) => a - b)[Math.floor(gpuMs.length / 2)] ?? null,
      picture: [picture.width, picture.height],
      z: S.view.z,
      holds: works.holds(),
    };
  },
};
Object.assign(window, { profile, soak: () => exercise(profile, S.world, works) });
