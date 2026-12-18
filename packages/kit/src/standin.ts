import { CLOSE, type CountryToClient, decodeMove, encodeSnapshot, type Entry, type ToClient } from "@sequoia-leaf/core";

import { heard } from "./dom.ts";
import { isRecord, type LiveSocket, pretend, type Store } from "./net.ts";
import { SizeWatcher } from "./standin-size.ts";

export { CLOSE };

export interface Sent {
  method: string;
  path: string;
  body: unknown;
  keepalive: boolean;
  headers: Record<string, string>;
}

export type Reply = { status: number; body?: unknown } | Response | "offline";
export type Route = (sent: Sent) => Reply | Promise<Reply>;

export class MemoryStore implements Store {
  readonly map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
}

function unlessLetGo<T>(reply: T | Promise<T>, signal: AbortSignal | null | undefined): Promise<T> {
  return new Promise((resolve, reject) => {
    signal?.addEventListener("abort", () => reject(new DOMException("Let go", "AbortError")), { once: true });
    Promise.resolve(reply).then(resolve, reject);
  });
}

export class Listened extends EventTarget {
  listening = 0;
  override addEventListener(...args: Parameters<EventTarget["addEventListener"]>): void {
    super.addEventListener(...args);
    this.listening++;
  }
  override removeEventListener(...args: Parameters<EventTarget["removeEventListener"]>): void {
    super.removeEventListener(...args);
    this.listening--;
  }
}

export interface Standin {
  store: MemoryStore;
  sent: Sent[];
  went: string[];
  reloaded: { count: number };
  clock: { now: number; elapsed: number };
  wake(): void;
  leave(): void;
  hearing(): number;
  done(): void;
}

export async function until(holds: () => boolean, what: string, ms = 5000): Promise<void> {
  const by = performance.now() + ms;
  while (!holds()) {
    if (performance.now() > by) throw new Error(`Waited ${ms} ms for ${what}`);
    // oxlint-disable-next-line no-await-in-loop -- waiting on the page, a moment at a time
    await Bun.sleep(1);
  }
}

export function standin(
  routes: Record<string, Route | Reply>,
  opts: { href?: string; top?: boolean; store?: MemoryStore; width?: number; deadline?: number } = {},
): Standin {
  const store = opts.store ?? new MemoryStore();
  const tab = new MemoryStore();
  const sent: Sent[] = [];
  const went: string[] = [];
  const reloaded = { count: 0 };
  const clock = { now: 1_800_000_000_000, elapsed: 0 };
  const woken = new Set<() => void>();
  const leavers = new Set<() => void>();
  const done = pretend({
    async fetch(path, init = {}) {
      await Promise.resolve();
      const method = (init.method ?? "GET").toUpperCase();
      const body: unknown = typeof init.body === "string" ? JSON.parse(init.body) : null;
      const headers = Object.fromEntries(new Headers(init.headers).entries());
      const s: Sent = { method, path, body, keepalive: init.keepalive === true, headers };
      sent.push(s);
      const route = routes[`${method} ${path.split("?")[0] ?? path}`];
      const reply =
        typeof route === "function"
          ? await unlessLetGo(route(s), init.signal)
          : (route ?? { status: 404, body: { code: "not_found" } });
      if (reply === "offline") throw new TypeError("Failed to fetch");
      if (reply instanceof Response) return reply;
      return new Response(JSON.stringify(reply.body ?? null), {
        status: reply.status,
        headers: { "Content-Type": "application/json" },
      });
    },
    store: () => store,
    tab: () => tab,
    href: () => opts.href ?? "https://leaf.example/play/town/?x=1",
    top: () => opts.top ?? true,
    go: (url) => {
      went.push(url);
    },
    away: (url) => {
      went.push(url);
    },
    reload: () => {
      reloaded.count++;
    },
    now: () => clock.now,
    elapsed: () => clock.elapsed,
    socket: () => {
      throw new Error("No live connection in this test");
    },
    width: () => opts.width ?? 1280,
    deadline: opts.deadline ?? 10_000,
    wake: (fn) => {
      woken.add(fn);
      return () => {
        woken.delete(fn);
      };
    },
    leaving: (fn) => {
      leavers.add(fn);
      return () => {
        leavers.delete(fn);
      };
    },
  });
  const wake = (): void => {
    for (const fn of woken) fn();
  };
  const leave = (): void => {
    for (const fn of leavers) fn();
  };
  const hearing = (): number => woken.size + leavers.size;
  return { store, sent, went, reloaded, clock, wake, leave, hearing, done };
}

export const TESTER = {
  player: { id: "10000000-0000-0000-0000-00000000000a", username: "Tester" },
  rank: "captain",
  guest: false,
  leaf: 2450,
  xp: 5230,
  level: { number: 7, xp_into_level: 230, xp_for_next_level: 1400 },
  event_cursor: 140,
  coins: 300,
  version: 90,
};

export const GUEST = {
  player: { id: "10000000-0000-0000-0000-00000000000b", username: "Wanderer" },
  rank: null,
  guest: true,
  leaf: 1500,
  xp: 0,
  level: { number: 1, xp_into_level: 0, xp_for_next_level: 1000 },
  event_cursor: 0,
  coins: 300,
  version: 12,
};

export function membersOnly(asked: string[]): Record<string, Route> {
  const refuse = (s: Sent): Reply => {
    asked.push(s.path);
    return { status: 403, body: { code: "not_a_member" } };
  };
  return Object.fromEntries(
    [
      "GET /v1/me",
      "GET /v1/me/quests",
      "GET /v1/me/events",
      "GET /v1/me/events/stream",
      "GET /v1/game/guild/events",
      "GET /v1/game/guild/events/stream",
    ].map((route) => [route, refuse]),
  );
}

export function keptOpen(): { open: () => Response; say: (text: string) => void; opened: () => boolean } {
  const encoder = new TextEncoder();
  let newest: ReadableStreamDefaultController<Uint8Array> | null = null;
  return {
    open: () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            newest = c;
          },
        }),
        { status: 200, headers: { "Content-Type": "text/event-stream" } },
      ),
    say: (text) => newest?.enqueue(encoder.encode(text)),
    opened: () => newest !== null,
  };
}

export const HELLO = {
  status: 200,
  body: { sign_in: "https://api.example/auth/web/start?return_to=", leaf_spending: false, country: false },
};

export class FakeSocket implements LiveSocket {
  binaryType: BinaryType = "blob";
  readonly sent: (string | Uint8Array)[] = [];
  closed: number | null = null;
  readonly url: string;
  private readonly opens: ((e: Event) => void)[] = [];
  private readonly messages: ((e: MessageEvent) => void)[] = [];
  private readonly closes: ((e: CloseEvent) => void)[] = [];

  constructor(url: string) {
    this.url = url;
  }

  addEventListener(
    ...ear: ["open", (e: Event) => void] | ["message", (e: MessageEvent) => void] | ["close", (e: CloseEvent) => void]
  ): void {
    if (ear[0] === "open") this.opens.push(ear[1]);
    else if (ear[0] === "message") this.messages.push(ear[1]);
    else this.closes.push(ear[1]);
  }

  send(data: string | Uint8Array): void {
    this.sent.push(data);
  }

  close(code: number = CLOSE.done): void {
    this.closed = code;
  }

  open(): void {
    for (const fn of this.opens) fn(new Event("open"));
  }

  says(m: ToClient | CountryToClient): void {
    for (const fn of this.messages) fn(new MessageEvent("message", { data: JSON.stringify(m) }));
  }

  sends(bytes: Uint8Array<ArrayBuffer>): void {
    for (const fn of this.messages) fn(new MessageEvent("message", { data: bytes.buffer }));
  }

  snapshot(time: number, entries: readonly Entry[], tick = 1): void {
    this.sends(encodeSnapshot(tick, time, entries));
  }

  drop(code = 1006): void {
    for (const fn of this.closes) fn(new CloseEvent("close", { code }));
  }

  texts(): Record<string, unknown>[] {
    return this.sent.flatMap((s) => {
      if (typeof s !== "string") return [];
      const v: unknown = JSON.parse(s);
      return isRecord(v) ? [v] : [];
    });
  }

  moves() {
    return this.sent.flatMap((s) => (typeof s === "string" ? [] : [decodeMove(s)]));
  }
}

export function liveSockets(): { sockets: FakeSocket[]; done: () => void } {
  const sockets: FakeSocket[] = [];
  const done = pretend({
    socket: (url) => {
      const s = new FakeSocket(url);
      sockets.push(s);
      return s;
    },
  });
  return { sockets, done };
}

export const press = (on: EventTarget | null = null): void => heard({ is: "down", on });

const matchesOne = (e: Part, one: string): boolean =>
  one === e.localName ||
  (/^\[[\w-]+\]$/.test(one) && e.hasAttribute(one.slice(1, -1))) ||
  (/^\.[\w-]+$/.test(one) && e.className.split(" ").includes(one.slice(1))) ||
  (one === "[role='button']" && e.getAttribute("role") === "button") ||
  (one === "a[href]" && e.localName === "a" && e.getAttribute("href") !== null);

const blankPixels = (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
const inert: () => unknown = new Proxy(() => inert, {
  get: (_, name) => (name === "getImageData" ? blankPixels : inert),
  set: () => true,
});

export class Part extends EventTarget {
  readonly localName: string;
  readonly attrs = new Map<string, string>();
  readonly kids: Part[] = [];
  holder: Part | null = null;
  className = "";
  textContent = "";
  hidden = false;
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, string> & { setProperty: () => void } = Object.assign(Object.create(null), {
    setProperty: (): void => undefined,
  });
  scrollTop = 0;
  readonly classList = {
    add: (name: string): void => {
      if (!this.className.split(" ").includes(name)) this.className = `${this.className} ${name}`.trim();
    },
    remove: (name: string): void => {
      this.className = this.className
        .split(" ")
        .filter((c) => c !== "" && c !== name)
        .join(" ");
    },
    contains: (name: string): boolean => this.className.split(" ").includes(name),
    toggle: (name: string, on = !this.className.split(" ").includes(name)): boolean => {
      if (on) this.classList.add(name);
      else this.classList.remove(name);
      return on;
    },
  };
  readonly #root: boolean;
  constructor(tag: string, root = false) {
    super();
    this.localName = tag;
    this.#root = root;
  }
  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
  hasAttribute(name: string): boolean {
    return this.attrs.has(name);
  }
  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }
  getAttributeNames(): string[] {
    return [...this.attrs.keys()];
  }
  get childNodes(): Part[] {
    return [...this.kids];
  }
  get children(): Part[] {
    return [...this.kids];
  }
  get parentElement(): Part | null {
    return this.holder;
  }
  get lastElementChild(): Part | null {
    return this.kids.at(-1) ?? null;
  }
  appendChild<T>(kid: T): T {
    if (kid instanceof Part) this.#put(kid, this.kids.length);
    return kid;
  }
  before(...kids: unknown[]): void {
    for (const kid of kids)
      if (kid instanceof Part && this.holder) this.holder.#put(kid, this.holder.kids.indexOf(this));
  }
  replaceWith(...kids: unknown[]): void {
    this.before(...kids);
    this.remove();
  }
  #put(kid: Part, at: number): void {
    kid.remove();
    kid.holder = this;
    this.kids.splice(at, 0, kid);
    if (this.isConnected) page.put.push({ part: kid, transform: kid.style.transform ?? "" });
  }
  append(...kids: unknown[]): void {
    for (const kid of kids) this.appendChild(kid);
  }
  replaceChildren(...kids: unknown[]): void {
    for (const kid of this.kids.splice(0)) kid.holder = null;
    this.append(...kids);
  }
  remove(): void {
    const from = this.holder;
    if (!from) return;
    from.kids.splice(from.kids.indexOf(this), 1);
    this.holder = null;
  }
  *#out(): Generator<Part> {
    yield this;
    if (this.holder) yield* this.holder.#out();
  }
  get isConnected(): boolean {
    return [...this.#out()].some((at) => at.#root);
  }
  contains(other: unknown): boolean {
    return other instanceof Part && [...other.#out()].includes(this);
  }
  matches(selector: string): boolean {
    return selector.split(",").some((one) => matchesOne(this, one.trim()));
  }
  *#within(): Generator<Part> {
    for (const kid of this.kids) {
      yield kid;
      yield* kid.#within();
    }
  }
  querySelectorAll(selector: string): Part[] {
    const name = selector.replace(/^\./, "");
    return [...this.#within()].filter((at) => at.className.split(" ").includes(name) || at.localName === name);
  }
  querySelector(selector: string): Part | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  getBoundingClientRect(): { left: number; top: number; right: number; bottom: number; width: number; height: number } {
    const [x = 0, y = 0] =
      /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/
        .exec(this.style.transform ?? "")
        ?.slice(1)
        .map(Number) ?? [];
    return { left: x, top: y, right: x, bottom: y, width: 0, height: 0 };
  }
  closest(selector: string): Part | null {
    return [...this.#out()].find((at) => at.matches(selector)) ?? null;
  }
  checkVisibility(): boolean {
    const hidden = (at: Part): boolean =>
      at.hidden || at.attrs.has("hidden") || at.className.split(" ").includes("hid");
    return this.isConnected && ![...this.#out()].some(hidden);
  }
  getClientRects(): unknown[] {
    return this.checkVisibility() ? [{}] : [];
  }
  focus(): void {
    page.focused = this;
  }
  getContext(): unknown {
    return inert;
  }
}

const page: { focused: Part | null; put: { part: Part; transform: string }[] } = { focused: null, put: [] };

const PAGE_GLOBALS = ["document", "Element", "HTMLElement", "HTMLButtonElement", "ResizeObserver"] as const;

const PAGE_CLASSES = { Element: Part, HTMLElement: Part, HTMLButtonElement: Part, ResizeObserver: SizeWatcher };

export function aPage(): { body: Part; put: { part: Part; transform: string }[]; done: () => void } {
  const body = new Part("body", true);
  page.focused = null;
  page.put = [];
  const doc = {
    body,
    createElement: (tag: string) => new Part(tag),
    createTextNode: (text: string) => Object.assign(new Part("#text"), { textContent: text }),
    get activeElement(): Part | null {
      return page.focused;
    },
    querySelector: (): null => null,
  };
  const values: Record<(typeof PAGE_GLOBALS)[number], unknown> = { document: doc, ...PAGE_CLASSES };
  for (const name of PAGE_GLOBALS) Object.defineProperty(globalThis, name, { value: values[name], configurable: true });
  return {
    body,
    put: page.put,
    done: () => {
      for (const name of PAGE_GLOBALS) Reflect.deleteProperty(globalThis, name);
    },
  };
}

export function blankCanvas(): { created: number; gpu: number } {
  const pen: object = new Proxy(
    {},
    {
      get: (_, name) =>
        name === "getImageData"
          ? blankPixels
          : name === "createImageData"
            ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
            : name === "createRadialGradient"
              ? () => ({ addColorStop: () => undefined })
              : () => undefined,
      set: () => true,
    },
  );
  class Picture {
    src = "";
    addEventListener(): void {}
  }
  const counts = { created: 0, gpu: 0 };
  Object.assign(globalThis, {
    document: {
      createElement: (tag: string) => {
        if (tag === "canvas") counts.created++;
        let opened = false;
        const events = new EventTarget();
        return {
          width: 1,
          height: 1,
          addEventListener: events.addEventListener.bind(events),
          removeEventListener: events.removeEventListener.bind(events),
          dispatchEvent: events.dispatchEvent.bind(events),
          getContext: (kind: string, opts?: CanvasRenderingContext2DSettings) => {
            if (tag === "canvas" && kind === "2d" && !opened) {
              opened = true;
              if (opts?.willReadFrequently !== true) counts.gpu++;
            }
            return pen;
          },
        };
      },
    },
    Image: Picture,
    HTMLImageElement: Picture,
  });
  return counts;
}
export const noCanvas = (): void =>
  void Object.assign(globalThis, { document: undefined, Image: undefined, HTMLImageElement: undefined });
