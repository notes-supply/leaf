import { describe, expect, test } from "bun:test";

import { whereLine } from "./callline.ts";

describe("the town in Discord's small picture of a call", () => {
  test("says where the member is, in a line", () => {
    expect(whereLine("town", null)).toBe("In town");
    expect(whereLine("grove", null)).toBe("In the Grove");
    expect(whereLine("camp", null)).toBe("In your camp");
    expect(whereLine("camp", "Glacade")).toBe("In Glacade's camp");
  });
});
