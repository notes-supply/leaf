import {
  browserOf,
  fromMacro,
  GAME_OF,
  type Page,
  PAGE_ERROR_MESSAGE,
  PAGE_ERROR_STACK,
  PAGE_ERRORS_PATH,
  type PageError,
  type PageErrorKind,
} from "@sequoia-leaf/core";
import { rulesVersions } from "@sequoia-leaf/core/build/rules.ts" with { type: "macro" };
import { CALL_SERVER_STEPS, type CallReport } from "@sequoia-leaf/core/page-errors.ts";
import type {
  FrameReport,
  MemoryReport,
  NowhereReport,
  PageMemory,
  PageReport,
} from "@sequoia-leaf/core/page-errors.ts";

import { watchFrames } from "./frame-report.ts";
import { start, type Where } from "./live.ts";
import { ask, isRecord, outside } from "./net.ts";
import type { Trouble } from "./play.ts";
import type { LiveStatus } from "./realtime.ts";
import { type Release, Scope, scope, TAKEN, timedTask } from "./scope.ts";

// The version of each game's rules this page was built with, made as it was built.
const RULES = fromMacro("rulesVersions", () => rulesVersions());

export const MOST = 5;
export const LIVE_DOWN_MS = 60_000;
export const AGAIN_MS = 15_000;
const RELOADS = 3;

export function plain(text: string, most: number): string {
  return text
    .replace(/([\w/.:%-])([?#][^\s)'"`]*)/g, (_, before: string, query: string) => {
      const at = /:\d+:\d+$/.exec(query);
      return before + (at?.[0] ?? "");
    })
    .slice(0, most);
}

interface Watch {
  memory?: () => PageMemory;
  readonly sc: Scope;
  memoryTimer?: Release;
  outOfMemory?: boolean;
  readonly page: Page;
  readonly said: Set<string>;
  readonly liveDownMs: number;
  liveTimer: ReturnType<typeof setTimeout> | null;
  stop: () => void;
}

let watch: Watch | null = null;

/** Active pages already send a frame report each minute. A resting page can
 * still be holding pictures. Tell once a minute there too, while visible. */
export function watchMemory(read: () => PageMemory): () => void {
  const w = watch;
  if (!w) return () => {};
  w.memory = read;
  // A suspended tab can deliver an overdue timer beside its first frame back.
  // Count a visible minute, starting again when the page comes back.
  const unlisten =
    typeof document === "undefined" ? undefined : w.sc.on(document, "visibilitychange", () => afterMinute(w));
  afterMinute(w);
  return () => {
    unlisten?.();
    if (w.memory === read) {
      w.memoryTimer?.();
      delete w.memory;
    }
  };
}

function afterMinute(w: Watch): void {
  if (!w.memory) return;
  w.memoryTimer?.();
  if (typeof document !== "undefined" && document.hidden) {
    delete w.memoryTimer;
    return;
  }
  w.memoryTimer = w.sc.after(
    61_000,
    () => {
      if (typeof document === "undefined" || !document.hidden) {
        const memory = sampleMemory(w);
        if (memory) post({ ...pageReport(w.page), kind: "memory", memory });
      }
      afterMinute(w);
    },
    "memory",
  );
}

function sampleMemory(w: Watch): PageMemory | undefined {
  try {
    return w.memory?.();
  } catch {
    // Even a failed reading must leave the original report intact.
    return undefined;
  }
}

export function report(kind: PageErrorKind, message: string, stack = ""): void {
  if (!watch) return;
  // A painter can have filled the ordinary allowance with fallback notices.
  const oom = !!watch.memory && (kind === "error" || kind === "rejection") && /out of memory/i.test(message);
  if (oom ? watch.outOfMemory : watch.said.size >= MOST) return;
  if (oom) watch.outOfMemory = true;
  const key = `${kind} ${message}`;
  if (watch.said.has(key)) return;
  watch.said.add(key);
  const memory = oom ? sampleMemory(watch) : undefined;
  post({
    ...pageReport(watch.page),
    ...(memory ? { memory } : {}),
    kind,
    message: plain(message, PAGE_ERROR_MESSAGE),
    stack: plain(stack, PAGE_ERROR_STACK),
  });
}

export function pageReport(page: Page): PageReport {
  const build =
    typeof document === "undefined" ? null : document.querySelector("script[data-guard]")?.getAttribute("data-build");
  return {
    page,
    version: RULES[GAME_OF[page]].slice(0, 64),
    ...(build ? { build } : {}),
    browser: browserOf(typeof navigator === "undefined" ? "" : navigator.userAgent),
  };
}

/** What a page has told Leaf once, and tells no more. */
const toldOnce = new Set<"nowhere">();

/** Tells Leaf, once a page, that no free home fits the member's yard (`NowhereReport`): counted, never logged. */
export function reportNowhere(): void {
  if (watch === null || toldOnce.has("nowhere")) return;
  toldOnce.add("nowhere");
  post({ ...pageReport(watch.page), kind: "nowhere" });
}

function post(body: PageError | FrameReport | NowhereReport | MemoryReport | CallReport): void {
  void ask(PAGE_ERRORS_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  });
}

export class CallOpening {
  readonly #life = new Scope();
  readonly #ms: CallReport["ms"] = {};
  readonly #server: CallReport["server_ms"] = {};
  readonly #platform: CallReport["platform"];
  session: CallReport["session"] = "unknown";
  reused = false;

  constructor(platform: string | null, events: EventTarget = window) {
    this.#platform = platform === "desktop" || platform === "mobile" ? platform : "other";
    this.mark("page");
    this.#life.on(events, "pagehide", () => this.finish("left"));
    this.#life.on(events, TAKEN, () => this.finish("closed"));
  }

  mark(step: keyof CallReport["ms"]): void {
    this.#ms[step] = Math.round(outside.elapsed());
  }

  server(times: unknown): void {
    if (!isRecord(times)) return;
    for (const step of CALL_SERVER_STEPS) {
      const ms = times[step];
      if (typeof ms === "number" && Number.isSafeInteger(ms) && ms >= 0) this.#server[step] = ms;
    }
  }

  finish(outcome: CallReport["outcome"]): void {
    if (this.#life.closed) return;
    this.#life.close();
    if (outcome === "open") this.mark("input");
    const { build, browser } = pageReport("town");
    post({
      kind: "call_open",
      ...(build ? { build } : {}),
      browser,
      platform: this.#platform,
      session: this.session,
      reused: this.reused,
      outcome,
      ms: this.#ms,
      server_ms: this.#server,
    });
  }
}

export type CallTrouble =
  "sdk_import" | "sdk_threw" | "ready_slow" | "ready_late" | "ready_unparsed" | "authorize_failed";

const toldOfCall = new Set<CallTrouble>();

export function callTrouble(page: Page, why: CallTrouble, platform: string, detail = ""): void {
  if (toldOfCall.has(why)) return;
  toldOfCall.add(why);
  const message = `${why} platform=${platform}${detail === "" ? "" : ` ${detail}`}`;
  post({ ...pageReport(page), kind: "call", message: plain(message, PAGE_ERROR_MESSAGE), stack: "" });
}

export function forgetCallTrouble(): void {
  toldOfCall.clear();
}

function thrown(what: unknown): [string, string] {
  if (what instanceof Error) return [`${what.name}: ${what.message}`, what.stack ?? ""];
  return [String(what), ""];
}

function onError(e: Event): void {
  const [message, stack] = "error" in e && e.error !== null && e.error !== undefined ? thrown(e.error) : ["", ""];
  report("error", message || ("message" in e && typeof e.message === "string" ? e.message : "An error"), stack);
}

function onRejection(e: Event): void {
  report("rejection", ...thrown("reason" in e ? e.reason : undefined));
}

function wasReloaded(): boolean {
  if (typeof performance === "undefined") return false;
  const [navigation] = performance.getEntriesByType("navigation");
  return navigation !== undefined && "type" in navigation && navigation.type === "reload";
}

export function watchPage(
  page: Page,
  options: { target?: EventTarget; reloaded?: boolean; liveDownMs?: number } = {},
): () => void {
  watch?.stop();
  const target = options.target ?? (typeof window === "undefined" ? new EventTarget() : window);
  target.addEventListener("error", onError);
  target.addEventListener("unhandledrejection", onRejection);
  const stopFrames = watchFrames(
    (sample) => {
      const memory = sampleMemory(mine);
      post({ ...pageReport(page), ...sample, kind: "slow", ...(memory ? { memory } : {}) });
      afterMinute(mine);
    },
    (leave) => outside.leaving(leave),
  );
  const mine: Watch = {
    sc: scope(),
    page,
    said: new Set(),
    liveDownMs: options.liveDownMs ?? LIVE_DOWN_MS,
    liveTimer: null,
    stop: () => {
      stopFrames();
      mine.sc.close();
      target.removeEventListener("error", onError);
      target.removeEventListener("unhandledrejection", onRejection);
      if (mine.liveTimer !== null) clearTimeout(mine.liveTimer);
      if (watch === mine) watch = null;
    },
  };
  watch = mine;
  countLoad(page, options.reloaded ?? wasReloaded());
  void start().then(signedIn);
  return mine.stop;
}

function signedIn(where: Where): void {
  if (where.mode === "none") report("no_server", "No Leaf answered /v1/game/hello");
  else if (where.mode === "shut" && where.why === "closed") report("sign_in", "Leaf did not say who the player is");
}

function countLoad(page: Page, reloaded: boolean): void {
  const tab = outside.tab();
  const key = `report.loads.${page}`;
  const now = outside.now();
  try {
    const [count, at] = (tab?.getItem(key) ?? "0 0").split(" ").map(Number);
    const inRow = reloaded && now - (at ?? 0) < AGAIN_MS ? (count ?? 0) + 1 : 0;
    tab?.setItem(key, `${inRow} ${now}`);
    if (inRow === RELOADS) report("reloads", `Loaded itself again ${RELOADS} times in a row`);
  } catch {}
}

export function failedToOpen(trouble: Trouble): void {
  if (trouble === "closed" || trouble === "unreadable") {
    report("first_read", `Could not open the game: ${trouble}`);
  }
}

export function heardLive(status: LiveStatus): void {
  const mine = watch;
  if (mine === null) return;
  if (status === "connecting" || status === "closed") {
    mine.liveTimer ??= setTimeout(
      timedTask("live watch", () => report("live", `Out of the live room for ${Math.round(mine.liveDownMs / 1000)} s`)),
      mine.liveDownMs,
    );
    return;
  }
  if (mine.liveTimer !== null) clearTimeout(mine.liveTimer);
  mine.liveTimer = null;
}
