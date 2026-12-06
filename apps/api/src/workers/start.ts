/**
 * How every worker of Leaf's starts (`pool`, `platform.ts`): its entry imports this file alone, and
 * its own modules are loaded in its first turn, after Bun's start-up collection.
 *
 * Bun (1.4.5) collects a worker's heap synchronously once its entry has run and before its first turn,
 * whenever anything keeps it running (Effect's runtime does); on a heap of Leaf's modules, with other
 * workers collecting at once on a busy machine, that collection never ends (the worker waits in
 * `Heap::waitForCollection`, the heap's collector and JSC's shared marking helpers parked): the
 * worker is silent for good. Of 60 such starts beside 32 busy processors, 43 were; with the same
 * modules loaded here, after the collection, none were.
 *
 * It imports nothing, so that what the collection meets is this file and the entry's two lines.
 */

/** Loads the worker's own modules (`load`) in its first turn: what they do there is the worker. */
export function afterStart(load: () => Promise<unknown>): void {
  setImmediate(() => void load());
}
