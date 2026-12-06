import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { fromMacro } from "./macro.ts";

/** A macro's call as Bun leaves it with macros off: its import dropped, the call as written. */
const unexpanded = (): never => {
  throw new ReferenceError("rulesVersions is not defined");
};
/** A call that fails for a reason of its own. */
const failing = (): never => {
  throw new TypeError("not a macro's fault");
};

describe("what a macro gave", () => {
  test("is what its call gives, once the macro has written it in", () => {
    expect(fromMacro("rulesVersions", () => ({ works: "1a3be6dbf00be4" }))).toEqual({ works: "1a3be6dbf00be4" });
  });

  // Bun drops a macro's import whatever it makes of the call; a call it does not take for the macro's
  // (`(0, version)()`) it leaves as written, as it left the rules' under a runtime plugin (which
  // plugin did that is not known, and Bun's own switches refuse instead: "Macros are disabled").
  test("says plainly that the macro did not run, in a file Bun built with the macro's import dropped and its call left", async () => {
    const at = mkdtempSync(join(tmpdir(), "macro-"));
    try {
      writeFileSync(join(at, "version.ts"), 'export const version = () => "from the macro";\n');
      const source = [
        `import { fromMacro } from ${JSON.stringify(join(import.meta.dir, "macro.ts"))};`,
        'import { version } from "./version.ts" with { type: "macro" };',
        'export const VERSION = fromMacro("version", () => (0, version)());',
      ].join("\n");
      const built = new Bun.Transpiler({ loader: "ts" }).transformSync(source);
      expect([built.includes("./version.ts"), built.includes("(0, version)()")]).toEqual([false, true]);
      writeFileSync(join(at, "built.js"), built);
      expect(import(join(at, "built.js"))).rejects.toThrow(
        /^The macro version did not run as this file was transpiled/,
      );
    } finally {
      rmSync(at, { recursive: true, force: true });
    }
  });

  test("says plainly that the macro did not run, where its call was left as a name never defined", () => {
    expect(() => fromMacro("rulesVersions", unexpanded)).toThrow(
      /^The macro rulesVersions did not run as this file was transpiled.*BUN_RUNTIME_TRANSPILER_CACHE_PATH=0/,
    );
  });

  test("lets any other failure of the call through as it is", () => {
    expect(() => fromMacro("rulesVersions", failing)).toThrow(new TypeError("not a macro's fault"));
  });
});
