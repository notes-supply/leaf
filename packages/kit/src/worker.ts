import { Scope } from "./scope.ts";

export interface PageWorker {
  send(message: unknown, moved?: Transferable[]): void;
}

// Workers started much later (for instance on a first visit to a
// neighbour) must speak the same protocol as the tab that starts them.
function workerUrl(name: string): URL {
  const files = document.querySelector("script[data-workers]")?.getAttribute("data-workers");
  const pinned = files?.split(" ").find((file) => file.startsWith(name + ".worker-"));
  return new URL(pinned ?? `${name}.worker.js`, document.baseURI);
}

export function startWorker(
  name: string,
  s: Scope,
  heard: (message: unknown) => void,
  failed: () => void,
): PageWorker | null {
  if (typeof Worker !== "function") return null;
  try {
    const w = new Worker(workerUrl(name));
    s.hold(() => w.terminate());
    s.on(w, "message", (e) => heard(e instanceof MessageEvent ? e.data : undefined));
    s.on(w, "error", () => failed());
    return { send: (message, moved = []) => w.postMessage(message, moved) };
  } catch {
    return null;
  }
}

export function warmWorker(name: string): void {
  if (typeof document === "undefined") return;
  void fetch(workerUrl(name), { priority: "low" })
    .then((r) => r.arrayBuffer())
    .catch(() => null);
}

export function workerSide(heard: (message: unknown) => void): (message: unknown, moved?: Transferable[]) => void {
  new Scope().on(globalThis, "message", (e) => heard(e instanceof MessageEvent ? e.data : undefined));
  return (message, moved = []) => globalThis.postMessage(message, { transfer: moved });
}
