import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { program } from "./program.ts";
import { keepLink, slowLinkHere } from "./yard-ground.ts";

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

export type Link = (gl: WebGL2RenderingContext, vs: string, fs: string, name: string) => WebGLProgram;

/** Link calls can return promptly even while the browser stops delivering frames. Time each one
 * through its completion query or fence, independently of the map download and of animation frames. */
export class MapLinks {
  readonly slow = slowLinkHere(Date.now(), "map") !== null;
  readonly #held: Scope;
  readonly #links: Promise<void>[] = [];
  readonly #result = Promise.withResolvers<string>();
  #longest: { name: string; ms: number } | null = null;
  #hidden = false;
  #phase: "idle" | "loading" | "linking" | "done" = "idle";

  constructor(held: Scope) {
    this.#held = held;
  }

  loading(): void {
    this.#phase = "loading";
  }

  /** Once the map has arrived, the door's network timeout must not interrupt a slow batch. */
  preparing(): void {
    this.#phase = "linking";
  }

  get waiting(): boolean {
    return this.slow && this.#phase === "linking";
  }

  hidden(): void {
    this.#hidden = true;
  }

  readonly link: Link = (gl, vs, fs, name) => {
    const start = performance.now();
    const look = program(gl, vs, fs);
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
            if (this.slow) gl.getProgramParameter(look, gl.LINK_STATUS);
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

  get last(): Promise<void> | undefined {
    return this.#links.at(-1);
  }

  async finish(): Promise<void> {
    await Promise.all(this.#links);
    this.#phase = "done";
    const last = this.#longest;
    if (this.#hidden || !last) return this.#result.resolve("");
    keepLink(last.ms, Date.now(), "map");
    this.#result.resolve(`; slowest map link ${last.name} ${Math.round(last.ms)} ms`);
  }

  failed(): void {
    this.#phase = "done";
    this.#result.resolve("");
  }

  /** An interior opens without asking for the map. A late map contributes to the same floor report. */
  get report(): Promise<string> | undefined {
    return this.#phase === "idle" ? undefined : this.#result.promise;
  }
}
