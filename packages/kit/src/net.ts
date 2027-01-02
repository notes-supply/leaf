import { PURSE_HEADER, readBalances } from "@sequoia-leaf/core";

import { inCall, withLaunch } from "./launch.ts";
import { fromLeaf } from "./purse.ts";
import { timedTask } from "./scope.ts";
import { fromTown, inTown } from "./shell.ts";

export interface LiveSocket {
  binaryType: BinaryType;
  send(data: string | Uint8Array<ArrayBuffer>): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: "open", fn: (e: Event) => void): void;
  addEventListener(type: "message", fn: (e: MessageEvent) => void): void;
  addEventListener(type: "close", fn: (e: CloseEvent) => void): void;
}

export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

export interface Outside {
  fetch(path: string, init?: RequestInit): Promise<Response>;
  store(): Store | null;
  tab(): Store | null;
  href(): string;
  top(): boolean;
  go(url: string): void;
  away(url: string): void;
  reload(): void;
  now(): number;
  elapsed(): number;
  socket(url: string): LiveSocket;
  width(): number;
  hidden(): boolean;
  wake(fn: () => void): () => void;
  leaving(fn: () => void): () => void;
  deadline: number;
}

export function onWake(fn: () => void): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => undefined;
  const shown = (): void => {
    if (document.visibilityState === "visible") fn();
  };
  document.addEventListener("visibilitychange", shown);
  window.addEventListener("focus", fn);
  window.addEventListener("online", fn);
  return () => {
    document.removeEventListener("visibilitychange", shown);
    window.removeEventListener("focus", fn);
    window.removeEventListener("online", fn);
  };
}

export function onLeaving(fn: () => void): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => undefined;
  const hidden = (): void => {
    if (document.visibilityState === "hidden") fn();
  };
  window.addEventListener("pagehide", fn);
  document.addEventListener("visibilitychange", hidden);
  const town = fromTown((msg) => {
    if (msg.town === "closing") fn();
  });
  return () => {
    window.removeEventListener("pagehide", fn);
    document.removeEventListener("visibilitychange", hidden);
    town();
  };
}

function browserStore(kind: "localStorage" | "sessionStorage"): Store | null {
  try {
    return typeof globalThis[kind] === "undefined" ? null : globalThis[kind];
  } catch {
    return null;
  }
}

function isTop(): boolean {
  try {
    return typeof window !== "undefined" && (window.top === window || (inCall() && !inTown()));
  } catch {
    return false;
  }
}

export const outside: Outside = {
  fetch: (path, init) => fetch(path, init),
  store: () => browserStore("localStorage"),
  tab: () => browserStore("sessionStorage"),
  href: () => (typeof location === "undefined" ? "" : location.href),
  top: isTop,
  go: (url) => {
    location.assign(withLaunch(url, location.href));
  },
  away: (url) => {
    try {
      (window.top ?? window).location.assign(url);
    } catch {
      location.assign(url);
    }
  },
  reload: () => {
    location.reload();
  },
  now: () => Date.now(),
  elapsed: () => performance.now(),
  socket: (url) => new WebSocket(url),
  width: () => (typeof innerWidth === "number" ? innerWidth : 0),
  hidden: () => typeof document !== "undefined" && document.visibilityState === "hidden",
  wake: onWake,
  leaving: onLeaving,
  deadline: 10_000,
};

export function pretend(parts: Partial<Outside>): () => void {
  const was = { ...outside };
  Object.assign(outside, parts);
  return () => {
    Object.assign(outside, was);
  };
}

export interface Answer {
  status: number;
  body: unknown;
}

const within = (ms: number, also?: AbortSignal | null): AbortSignal =>
  also ? AbortSignal.any([also, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);

function purseOf(res: Response): void {
  const said = res.headers.get(PURSE_HEADER);
  if (said === null) return;
  try {
    const word = readBalances(JSON.parse(said));
    if (word) fromLeaf(word);
  } catch {}
}

export const ask = (path: string, init: RequestInit = {}): Promise<Answer> => request(path, init, true);

export const askAhead = (path: string, init: RequestInit = {}): Promise<Answer> => request(path, init, false);

async function request(path: string, init: RequestInit, takePurse: boolean): Promise<Answer> {
  let res: Response;
  const signal = within(outside.deadline, init.signal);
  try {
    res = await outside.fetch(path, { credentials: "same-origin", ...init, signal });
  } catch {
    return { status: 0, body: null };
  }
  if (takePurse) purseOf(res);
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

export async function askText(path: string): Promise<string | null> {
  try {
    const res = await outside.fetch(path, { credentials: "same-origin", signal: within(outside.deadline) });
    return res.status === 200 ? await res.text() : null;
  } catch {
    return null;
  }
}

export const put = (path: string, body: unknown, keepalive = false): Promise<Answer> =>
  ask(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive,
  });

export const savesData = (): boolean =>
  typeof navigator !== "undefined" && Reflect.get(Reflect.get(navigator, "connection") ?? {}, "saveData") === true;

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export interface Backoff {
  readonly first: number;
  readonly most: number;
  readonly jitter: number;
}

export const backoff = (b: Backoff, tries: number, chance: number = Math.random()): number =>
  Math.min(b.most, b.first * 2 ** Math.max(0, tries)) * (1 + b.jitter * chance);

export interface Frame {
  id: number | null;
  type: string;
  data: string | null;
}

export function frames(text: string): { frames: Frame[]; rest: string } {
  const out: Frame[] = [];
  const parts = text.replace(/\r\n?/g, "\n").split("\n\n");
  const rest = parts.pop() ?? "";
  for (const part of parts) {
    let id: number | null = null;
    let type = "message";
    const data: string[] = [];
    for (const line of part.split("\n")) {
      if (line === "" || line.startsWith(":")) continue;
      const at = line.indexOf(":");
      const field = at < 0 ? line : line.slice(0, at);
      const value = at < 0 ? "" : line.slice(at + 1).replace(/^ /, "");
      if (field === "id" && /^\d+$/.test(value)) id = Number(value);
      else if (field === "event") type = value;
      else if (field === "data") data.push(value);
    }
    if (id === null && data.length === 0) continue;
    out.push({ id, type, data: data.length > 0 ? data.join("\n") : null });
  }
  return { frames: out, rest };
}

export interface Heard {
  id: number;
  type: string;
  data: unknown;
}

export interface Listening {
  stop(): void;
}

export const STREAM_BACKOFF: Backoff = { first: 2000, most: 60_000, jitter: 0.25 };
export const STREAM_QUIET = 45_000;

export function listen(
  path: string,
  hear: (e: Heard) => void,
  opts: { after?: number; opened?: (at: number) => void } = {},
): Listening {
  let last = opts.after ?? null;
  let stopped = false;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let current: AbortController | null = null;

  function take(text: string, held: { rest: string }): void {
    const read = frames(held.rest + text);
    held.rest = read.rest;
    for (const f of read.frames) {
      if (f.id !== null) last = f.id;
      if (f.data === null) {
        if (f.id !== null) opts.opened?.(f.id);
        continue;
      }
      let data: unknown = null;
      try {
        data = JSON.parse(f.data);
      } catch {
        continue;
      }
      if (f.id !== null) hear({ id: f.id, type: f.type, data });
    }
  }

  async function once(): Promise<"again" | "done"> {
    const url = last === null ? path : `${path}${path.includes("?") ? "&" : "?"}after=${last}`;
    const conn = new AbortController();
    current = conn;
    let quiet = setTimeout(
      timedTask("live retry", () => conn.abort()),
      outside.deadline,
    );
    try {
      const res = await outside.fetch(url, {
        credentials: "same-origin",
        headers: { Accept: "text/event-stream" },
        signal: conn.signal,
      });
      if (res.status === 401 || res.status === 403) return "done";
      if (!res.ok || !res.body) return "again";
      tries = 0;
      const reader = res.body.getReader();
      conn.signal.addEventListener("abort", () => void reader.cancel().catch(() => undefined), { once: true });
      const decoder = new TextDecoder();
      const held = { rest: "" };
      for (;;) {
        clearTimeout(quiet);
        quiet = setTimeout(
          timedTask("live retry", () => conn.abort()),
          STREAM_QUIET,
        );
        // oxlint-disable-next-line no-await-in-loop -- a stream is read a piece at a time
        const { done, value } = await reader.read();
        if (done || stopped) return "again";
        take(decoder.decode(value, { stream: true }), held);
      }
    } catch {
      return "again";
    } finally {
      clearTimeout(quiet);
      conn.abort();
    }
  }

  async function go(): Promise<void> {
    timer = null;
    const next = await once();
    if (stopped || next === "done") return;
    timer = setTimeout(
      timedTask("live retry", () => void go()),
      backoff(STREAM_BACKOFF, tries++),
    );
  }
  void go();
  return {
    stop() {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
      current?.abort();
    },
  };
}
