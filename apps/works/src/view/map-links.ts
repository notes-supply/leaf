import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { isRecord } from "@sequoia-leaf/kit/net.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { program } from "./program.ts";
import { SLOW_LINK } from "./yard-ground.ts";

/** Poll the work already sent to the card without holding up a frame. */
export function queued(gl: WebGL2RenderingContext) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  const at = performance.now();
  gl.flush();
  return {
    pending: (fenceLimit = Infinity) =>
      !!fence && performance.now() - at < fenceLimit && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED,
    release: () => {
      if (fence && !gl.isContextLost()) gl.deleteSync(fence);
    },
  };
}

/** Check a batch of links without waiting on the driver. With no completion query,
 * wait for a fence after the last link. Fall back to the link checks if it never signals. */
export function sent(gl: WebGL2RenderingContext, look: WebGLProgram, rest: readonly WebGLProgram[] = []) {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  if (!parallel) return { look, ...queued(gl) };
  const compiling = (p: WebGLProgram) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR) !== true;
  gl.flush();
  return { look, pending: () => compiling(look) || rest.some(compiling), release: () => {} };
}

type Sources = Readonly<Record<string, readonly [string, string]>>;
const LINKED = "works.map-link.v1";

export function shaderKey(sources: Sources): string {
  let hash = 2166136261;
  for (const pair of Object.values(sources)) {
    for (const text of pair) {
      hash = Math.imul(hash ^ text.length, 16777619);
      for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    }
  }
  return (hash >>> 0).toString(36);
}

function fastHere(shaders: string): boolean {
  try {
    const last: unknown = JSON.parse(keptText(LINKED) ?? "null");
    return (
      isRecord(last) &&
      last.shaders === shaders &&
      typeof last.ms === "number" &&
      last.ms >= 0 &&
      last.ms <= SLOW_LINK.ms
    );
  } catch {
    return false;
  }
}

/** Link calls can return promptly even while the browser stops delivering frames. Time each one
 * through its completion query or fence, independently of the map download and of animation frames. */
export class MapLinks {
  readonly #sources: Sources;
  readonly #key: string;
  readonly #held: Scope;
  readonly #made = new Map<string, WebGLProgram>();
  readonly ready: Promise<void>;
  #longest: { name: string; ms: number } | null = null;
  #current: { name: string; start: number } | null = null;
  #hidden = false;
  #failed = false;
  waiting: boolean;
  #open: (() => void) | undefined;
  pending = true;
  doorHeld = false;

  constructor(held: Scope, sources: Sources, p: Painter) {
    this.#held = held;
    this.#sources = sources;
    this.#key = shaderKey(sources);
    this.waiting = !fastHere(this.#key);
    held.on(p.canvas, "webglcontextlost", () => this.failed());
    this.ready = this.#prepare(p).finally(() => {
      this.pending = false;
      this.#release();
    });
    void this.ready.catch(() => this.failed());
  }

  openDoor(open: () => void): void {
    if (!this.waiting) return open();
    this.doorHeld = true;
    const cancel = this.#held.after(500, () => this.#release());
    this.#open = () => {
      cancel();
      open();
    };
  }

  #release(): void {
    this.waiting = false;
    this.#open?.();
    this.#open = undefined;
  }

  hidden(): void {
    this.#hidden = true;
    this.#release();
  }

  #prepare(p: Painter): Promise<void> {
    const names = Object.keys(this.#sources).filter((name) => name !== "live");
    const next = async (index: number): Promise<void> => {
      const name = names[index];
      if (!name || this.#failed || !p.webgl || p.lost) return;
      let complete: Promise<void> | undefined;
      p.custom((gl) => {
        complete = this.#send(gl, name);
      });
      if (index + 1 === names.length) return complete;
      await Promise.all([complete, new Promise<void>((done) => this.#held.frame(() => done()))]);
      return next(index + 1);
    };
    return next(0);
  }

  #send(gl: WebGL2RenderingContext, name: string): Promise<void> {
    const start = performance.now();
    this.#current = { name, start };
    const look = this.link(gl, name);
    const status = sent(gl, look);
    if (document.hidden) this.hidden();
    return new Promise<void>((done) => {
      const release = this.#held.hold(status.release);
      const check = () => {
        if (gl.isContextLost()) this.failed();
        if (!this.#failed && status.pending()) {
          if (performance.now() - start < 3000) {
            this.#held.after(12, check);
            return;
          }
          gl.getProgramParameter(look, gl.LINK_STATUS);
        }
        release();
        this.#current = null;
        const ms = performance.now() - start;
        if (!this.#longest || ms > this.#longest.ms) this.#longest = { name, ms };
        done();
      };
      this.#held.after(0, check);
    });
  }

  readonly link = (gl: WebGL2RenderingContext, name: string): WebGLProgram => {
    const made = this.#made.get(name);
    if (made) return made;
    const sources = this.#sources[name];
    if (!sources) throw new Error(`Unknown map program ${name}`);
    const look = program(gl, ...sources);
    this.#made.set(name, look);
    return look;
  };

  finish(): void {
    this.#made.clear();
    if (this.#hidden || this.#failed || !this.#longest) return;
    keepText(LINKED, JSON.stringify({ shaders: this.#key, ms: Math.round(this.#longest.ms) }));
  }

  failed(): void {
    this.#failed = true;
    this.#made.clear();
    this.#release();
  }

  get report(): string {
    if (this.#hidden || this.#failed) return "";
    const door = `; door held ${this.doorHeld ? "yes" : "no"}`;
    const current = this.#current;
    if (current && performance.now() - current.start > (this.#longest?.ms ?? 0))
      return `; map link ${current.name} still pending at ${Math.round(performance.now() - current.start)} ms${door}`;
    const last = this.#longest;
    return last ? `; slowest map link ${last.name} ${Math.round(last.ms)} ms${door}` : door;
  }
}
