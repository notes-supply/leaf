// Bun (1.4.5) collects a worker's heap synchronously before its first turn; with other workers collecting at once on a busy machine, that collection can never end and the worker is silent for good.
export function afterStart(load: () => Promise<unknown>): void {
  setImmediate(() => void load());
}
