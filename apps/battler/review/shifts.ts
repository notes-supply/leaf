// The stage is watched too: its zoom and where the board sits must not change while the window does not (the table is fitted above the bottom panel).
import { isRecord, outside } from "@sequoia-leaf/kit/net.ts";

import { V } from "../src/screen/stage.ts";

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export interface Shift {
  readonly score: number;
  readonly by: "browser" | "page" | "stage" | "fit";
  readonly input: boolean;
  readonly parts: readonly string[];
}

declare global {
  interface Window {
    shifts?: { take(at: string): Promise<string>; hold(on: boolean): void };
  }
}

const STATES =
  /^(chosen|lit|done|on|off|down|cant|ready|k-rise|k-bump|woke|tlit|thop|tdim|t\d|won|lost|drawn|here|now)$/;
const FRAME = /^#(bottom|shop|plan|stall|acorns|level|rustle|holdbtn|levelup|setout)$|^#stall\/[^/]+$/;
interface Source {
  readonly node: Node | null;
  readonly previousRect: DOMRectReadOnly;
  readonly currentRect: DOMRectReadOnly;
}
const isSource = (s: unknown): s is Source =>
  isRecord(s) && "node" in s && s.previousRect instanceof DOMRectReadOnly && s.currentRect instanceof DOMRectReadOnly;

const ROOTS = ["hud", "modal", "bottom", "rack", "picks"];
const MOST_PARTS = 4;

const boxOf = (r: DOMRectReadOnly): Box => ({ x: r.x, y: r.y, w: r.width, h: r.height });
const boxText = (b: Box): string => [b.x, b.y, b.w, b.h].map(Math.round).join(",");
const short = (key: string): string => key.split("/").slice(-3).join("/");
const words = (node: Element): string => {
  const text = (node.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 28);
  return text ? ` "${text}"` : "";
};

const shows = (node: Element): string =>
  [node, ...node.querySelectorAll("canvas")]
    .map((c) => (c instanceof HTMLCanvasElement ? `${c.width}x${c.height}` : ""))
    .join(",") + (node.textContent ?? "");

function stepOf(node: Element): string {
  if (node.id) return `#${node.id}`;
  const classes = [...node.classList].filter((c) => !STATES.test(c)).join(".");
  const data =
    node instanceof HTMLElement
      ? Object.entries(node.dataset).flatMap(([k, v]) => (k === "ref" ? [] : [`[${k}=${v ?? ""}]`]))
      : [];
  return `${node.tagName.toLowerCase()}${classes ? `.${classes}` : ""}${data.join("")}`;
}

function parts(
  root: Element,
  still: (node: Element) => boolean,
): { found: Map<string, { node: Element; box: Box }>; scrolled: number } {
  const found = new Map<string, { node: Element; box: Box }>();
  let scrolled = root.scrollTop + root.scrollLeft + scrollX + scrollY;
  const visit = (node: Element, key: string): void => {
    const seen = new Map<string, number>();
    for (const child of node.children) {
      const step = stepOf(child);
      const n = seen.get(step) ?? 0;
      seen.set(step, n + 1);
      const childKey = child.id ? step : `${key}/${step}:${n}`;
      if (!still(child)) continue;
      const box = boxOf(child.getBoundingClientRect());
      if (box.w < 1 || box.h < 1 || getComputedStyle(child).visibility === "hidden") continue;
      found.set(childKey, { node: child, box });
      scrolled += child.scrollTop + child.scrollLeft;
      visit(child, childKey);
    }
  };
  found.set(stepOf(root), { node: root, box: boxOf(root.getBoundingClientRect()) });
  visit(root, stepOf(root));
  return { found, scrolled };
}

function moving(): Element[] {
  return document.getAnimations().flatMap((a) => {
    const effect = a.effect;
    if (a.playState !== "running" || !(effect instanceof KeyframeEffect) || !effect.target) return [];
    if (a instanceof CSSTransition && a.transitionProperty === "width")
      return [effect.target.closest(".k-bar") ?? effect.target];
    const moves = effect.getKeyframes().some((k) => "transform" in k || "translate" in k || "scale" in k);
    return moves ? [effect.target] : [];
  });
}

function share(boxes: readonly Box[]): number {
  const cell = 4;
  const cols = Math.ceil(innerWidth / cell);
  const rows = Math.ceil(innerHeight / cell);
  const hit = new Uint8Array(cols * rows);
  let n = 0;
  for (const b of boxes) {
    const x0 = Math.max(0, Math.floor(b.x / cell));
    const x1 = Math.min(cols, Math.ceil((b.x + b.w) / cell));
    const y0 = Math.max(0, Math.floor(b.y / cell));
    const y1 = Math.min(rows, Math.ceil((b.y + b.h) / cell));
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        if (hit[y * cols + x]) continue;
        hit[y * cols + x] = 1;
        n++;
      }
  }
  return n / (cols * rows);
}

function kept(name: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(name) ?? "{}");
    return isRecord(v) ? v : {};
  } catch {
    return {};
  }
}

const frames = (n: number): Promise<void> =>
  new Promise((done) => {
    const next = (left: number): void => void (left <= 0 ? done() : requestAnimationFrame(() => next(left - 1)));
    next(n);
  });

const ALWAYS_IN = ["corner", "leave-top", "leave"];
const outOfWindow = (): Shift[] =>
  ALWAYS_IN.flatMap((id) => {
    const node = document.getElementById(id);
    const box = node?.getBoundingClientRect();
    if (!node || !box || box.width === 0 || getComputedStyle(node).visibility === "hidden") return [];
    const out = box.left < -0.5 || box.top < -0.5 || box.right > innerWidth + 0.5 || box.bottom > innerHeight + 0.5;
    return out
      ? [
          {
            score: 1,
            by: "fit",
            input: false,
            parts: [`#${id} ${boxText(boxOf(box))} in ${innerWidth}x${innerHeight}`],
          },
        ]
      : [];
  });

function slowReads(): void {
  const slow = kept("shifts.slow");
  const late = (path: string): number => {
    const best = Object.keys(slow)
      .filter((p) => path.startsWith(p))
      .toSorted((a, b) => b.length - a.length)[0];
    const ms = best === undefined ? 0 : slow[best];
    return typeof ms === "number" ? ms : 0;
  };
  const real = outside.fetch.bind(outside);
  outside.fetch = async (path, init) => {
    const at = new URL(path, location.href).pathname;
    const reading = (init?.method ?? "GET") === "GET";
    const fake = kept("shifts.fake");
    const res = reading && at in fake ? Response.json(fake[at]) : await real(path, init);
    const ms = reading ? late(at) : 0;
    if (ms > 0) await new Promise((r) => setTimeout(r, ms));
    return res;
  };
}

const CONTROLS = "button, a, input, [role=button], [role=tab], [role=radio]";
const RISING_MS = 300;

export function recordShifts(): void {
  slowReads();
  const shifts: Shift[] = [];
  const last: { at: Map<string, { node: Element; box: Box }> | null; scrolled: number; held: boolean } = {
    at: null,
    scrolled: 0,
    held: false,
  };
  const keyOf = new WeakMap<Element, string>();
  const press: { control: Element | null; key: string | null; until: number; at: number } = {
    control: null,
    key: null,
    until: 0,
    at: -Infinity,
  };
  const outermost = (node: Element | null): Element | null => {
    const outer = node?.parentElement?.closest(CONTROLS) ?? null;
    return outer ? outermost(outer) : node;
  };
  const down = (target: EventTarget | null): void => {
    const control = outermost(target instanceof Element ? target.closest(CONTROLS) : null);
    Object.assign(press, {
      control,
      key: control ? (keyOf.get(control) ?? null) : null,
      until: Infinity,
      at: performance.now(),
    });
  };
  const up = (): void => void (press.until = performance.now() + RISING_MS);
  addEventListener("pointerdown", (e) => down(e.target), { capture: true });
  addEventListener("keydown", () => down(document.activeElement), { capture: true });
  addEventListener("pointerup", up, { capture: true });
  addEventListener("keyup", up, { capture: true });
  const pressing = (): boolean => performance.now() < press.until;
  const ownPress = (key: string): boolean =>
    pressing() && press.key !== null && (key === press.key || key.startsWith(`${press.key}/`));
  const recent = (): boolean => performance.now() - press.at < 500;

  const described = (node: Node | null): string => {
    const part = node instanceof Element ? node : (node?.parentElement ?? null);
    if (!part) return "?";
    return `${short(keyOf.get(part) ?? stepOf(part))}${words(part)}`;
  };
  const counted = (node: Node | null): boolean =>
    node !== null &&
    !ROOTS.some((id) => document.getElementById(id)?.contains(node)) &&
    !(pressing() && press.control?.contains(node));
  const heard = (entries: PerformanceEntryList): void => {
    for (const e of entries) {
      if (last.held || !("value" in e) || typeof e.value !== "number" || e.value <= 0) continue;
      const all = "sources" in e && Array.isArray(e.sources) ? e.sources.filter(isSource) : [];
      const sources = all.filter((s) => counted(s.node));
      if (all.length > 0 ? sources.length === 0 : pressing()) continue;
      shifts.push({
        score: e.value,
        by: "browser",
        input: "hadRecentInput" in e && e.hadRecentInput === true,
        parts: sources.map(
          (s) => `${described(s.node)} ${boxText(boxOf(s.previousRect))}>${boxText(boxOf(s.currentRect))}`,
        ),
      });
    }
  };
  const observer = new PerformanceObserver((list) => heard(list.getEntries()));
  observer.observe({ type: "layout-shift", buffered: true });

  const stage = { fit: "", window: "", resized: Number.NEGATIVE_INFINITY };
  const watchStage = (): void => {
    if (!window.raid) return;
    const size = `${innerWidth}x${innerHeight}`;
    const fit = `zoom ${V.z}, board at ${V.bx},${V.by} of ${V.w}x${V.h}`;
    if (size !== stage.window) {
      if (stage.window) stage.resized = performance.now();
      stage.window = size;
    }
    if (stage.fit && fit !== stage.fit && !last.held && performance.now() - stage.resized > 1000)
      shifts.push({ score: 1, by: "stage", input: recent(), parts: [`${stage.fit} > ${fit}`] });
    stage.fit = fit;
  };
  const movedSince = (
    before: Map<string, { node: Element; box: Box }>,
    key: string,
    p: { node: Element; box: Box },
  ) => {
    const was = before.get(key);
    const frame = FRAME.test(key);
    const pressed = ownPress(key);
    if (!was || (!frame && pressed)) return [];
    const far = pressed ? 0 : Math.max(Math.abs(p.box.x - was.box.x), Math.abs(p.box.y - was.box.y));
    const grew = Math.max(Math.abs(p.box.w - was.box.w), Math.abs(p.box.h - was.box.h));
    if (!frame && was.node !== p.node && shows(was.node) !== shows(p.node)) return [];
    const by = frame ? Math.max(far, grew) : far;
    return by >= 1 ? [{ key, p, was: was.box, far: by }] : [];
  };
  const frame = (): void => {
    requestAnimationFrame(frame);
    watchStage();
    if (last.held) {
      last.at = null;
      return;
    }
    const busy = moving();
    const still = (node: Element): boolean => !busy.some((m) => m === node || m.contains(node));
    const now = new Map<string, { node: Element; box: Box }>();
    let scrolled = innerWidth * 1e6 + innerHeight;
    for (const id of ROOTS) {
      const root = document.getElementById(id);
      if (!root || root.hidden || root.getClientRects().length === 0) continue;
      const seen = parts(root, still);
      for (const [key, p] of seen.found) now.set(key, p);
      scrolled += seen.scrolled;
    }
    for (const [key, p] of now) keyOf.set(p.node, key);
    const before = last.scrolled === scrolled ? last.at : null;
    last.at = now;
    last.scrolled = scrolled;
    if (!before) return;
    const moved = [...now].flatMap(([key, p]) => movedSince(before, key, p));
    if (moved.length === 0) return;
    const far = Math.max(...moved.map((m) => m.far)) / Math.max(innerWidth, innerHeight);
    const score = share(moved.flatMap((m) => [m.was, m.p.box])) * Math.min(1, far);
    if (score <= 0) return;
    const largest = moved.toSorted((a, b) => b.p.box.w * b.p.box.h - a.p.box.w * a.p.box.h).slice(0, MOST_PARTS);
    shifts.push({
      score,
      by: "page",
      input: recent(),
      parts: largest.map((m) => `${short(m.key)}${words(m.p.node)} ${boxText(m.was)}>${boxText(m.p.box)}`),
    });
  };
  requestAnimationFrame(frame);

  window.shifts = {
    async take(at) {
      await frames(3);
      heard(observer.takeRecords());
      return JSON.stringify({ at, shifts: [...shifts.splice(0), ...outOfWindow()] });
    },
    hold(on) {
      last.held = on;
      last.at = null;
    },
  };
}
