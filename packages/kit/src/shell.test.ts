import { describe, expect, test } from "bun:test";

import { readToTown } from "./shell.ts";

describe("what a game says to the town", () => {
  test("back to the town; on to a camp; anything else is plain leaving", () => {
    expect(readToTown({ town: "leave" })).toEqual({ town: "leave" });
    expect(readToTown({ town: "leave", camp: "p-quillon" })).toEqual({ town: "leave", camp: "p-quillon" });
    expect(readToTown({ town: "leave", by: "chimney" })).toEqual({ town: "leave" });
  });
});
