import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Startup } from "./journey-start.ts";

const started = (file: string) => ({ url: "http://localhost/play/town/" + file + "?secret" });
const stuck = () => new Promise<never>(() => {});

test("keep both browsers’ pending loads and faults even if the page stops answering", () => {
  const dir = mkdtempSync(join(tmpdir(), "startup-"));
  const reporter = new Startup(dir);
  try {
    reporter.event("Network.requestWillBeSent", { requestId: "a", request: started("boot.js") });
    reporter.event("network.beforeRequestSent", { request: { request: "b", ...started("theme.css") } });
    reporter.event("network.beforeRequestSent", { request: { request: "c", ...started("done.js") } });
    reporter.event("network.responseCompleted", { request: { request: "c" } });
    reporter.event("Runtime.consoleAPICalled", { type: "error", args: [{ value: "secret" }] });
    reporter.event("log.entryAdded", { level: "error", text: "TypeError: secret" });
    reporter.watch(stuck, stuck);
    const saved = readFileSync(join(dir, "browser.jsonl"), "utf8");
    expect(saved).toContain("boot.js");
    expect(saved).toContain("theme.css");
    expect(saved).toContain("console.error");
    expect(saved).toContain("TypeError");
    expect(saved).not.toContain("done.js");
    expect(saved).not.toContain("secret");
  } finally {
    reporter.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
