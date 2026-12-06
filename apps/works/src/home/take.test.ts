/**
 * A home taken (or moved to) while the yard's own commands are still on their way to Leaf: the yard
 * is saved first, so every command it sent reaches Leaf on the land it named, before Leaf sets the
 * yard on its new land. Meanwhile it takes no command; a take Leaf refuses, or a yard not saved in
 * the time a take waits, lets it take commands again as it was. On the stand-in Leaf, with the
 * page's own yard.
 */
import { describe, expect, test } from "bun:test";

import { act, clear, type FakeLeaf, holding, kindOn, opened, until, useFakeLeaf } from "../../test/fake-leaf.ts";
import { doNow, MOVING_HOME, saveForHome } from "../yard.ts";
import { type Choosing, NOT_SAVED, STARTING, step } from "./choosing.ts";
import type { Choice, Taking } from "./routes.ts";
import { type Saving, takeSite } from "./take.ts";

useFakeLeaf();

const FREE: Choice = { site: 7, kind: "home", free: true, holds: true, yours: false };
const TAKEN: Taking = { is: "taken", site: 7, town: 0, land: "ab", rev: 1 };
const REFUSED: Taking = { is: "refused", code: "site_taken", message: "Somebody has taken that site" };

/**
 * A take of site 7 (free, and pressed), Leaf answering it with `answer`; `asked` notes, each time
 * Leaf is asked, what Leaf's yard has on the tile `at`. `save` saves the yard as the page does.
 */
function taking(
  fake: FakeLeaf,
  at: { x: number; y: number },
  answer: Taking,
  save: (most: number) => Promise<Saving> = saveForHome,
) {
  const box: { c: Choosing } = { c: { ...STARTING, choices: [FREE], picked: 7 } };
  const asked: (string | undefined)[] = [];
  const done = takeSite({
    save,
    take: (): Promise<Taking> => {
      asked.push(kindOn(fake.leaf.yard, at) ?? "nothing");
      return Promise.resolve(answer);
    },
    wait: () => Promise.resolve(),
    now: () => box.c,
    do: (e) => {
      box.c = step(box.c, e);
    },
  });
  return { done, asked, state: (): Choosing => box.c };
}

describe("a home taken while the yard's commands are on their way", () => {
  test("Leaf is asked to take the site only once it has every command the yard sent, and the yard takes none meanwhile", async () => {
    const fake = await opened();
    const [a, b] = clear(2);
    if (!a || !b) throw new Error("no room");
    const held = holding(fake, "POST /v1/game/play/works");
    doNow(act({ do: "build", kind: "belt", dir: 0, ...a }));
    await until(() => held.length >= 1);
    const take = taking(fake, a, TAKEN);
    await Bun.sleep(30);
    // The belt is still on its way: Leaf is not asked yet, the button says the yard is being saved, and nothing more is done.
    expect(take.asked).toEqual([]);
    expect(take.state().stage).toEqual({ is: "taking", site: 7, saved: false });
    expect(doNow(act({ do: "build", kind: "belt", dir: 0, ...b }))).toEqual({
      refused: "moving_home",
      why: MOVING_HOME,
    });
    held.shift()?.();
    await take.done;
    // Leaf had the belt when it was asked; the yard, now in its home, takes nothing more before the page opens again.
    expect(take.asked).toEqual(["belt"]);
    expect(take.state().stage).toEqual({ is: "taken", site: 7, land: "ab" });
    expect(doNow(act({ do: "build", kind: "belt", dir: 0, ...b }))).toMatchObject({ refused: "moving_home" });
    expect(fake.leaf.posts).toBe(1);
  });

  test("a take Leaf refuses lets the yard take commands again, as it was", async () => {
    const fake = await opened();
    const [a] = clear(1);
    if (!a) throw new Error("no room");
    const take = taking(fake, a, REFUSED);
    await take.done;
    expect([take.asked, take.state().stage.is]).toEqual([["nothing"], "looking"]);
    expect("refused" in doNow(act({ do: "build", kind: "belt", dir: 0, ...a }))).toBe(false);
    await until(() => fake.leaf.posts >= 1);
    expect(kindOn(fake.leaf.yard, a)).toBe("belt");
  });

  test("a yard whose commands are not answered in the time a take waits: Leaf is not asked, the player is told, and the yard takes commands again", async () => {
    const fake = await opened();
    const [a, b] = clear(2);
    if (!a || !b) throw new Error("no room");
    const held = holding(fake, "POST /v1/game/play/works");
    doNow(act({ do: "build", kind: "belt", dir: 0, ...a }));
    await until(() => held.length >= 1);
    const take = taking(fake, a, TAKEN, () => saveForHome(30));
    await take.done;
    expect([take.asked, take.state().stage.is, take.state().said]).toEqual([[], "looking", NOT_SAVED]);
    expect("refused" in doNow(act({ do: "build", kind: "belt", dir: 0, ...b }))).toBe(false);
    held.shift()?.();
  });
});
