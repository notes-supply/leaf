import {
  decodeSnapshot,
  encodeMove,
  LIVE_PATH,
  livePath,
  type Motion,
  readToClient,
  type Snapshot,
  type ToClient,
  type ToServer,
} from "@sequoia-leaf/core";

import { WITHIN } from "./waits.ts";

export interface Opening {
  readonly cookie?: string;
  readonly bearer?: string;
  readonly origin?: string;
  readonly device?: string;
  readonly speaks?: number;
}

type Of<T extends ToClient["t"]> = Extract<ToClient, { t: T }>;

const isOf =
  <T extends ToClient["t"]>(t: T) =>
  (m: ToClient): m is Of<T> =>
    m.t === t;

export class LiveClient {
  readonly texts: ToClient[] = [];
  readonly snapshots: { at: number; snapshot: Snapshot }[] = [];
  readonly arrived: string[] = [];
  closed: { code: number; reason: string } | null = null;
  onSnapshot: (snapshot: Snapshot, at: number) => void = () => undefined;
  readonly received = { binary: 0, text: 0 };
  private readonly ws: WebSocket;
  private readonly waiting = new Set<() => void>();
  private seq = 0;
  private pings = 0;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.binaryType = "arraybuffer";
    ws.addEventListener("message", (e: MessageEvent) => {
      if (typeof e.data === "string") {
        this.received.text += e.data.length;
        const m = readToClient(e.data);
        if (m) this.texts.push(m);
        if (m) this.arrived.push(m.t);
      } else if (e.data instanceof ArrayBuffer) {
        this.received.binary += e.data.byteLength;
        this.arrived.push("snapshot");
        const snapshot = decodeSnapshot(new Uint8Array(e.data));
        const at = performance.now();
        if (snapshot) {
          this.snapshots.push({ at, snapshot });
          this.onSnapshot(snapshot, at);
        }
      }
      this.wake();
    });
    ws.addEventListener("close", (e: CloseEvent) => {
      this.closed = { code: e.code, reason: e.reason };
      this.wake();
    });
  }

  static open(origin: string, sent: Opening, room = "town"): Promise<LiveClient> {
    const path =
      sent.speaks === undefined ? livePath(room) : `${LIVE_PATH}?v=${sent.speaks}&room=${encodeURIComponent(room)}`;
    const headers: Record<string, string> = {};
    if (sent.cookie !== undefined) headers["Cookie"] = `seq_session=${sent.cookie}`;
    if (sent.bearer !== undefined) headers["Authorization"] = `Bearer ${sent.bearer}`;
    if (sent.origin !== undefined) headers["Origin"] = sent.origin;
    const device = sent.device === undefined ? "" : `&device=${encodeURIComponent(sent.device)}`;
    const ws = new WebSocket(`${origin.replace(/^http/, "ws")}${path}${device}`, { headers });
    const client = new LiveClient(ws);
    return new Promise((resolve, reject) => {
      ws.addEventListener("open", () => resolve(client), { once: true });
      ws.addEventListener("error", () => reject(new Error("The live connection did not open")), { once: true });
    });
  }

  send(message: ToServer): void {
    this.ws.send(JSON.stringify(message));
  }

  sendRaw(frame: string | Uint8Array): void {
    this.ws.send(frame);
  }

  move(motion: Motion): number {
    this.seq = (this.seq + 1) & 0xffff;
    this.ws.send(encodeMove(this.seq, motion));
    return this.seq;
  }

  async settled(): Promise<void> {
    this.pings += 1;
    const c = this.pings;
    this.send({ t: "ping", c });
    await this.next("pong", (m) => m.c === c);
  }

  welcome(): Promise<Of<"welcome">> {
    return this.next("welcome");
  }

  join(room = "town"): Promise<Of<"welcome">> {
    this.send({ t: "join", room });
    return this.next("welcome");
  }

  close(): void {
    this.ws.close();
  }

  drop(): void {
    this.ws.terminate();
  }

  next<T extends ToClient["t"]>(t: T, which: (m: Of<T>) => boolean = () => true, ms = WITHIN): Promise<Of<T>> {
    const of = isOf(t);
    return this.until(() => {
      const i = this.texts.findIndex((m) => of(m) && which(m));
      if (i < 0) return undefined;
      const [m] = this.texts.splice(i, 1);
      return m !== undefined && of(m) ? m : undefined;
    }, ms);
  }

  snapshot(which: (s: Snapshot) => boolean = () => true, ms = WITHIN): Promise<Snapshot> {
    return this.until(() => {
      const i = this.snapshots.findIndex((s) => which(s.snapshot));
      if (i < 0) return undefined;
      return this.snapshots.splice(i, 1)[0]?.snapshot;
    }, ms);
  }

  ended(ms = WITHIN): Promise<{ code: number; reason: string }> {
    return this.until(() => this.closed ?? undefined, ms);
  }

  private until<A>(found: () => A | undefined, ms: number): Promise<A> {
    const now = found();
    if (now !== undefined) return Promise.resolve(now);
    return new Promise((resolve, reject) => {
      const look = () => {
        const it = found();
        if (it === undefined) return;
        this.waiting.delete(look);
        clearTimeout(timer);
        resolve(it);
      };
      const timer = setTimeout(() => {
        this.waiting.delete(look);
        reject(
          new Error(
            `Waited ${ms} ms in vain. Texts: ${JSON.stringify(this.texts)}; closed: ${JSON.stringify(this.closed)}`,
          ),
        );
      }, ms);
      this.waiting.add(look);
    });
  }

  private wake(): void {
    for (const look of this.waiting) look();
  }
}
