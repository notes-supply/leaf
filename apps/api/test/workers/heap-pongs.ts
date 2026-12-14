// Feed the real watch thread two stretches of growth separated by a collection.
const watcher = new Worker(new URL("../../src/workers/watchdog.ts", import.meta.url), { argv: ["10"] });
const MiB = 1024 * 1024;
let turn = 0;
watcher.addEventListener("message", () => {
  const i = turn++;
  if (i === 40) {
    watcher.terminate();
    return;
  }
  const heapUsed = (i < 10 ? 17 : i < 20 ? 18 : i < 30 ? 19 : 23) * MiB;
  const heapTotal = (32 + (i < 10 ? 0 : i < 20 ? 8 : 32) * (i % 10)) * MiB;
  watcher.postMessage({ heapUsed, heapTotal }, []);
});
