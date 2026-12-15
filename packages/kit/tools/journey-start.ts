/** The watchdog can kill the whole process group. Save the last answer while
 * the browser can still give it, independently of navigation and of stdin. */
import { appendFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const state = `(() => {
  const frame = document.querySelector("iframe.door-frame")?.contentWindow;
  const opening = frame?.works?.view?.()?.opening;
  return {
    page: location.href === "about:blank" ? "blank" : document.querySelector("script[data-guard]")?.dataset.page ?? "loading",
    readyState: document.readyState, fonts: document.fonts.status,
    stage: window.town?.door?.() ?? (document.querySelector("#arrival") ? "letter" : "before Town"),
    works: frame ? {
      readyState: frame.document.readyState, fonts: frame.document.fonts.status,
      controls: typeof frame.worksScreenAt === "function",
      firstFrame: opening?.firstFrame, nearIn: opening?.nearIn, farMaps: opening?.farMaps, countryMap: opening?.countryMap
    } : null,
  };
})()`;

// Keep asset filenames and fixed routes. Never keep query strings, headers,
// request bodies, sign-in destinations or arguments passed to console.error.
export function routeOf(url: string): string {
  const path = URL.parse(url)?.pathname ?? "";
  if (path === "/v1/me/events/stream" || path === "/v1/game/guild/events/stream") return path;
  if (/^\/play\/(?:[a-z]+\/)?(?:[\w.-]+\.(?:js|css|html|woff2|png|svg))?$/.test(path)) return path;
  return /^\/(?:sign-in|v1\/(?:me|game\/(?:live|play\/(?:town|works)|world)))$/.test(path) ? path : "other";
}

export class Startup {
  private readonly pending = new Map<string, { at: number; route: string }>();
  private timer?: ReturnType<typeof setInterval>;
  private closed = false;

  private readonly dir: string;
  constructor(dir: string) {
    this.dir = dir;
  }

  private log(fields: object) {
    appendFileSync(join(this.dir, "browser.jsonl"), JSON.stringify({ at: Date.now(), ...fields }) + "\n");
  }

  // CDP and BiDi see pending documents, scripts and fetches even when the
  // document's main thread cannot run a diagnostic script.
  event(method: unknown, params: unknown) {
    if (this.closed || !record(params)) return;
    const request = record(params.request) ? params.request : {};
    const key = params.requestId ?? request.request;
    if (typeof key === "string") {
      if (method === "Network.requestWillBeSent" || method === "network.beforeRequestSent")
        this.pending.set(key, { at: Date.now(), route: routeOf(String(request.url)) });
      if (method === "Network.loadingFinished" || method === "network.responseCompleted") this.pending.delete(key);
      if (method === "Network.loadingFailed" || method === "network.fetchError") {
        this.log({ failed: this.pending.get(key)?.route ?? "other" });
        this.pending.delete(key);
      }
    }
    if (
      (method === "Runtime.consoleAPICalled" && params.type === "error") ||
      (method === "log.entryAdded" && params.level === "error") ||
      method === "Runtime.exceptionThrown"
    ) {
      const error = record(params.exceptionDetails) ? params.exceptionDetails : params;
      const stack = record(error.stackTrace) ? error.stackTrace.callFrames : null;
      const source = Array.isArray(stack) && record(stack[0]) ? stack[0] : error;
      const kind = record(error.exception) ? error.exception.className : String(error.text).split(":")[0];
      this.log({
        error: typeof kind === "string" && /^[A-Za-z]*Error$/.test(kind) ? kind : "console.error",
        source: routeOf(String(source.url)),
        line: source.lineNumber,
        column: source.columnNumber,
      });
    }
  }

  watch(read: (expression: string) => Promise<unknown>, capture: () => Promise<unknown>) {
    let reading = false,
      shooting = false,
      last = 0,
      previous = "";
    const sample = () => {
      this.log({ pending: [...this.pending.values()], reading });
      if (!reading) {
        reading = true;
        void read(state)
          .then(
            (page) => {
              if (record(page)) {
                const stage = JSON.stringify([page.page, page.stage, !!page.works]);
                if (previous && stage !== previous) last = 0;
                previous = stage;
              }
              return this.log({ page });
            },
            () => this.log({ unreadable: true }),
          )
          .finally(() => {
            reading = false;
          });
      }
      if (!shooting && Date.now() - last >= 10000) {
        shooting = true;
        last = Date.now();
        void capture()
          .then((png) => {
            if (typeof png !== "string") return this.log({ screenshot: false });
            const file = join(this.dir, "startup.png");
            writeFileSync(file + ".tmp", Buffer.from(png, "base64"));
            renameSync(file + ".tmp", file);
            return this.log({ screenshot: true });
          })
          .catch(() => this.log({ screenshot: false }))
          .finally(() => {
            shooting = false;
          });
      }
    };
    this.timer = setInterval(sample, 1000);
    this.timer.unref();
    sample();
  }

  stop() {
    this.closed = true;
    clearInterval(this.timer);
  }
}

const dir = process.env.LEAF_JOURNEY_EVIDENCE;
export const startup = dir && process.env.LEAF_JOURNEY_ENGINE ? new Startup(dir) : undefined;
