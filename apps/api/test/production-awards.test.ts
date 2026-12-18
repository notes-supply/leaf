import { expect, test } from "bun:test";

import { playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { productionFor } from "@sequoia-leaf/factory/accolades.ts";
import { fullYard } from "@sequoia-leaf/factory/test/every-good.ts";

import { Events } from "../src/events/store.ts";
import { chooseTitle, myTitles, namesShown } from "../src/game/titles.ts";
import { PlayStore } from "../src/play/store.ts";
import { fakeBackend, testLeaf } from "./support.ts";

test("settling twice tells the owner once per accolade and keeps the first date when the catalogue grows", async () => {
  const player = playerId("10000000-0000-0000-0000-000000000001");
  const now = Date.UTC(2026, 11, 18);
  const leaf = testLeaf({ now }, fakeBackend({}).fetcher);
  try {
    const wins = ["makes-everything", "all-on-one-plot"] as const;
    const { y, last } = fullYard();
    F.tipOut(y, last % y.land.w, Math.floor(last / y.land.w));
    F.step(y);
    const previous = productionFor(F.ALL_ITEMS.filter((n) => n !== F.item("beacon")));
    const settle = (ids: readonly string[], at: number) =>
      leaf.run(PlayStore.use((store) => store.award(player, ids, at)));
    await settle(previous(y), now);
    await settle(previous(y), now + 1);
    // The same layout falls one good short under today's rules.
    const current = F.FACTORY.awards?.(y) ?? [];
    expect(current).toEqual([]);
    await settle(current, now + 2);
    const events = await leaf.run(Events.use((e) => e.after(player, 0, 10)));
    expect(events.map((e) => [e.type, JSON.parse(e.data), e.createdAt])).toEqual(
      wins.map((id) => ["accolade_earned", { id }, now]),
    );
    expect((await leaf.run(myTitles(player))).held.toSorted()).toEqual(wins.toSorted());
    const wear = async (id: (typeof wins)[number]) => {
      expect((await leaf.run(chooseTitle(player, id)))?.worn).toBe(id);
      expect((await leaf.run(namesShown([player])))(player).title).toEqual({ id, at: now });
    };
    await wear("makes-everything");
    await wear("all-on-one-plot");
  } finally {
    await leaf.dispose();
  }
});
