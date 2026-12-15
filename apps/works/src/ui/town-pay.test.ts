import { expect, test } from "bun:test";

import { create } from "@sequoia-leaf/factory";

import { bonus, finishBonus, helpBalance, helpWorth } from "./town-pay.ts";

test("help is shown in whole worth, never rounded past what the yard gets", () => {
  expect([0, 9, 10, 169, 1692, 12349].map(helpWorth)).toEqual(["0", "<1", "1", "16", "169", "1,234"]);
  expect(bonus(400, 1692).split(" ")).toEqual(["400", "Coins", "+\u00a0169\u00a0help"]);
  expect(finishBonus(268, 1206).split(" ")).toEqual(["268", "Coins", "+\u00a0at\u00a0least\u00a0120\u00a0help"]);
  expect(finishBonus(2, 9).replaceAll("\u00a0", " ")).toBe("2 Coins + some help");
});

test("a receipt ahead of the yard shows only the incoming help until the yard can spend it", () => {
  const home = create();
  home.townHelp = { earned: 400, used: 300 };
  expect(helpBalance(home, 2200)).toEqual({ pending: true, worth: 1800 });
  expect(home.townHelp).toEqual({ earned: 400, used: 300 });
  home.townHelp = { earned: 2200, used: 450 };
  expect(helpBalance(home, 2200)).toEqual({ pending: false, worth: 1750 });
  // A later game call can also arrive before the board.
  expect(helpBalance(home, 400)).toEqual({ pending: false, worth: 1750 });
});
