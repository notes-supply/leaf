/**
 * A live connection as tests, the local play server's walkers and the load test use it: Bun's
 * WebSocket, sending a session as the cookie (with an `Origin`, as a browser would) or as a Bearer
 * header, and keeping everything Leaf sends for the caller to wait on.
 */
import {
  type CountryFrame,
  type CountryToClient,
  decodeCountryFrame,
  decodeSnapshot,
  encodeMove,
  LIVE_PATH,
  livePath,
  type Motion,
  readCountry,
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
  /** What the page says it is on, as `&device=` in the address. */
  readonly device?: string;
  /** The version of the wire the page speaks, if not the newest: a page loaded before Leaf spoke it. */
  readonly speaks?: number;
}

type Of<T extends ToClient["t"]> = Extract<ToClient, { t: T }>;

/** Whether a message from Leaf is of a kind. */
const isOf =
  <T extends ToClient["t"]>(t: T) =>
  (m: ToClient): m is Of<T> =>
    m.t === t;

export class LiveClient {
  readonly texts: ToClient[] = [];
  readonly snapshots: { at: number; snapshot: Snapshot }[] = [];
  /** What arrived, in order: each text's `t`, or `snapshot`. */
  readonly arrived: string[] = [];
  /** How the connection closed, once it has. */
  closed: { code: number; reason: string } | null = null;
  /** Told each snapshot as it arrives, with when (`performance.now()`). */
  onSnapshot: (snapshot: Snapshot, at: number) => void = () => undefined;
  /** What only the country says (core's `country.ts`): its texts, and its frames, as they arrived. */
  readonly country: CountryToClient[] = [];
  readonly frames: CountryFrame[] = [];
  /** Told each of the country's frames as it arrives, with when (`performance.now()`). */
  onFrame: (frame: CountryFrame, at: number) => void = () => undefined;
  /** How much has arrived: binary frames' bytes, and text frames' characters (their bytes, as Leaf's text is ASCII but for names). */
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
        const m = readToClient(e.data) ?? readCountry(e.data);
        if (m?.t === "met" || m?.t === "parted" || m?.t === "marks" || m?.t === "watching") this.country.push(m);
        else if (m) this.texts.push(m);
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
        const frame = snapshot === null ? decodeCountryFrame(new Uint8Array(e.data)) : null;
        if (frame) {
          this.frames.push(frame);
          this.onFrame(frame, at);
        }
      }
      this.wake();
    });
    ws.addEventListener("close", (e: CloseEvent) => {
      this.closed = { code: e.code, reason: e.reason };
      this.wake();
    });
  }

  /** Opens a connection into a room on Leaf at `origin` (`http://127.0.0.1:4000`), resolving once it is open. */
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

  /** Sends the player's motion, numbering it. Returns its number. */
  move(motion: Motion): number {
    this.seq = (this.seq + 1) & 0xffff;
    this.ws.send(encodeMove(this.seq, motion));
    return this.seq;
  }

  /**
   * Once Leaf has answered a ping: it has taken everything this connection sent before it, and this
   * connection has everything Leaf sent it before the answer, so what has not come by then was not sent.
   */
  async settled(): Promise<void> {
    this.pings += 1;
    const c = this.pings;
    this.send({ t: "ping", c });
    await this.next("pong", (m) => m.c === c);
  }

  /** The welcome a connection opens with, or the next one. */
  welcome(): Promise<Of<"welcome">> {
    return this.next("welcome");
  }

  /** Moves into a room of another kind on this connection (or is greeted again in this one). */
  join(room = "town"): Promise<Of<"welcome">> {
    this.send({ t: "join", room });
    return this.next("welcome");
  }

  close(): void {
    this.ws.close();
  }

  /** The connection drops, as the network drops it: no closing handshake, which Leaf sees as 1006. */
  drop(): void {
    this.ws.terminate();
  }

  /** The first text of this kind (that passes `which`) not yet taken, waiting for it if need be. */
  next<T extends ToClient["t"]>(t: T, which: (m: Of<T>) => boolean = () => true, ms = WITHIN): Promise<Of<T>> {
    const of = isOf(t);
    return this.until(() => {
      const i = this.texts.findIndex((m) => of(m) && which(m));
      if (i < 0) return undefined;
      const [m] = this.texts.splice(i, 1);
      return m !== undefined && of(m) ? m : undefined;
    }, ms);
  }

  /** The first of what only the country says, of this kind (that passes `which`), not yet taken, waiting for it if need be. */
  heard<T extends CountryToClient["t"]>(
    t: T,
    which: (m: Extract<CountryToClient, { t: T }>) => boolean = () => true,
    ms = WITHIN,
  ): Promise<Extract<CountryToClient, { t: T }>> {
    const of = (m: CountryToClient): m is Extract<CountryToClient, { t: T }> => m.t === t;
    return this.until(() => {
      const i = this.country.findIndex((m) => of(m) && which(m));
      const [m] = i < 0 ? [] : this.country.splice(i, 1);
      return m !== undefined && of(m) ? m : undefined;
    }, ms);
  }

  /** The first of the country's frames that passes `which` not yet taken, waiting for it if need be. */
  frame(which: (f: CountryFrame) => boolean = () => true, ms = WITHIN): Promise<CountryFrame> {
    return this.until(() => {
      const i = this.frames.findIndex(which);
      return i < 0 ? undefined : this.frames.splice(i, 1)[0];
    }, ms);
  }

  /** The first snapshot that passes `which` not yet taken, waiting for it if need be. */
  snapshot(which: (s: Snapshot) => boolean = () => true, ms = WITHIN): Promise<Snapshot> {
    return this.until(() => {
      const i = this.snapshots.findIndex((s) => which(s.snapshot));
      if (i < 0) return undefined;
      return this.snapshots.splice(i, 1)[0]?.snapshot;
    }, ms);
  }

  /** How the connection closes, waiting for it if need be. */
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
