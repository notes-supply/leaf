import type { WorksTimer } from "@sequoia-leaf/core/page-errors.ts";

export type Release = () => void;

type Task = WorksTimer | "other frame";
type Watch = (task: Task, from: number, to: number) => void;
const tasks: { watch?: Watch } = {};

/** The drawing loop times itself. While it runs, account for other callbacks on its page too. */
export function watchTasks(sc: Scope, fn: Watch): void {
  tasks.watch = fn;
  sc.hold(() => {
    if (tasks.watch === fn) delete tasks.watch;
  });
}

function run(task: Task, fn: () => void): void {
  const tell = tasks.watch;
  if (!tell) return fn();
  const from = performance.now();
  try {
    fn();
  } finally {
    tell(task, from, performance.now());
  }
}

export const timedTask =
  (task: WorksTimer, fn: () => void): (() => void) =>
  () =>
    run(task, fn);

export interface Listen {
  readonly capture?: boolean;
  readonly passive?: boolean;
}

const nothing: Release = () => undefined;

const KEPT = new WeakMap<object, Scope>();

export class Scope {
  #held: Set<Release> | null = new Set();

  get closed(): boolean {
    return this.#held === null;
  }

  #own(release: () => void): Release {
    const held = this.#held;
    if (held === null) {
      release();
      return nothing;
    }
    let live = true;
    const off = (): void => {
      if (!live) return;
      live = false;
      held.delete(off);
      release();
    };
    held.add(off);
    return off;
  }

  hold(stop: () => void): Release {
    return this.#own(stop);
  }

  child(): Scope {
    const child = new Scope();
    child.#own(this.#own(() => child.close()));
    return child;
  }

  turns(): (now: unknown) => Scope {
    let shown: { readonly what: unknown; readonly scope: Scope } | null = null;
    return (now) => {
      if (shown && !shown.scope.closed && Object.is(shown.what, now)) return shown.scope;
      shown?.scope.close();
      shown = { what: now, scope: this.child() };
      return shown.scope;
    };
  }

  on<K extends keyof GlobalEventHandlersEventMap>(
    target: EventTarget,
    kind: K,
    fn: (e: GlobalEventHandlersEventMap[K]) => void,
    opts?: Listen,
  ): Release;
  on(target: EventTarget, kind: string, fn: (e: Event) => void, opts?: Listen): Release;
  on(target: EventTarget, kind: string, fn: (e: Event) => void, opts: Listen = {}): Release {
    if (this.closed) return nothing;
    const heard = (e: Event): void => fn(e);
    KEPT.set(heard, this);
    target.addEventListener(kind, heard, opts);
    return this.#own(() => target.removeEventListener(kind, heard, opts));
  }

  after(ms: number, fn: () => void, task: WorksTimer = "timeout"): Release {
    if (this.closed) return nothing;
    const ran = (): void => {
      off();
      run(task, fn);
    };
    KEPT.set(ran, this);
    const id = setTimeout(ran, ms);
    const off = this.#own(() => clearTimeout(id));
    return off;
  }

  every(ms: number, fn: () => void, task: WorksTimer | null = "interval"): Release {
    if (this.closed) return nothing;
    const ran = (): void => (task === null ? fn() : run(task, fn));
    KEPT.set(ran, this);
    const id = setInterval(ran, ms);
    return this.#own(() => clearInterval(id));
  }

  frame(fn: (t: number) => void, paced = false): Release {
    if (this.closed) return nothing;
    const drawn = (t: number): void => {
      off();
      if (paced || !tasks.watch) fn(t);
      else run("other frame", () => fn(t));
    };
    KEPT.set(drawn, this);
    const id = requestAnimationFrame(drawn);
    const off = this.#own(() => cancelAnimationFrame(id));
    return off;
  }

  observe(node: Element | readonly Element[], what: MutationObserverInit | "size", fn: () => void): Release {
    if (this.closed) return nothing;
    const nodes = [node].flat();
    if (what === "size") {
      const sized = new ResizeObserver(fn);
      KEPT.set(sized, this);
      for (const n of nodes) sized.observe(n);
      return this.#own(() => sized.disconnect());
    }
    const changed = new MutationObserver(fn);
    KEPT.set(changed, this);
    for (const n of nodes) changed.observe(n, what);
    return this.#own(() => changed.disconnect());
  }

  socket(
    url: string | URL,
    protocols?: string | string[],
  ): { readonly socket: WebSocket; readonly release: Release } | null {
    if (this.closed) return null;
    const socket = new WebSocket(url, protocols);
    KEPT.set(socket, this);
    return { socket, release: this.#own(() => socket.close()) };
  }

  close(): void {
    const held = this.#held;
    if (held === null) return;
    this.#held = null;
    for (const off of [...held].toReversed()) off();
  }
}

export const TAKEN = "leaf:taken";

export function pageScopes(events: EventTarget | null): () => Scope {
  const live = new Set<WeakRef<Scope>>();
  const gone = new FinalizationRegistry<WeakRef<Scope>>((ref) => live.delete(ref));
  const page = { taken: false };
  if (events !== null)
    new Scope().on(events, TAKEN, () => {
      page.taken = true;
      for (const ref of live) ref.deref()?.close();
      live.clear();
    });
  return () => {
    const made = new Scope();
    if (page.taken) {
      made.close();
      return made;
    }
    const ref = new WeakRef(made);
    live.add(ref);
    gone.register(made, ref);
    return made;
  };
}

const made = pageScopes("addEventListener" in globalThis ? globalThis : null);

export const scope = (): Scope => made();
