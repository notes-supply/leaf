/**
 * A page's own workers: a script built beside the page by the pages' build (`tools/build-pages.ts`:
 * each `src/**\/<name>.worker.ts` of an app, as `<name>.worker.js` next to its `index.html`), started
 * here, heard in a scope and let go of with it; and the worker's side of the same, which hears the page
 * and answers it.
 */
import { Scope } from "./scope.ts";

/** A worker as the page holds it: what it is sent; what is in `moved` is the worker's from then on. */
export interface PageWorker {
  send(message: unknown, moved?: Transferable[]): void;
}

/**
 * Starts the worker `name` beside the page, heard (`heard`) in `s` and let go of with it; told of
 * (`failed`) if it will not run. Null where the browser has no workers or will not start this one: the
 * page then does the work itself.
 */
export function startWorker(
  name: string,
  s: Scope,
  heard: (message: unknown) => void,
  failed: () => void,
): PageWorker | null {
  if (typeof Worker !== "function") return null;
  try {
    const w = new Worker(new URL(`${name}.worker.js`, document.baseURI));
    s.hold(() => w.terminate());
    s.on(w, "message", (e) => heard(e instanceof MessageEvent ? e.data : undefined));
    s.on(w, "error", () => failed());
    return { send: (message, moved = []) => w.postMessage(message, moved) };
  } catch {
    return null;
  }
}

/**
 * Asks for the worker `name`'s script now, quietly (low priority), so it is in the browser's cache
 * when the worker starts: for a page that asks for it beside what it draws first, never before it.
 */
export function warmWorker(name: string): void {
  if (typeof document === "undefined") return;
  void fetch(new URL(`${name}.worker.js`, document.baseURI), { priority: "low" })
    .then((r) => r.arrayBuffer())
    .catch(() => null);
}

/** The worker's side: what the page sends, heard as long as the worker lives; gives how to answer it. */
export function workerSide(heard: (message: unknown) => void): (message: unknown, moved?: Transferable[]) => void {
  new Scope().on(globalThis, "message", (e) => heard(e instanceof MessageEvent ? e.data : undefined));
  return (message, moved = []) => globalThis.postMessage(message, { transfer: moved });
}
