import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { isRecord } from "@sequoia-leaf/kit/net.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { program } from "./program.ts";
import { SLOW_LINK } from "./yard-ground.ts";

/** Poll the work already sent to the card without holding up a frame. */
export function queued(gl: WebGL2RenderingContext, flush = true) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  const at = performance.now();
  if (flush) gl.flush();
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
export function sent(gl: WebGL2RenderingContext, look: WebGLProgram, rest: readonly WebGLProgram[] = [], flush = true) {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  if (!parallel) return { look, ...queued(gl, flush) };
  const compiling = (p: WebGLProgram) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR) !== true;
  if (flush) gl.flush();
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
  readonly #links: Promise<void>[] = [];
  readonly #result = Promise.withResolvers<string>();
  #longest: { name: string; ms: number } | null = null;
  #hidden = false;
  #phase: "idle" | "loading" | "ahead" | "linking" | "done" = "idle";
  doorHeld = false;

  constructor(held: Scope, sources: Sources) {
    this.#held = held;
    this.#sources = sources;
    this.#key = shaderKey(sources);
  }

  start(p: Painter): void {
    this.#phase = fastHere(this.#key) ? "loading" : "ahead";
    this.#held.on(p.canvas, "webglcontextlost", () => {
      this.#made.clear();
      this.hidden();
    });
  }

  arrived(): void {
    if (this.#phase === "ahead") this.#phase = "linking";
  }

  get waiting(): boolean {
    return !this.#hidden && (this.#phase === "ahead" || this.#phase === "linking");
  }

  get last(): Promise<void> | undefined {
    return this.#links.at(-1);
  }

  hidden(): void {
    this.#hidden = true;
  }

  async linkAhead(p: Painter): Promise<void> {
    if (this.#phase !== "ahead") return;
    const names = Object.keys(this.#sources).filter((name) => name !== "live");
    const next = async (index: number): Promise<void> => {
      const name = names[index];
      if (!name || this.#phase !== "ahead" || !p.webgl || p.lost) return;
      p.custom((gl) => this.link(gl, name));
      const last = this.last;
      if (index + 1 === names.length) return last;
      await Promise.all([last, new Promise<void>((done) => this.#held.frame(() => done()))]);
      return next(index + 1);
    };
    await next(0);
    if (this.#phase === "ahead" || this.#made.size === names.length) this.#phase = "loading";
  }

  readonly link = (gl: WebGL2RenderingContext, name: string): WebGLProgram => {
    const made = this.#made.get(name);
    if (made) return made;
    const sources = this.#sources[name];
    if (!sources) throw new Error(`Unknown map program ${name}`);
    const [vs, fs] = sources;
    const start = performance.now();
    const look = program(gl, vs, fs);
    this.#made.set(name, look);
    // The usual frame submits the batch. Flushing here would break it up even on a fast card.
    const status = sent(gl, look, [], false);
    if (document.hidden) this.hidden();
    this.#links.push(
      new Promise<void>((done) => {
        const release = this.#held.hold(status.release);
        const check = () => {
          if (gl.isContextLost()) this.hidden();
          else if (status.pending()) {
            if (performance.now() - start < 3000) {
              this.#held.after(12, check);
              return;
            }
            // As in CountryView.ready, fall through to a real link check if a fence never signals.
            if (this.waiting) gl.getProgramParameter(look, gl.LINK_STATUS);
          }
          release();
          const ms = performance.now() - start;
          if (!this.#longest || ms > this.#longest.ms) this.#longest = { name, ms };
          done();
        };
        this.#held.after(0, check);
      }),
    );
    return look;
  };

  async finish(): Promise<void> {
    await Promise.all(this.#links);
    this.#made.clear();
    this.#phase = "done";
    const last = this.#longest;
    if (this.#hidden || !last) return this.#result.resolve("");
    const ms = Math.round(last.ms);
    keepText(LINKED, JSON.stringify({ shaders: this.#key, ms }));
    this.#result.resolve(`; slowest map link ${last.name} ${ms} ms; door held ${this.doorHeld ? "yes" : "no"}`);
  }

  failed(): void {
    this.#made.clear();
    this.#phase = "done";
    this.#result.resolve("");
  }

  /** An interior opens without asking for the map. A late map contributes to the same floor report. */
  get report(): Promise<string> | undefined {
    return this.#phase === "idle" ? undefined : this.#result.promise;
  }
}
