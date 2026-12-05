/**
 * A process that asks for a kept part (`kept` in `cache.ts`), for `cache.test.ts`:
 * `bun asker.ts <dir> <name> <go> <log> <waits> [signal]`. Where it has to work the part out, it
 * adds its process's number to the log, touches the signal file if given, and is held there until
 * the file `go` is there (`now`: not held at all), then makes the bytes "made by <its number>".
 * Each time it finds another maker at the part and waits for it (`kept` sleeps between its looks), it
 * adds its number to the file `waits`: so a test sees an asker wait, and need not sleep to be sure
 * it does. It prints the bytes it was given, whoever made them.
 */
import { appendFileSync, existsSync, writeFileSync } from "node:fs";

import { kept } from "../src/cache.ts";

const [dir = "", name = "", go = "now", log = "", waits = "", signal] = process.argv.slice(2);
const sleep = Bun.sleepSync;
// `kept` sleeps only where another maker holds the part: every such wait is said.
Object.assign(Bun, {
  sleepSync: (ms: number): void => {
    appendFileSync(waits, `${process.pid}\n`);
    sleep(ms);
  },
});
const bytes = kept(dir, name, () => {
  appendFileSync(log, `${process.pid}\n`);
  if (signal !== undefined) writeFileSync(signal, "");
  if (go !== "now") while (!existsSync(go)) sleep(5);
  return new TextEncoder().encode(`made by ${process.pid}`);
});
process.stdout.write(new TextDecoder().decode(bytes));
