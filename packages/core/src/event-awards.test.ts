import { describe, expect, it } from "bun:test";

import { eventPayments } from "./event-awards.ts";
import { leaf } from "./leaf.ts";
import { minecraftId } from "./player.ts";

const playerUuid = minecraftId("10000000-0000-0000-0000-000000000001");
const bronze = {
  awardId: `event:play-the-saviour:bronze:${playerUuid}`,
  playerUuid,
  leaf: 500,
  eventName: "Play the Saviour",
  milestone: "Bronze NoL badge + 16 LE",
};

describe("event payments", () => {
  it("pays every reached milestone on the first read, once per award ID", () => {
    const silver = { ...bronze, awardId: `event:play-the-saviour:silver:${playerUuid}`, leaf: 1000 };
    const payments = eventPayments([bronze, bronze, silver], new Set());
    expect(payments.map((p) => p.amount)).toEqual([leaf(500), leaf(1000)]);
    expect(payments[0]).toEqual({
      account: playerUuid,
      idempotencyKey: bronze.awardId,
      amount: leaf(500),
      xp: 0,
      detail: "Play the Saviour: Bronze NoL badge + 16 LE",
    });
  });

  it("skips a paid ID even after an edit and still pays a different member", () => {
    const other = minecraftId("10000000-0000-0000-0000-000000000002");
    const second = { ...bronze, playerUuid: other, awardId: `event:play-the-saviour:bronze:${other}` };
    const payments = eventPayments([{ ...bronze, leaf: 800 }, second], new Set([bronze.awardId]));
    expect(payments.map((p) => p.account)).toEqual([other]);
  });
});
