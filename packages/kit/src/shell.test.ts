/** What a game says to the town, as the town reads it (`shell.ts`): leaving, on to a camp, and in by the town's gate. */
import { describe, expect, test } from "bun:test";

import { readToTown } from "./shell.ts";

describe("what a game says to the town", () => {
  test("back to the town; on to a camp; in by the town's gate from the country; anything else is plain leaving", () => {
    expect(readToTown({ town: "leave" })).toEqual({ town: "leave" });
    expect(readToTown({ town: "leave", camp: "p-quillon" })).toEqual({ town: "leave", camp: "p-quillon" });
    expect(readToTown({ town: "leave", by: "gate" })).toEqual({ town: "leave", by: "gate" });
    expect(readToTown({ town: "leave", by: "chimney" })).toEqual({ town: "leave" });
  });
});
