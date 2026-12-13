import { writeSync } from "node:fs";

import { watchServing } from "../../src/workers/platform.ts";

const watch = watchServing(25);
await new Promise<void>((ready) => watch.addEventListener("message", () => ready(), { once: true }));
writeSync(1, "blocked\n");
// Keep the serving thread busy, then idle, across the watchdog's first minute (600 ms here).
const until = performance.now() + 200;
while (performance.now() < until) {
  // Deliberately do not yield.
}
Bun.sleepSync(650);
writeSync(1, "resumed\n");
watch.terminate();
