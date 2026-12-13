import { writeSync } from "node:fs";

import { watchServing } from "../../src/workers/platform.ts";

const watch = watchServing(50);
await new Promise<void>((ready) => watch.addEventListener("message", () => ready(), { once: true }));
writeSync(1, "blocked\n");
Bun.sleepSync(750);
writeSync(1, "resumed\n");
watch.terminate();
