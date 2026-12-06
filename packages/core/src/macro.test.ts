import { describe, expect, test } from "bun:test";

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

  test("says plainly that the macro did not run, where its call was left as a name never defined", () => {
    expect(() => fromMacro("rulesVersions", unexpanded)).toThrow(
      /^The macro rulesVersions did not run as this file was transpiled.*BUN_RUNTIME_TRANSPILER_CACHE_PATH=0/,
    );
  });

  test("lets any other failure of the call through as it is", () => {
    expect(() => fromMacro("rulesVersions", failing)).toThrow(new TypeError("not a macro's fault"));
  });
});
