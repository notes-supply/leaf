import { Scope } from "./scope.ts";

export interface PageWorker {
  send(message: unknown, moved?: Transferable[]): void;
}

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

export function warmWorker(name: string): void {
  if (typeof document === "undefined") return;
  void fetch(new URL(`${name}.worker.js`, document.baseURI), { priority: "low" })
    .then((r) => r.arrayBuffer())
    .catch(() => null);
}

export function workerSide(heard: (message: unknown) => void): (message: unknown, moved?: Transferable[]) => void {
  new Scope().on(globalThis, "message", (e) => heard(e instanceof MessageEvent ? e.data : undefined));
  return (message, moved = []) => globalThis.postMessage(message, { transfer: moved });
}
