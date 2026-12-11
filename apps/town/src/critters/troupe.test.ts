import { describe, expect, it } from "bun:test";

import { type Hopper, Troupe } from "./troupe.ts";

const actor = (key: string): Hopper => ({ key, x: 0, y: 0, lift: 0, left: false, go: null });
/** Whether a promise has settled by the time everything already due has run. */
async function settled(p: Promise<void>): Promise<boolean> {
  const state = { done: false };
  void p.then(() => (state.done = true));
  await Promise.resolve();
  await Promise.resolve();
  return state.done;
}

describe("hops on the stage", () => {
  it("settles a hop in the same step its actor is replaced, as a scene change does under a party setting off", async () => {
    const troupe = new Troupe<Hopper>();
    const [tump, smudge] = [actor("c1"), actor("c2")];
    troupe.replace([tump, smudge]);
    const hop = troupe.hop(tump, { x: 60, y: 0 }, 0, 1, 4);
    troupe.step(0.5);
    expect(await settled(hop)).toBe(false);
    // The walk's scene has its own actors: the home's are gone, mid-hop.
    troupe.replace([actor("c1"), actor("c2")]);
    expect(await settled(hop)).toBe(true);
    expect([tump.go, tump.lift]).toEqual([null, 0]);
  });

  it("settles a hop when its actor is dropped, or was never on the stage, as the wild at a meeting are", async () => {
    const troupe = new Troupe<Hopper>();
    const wild = actor("w0");
    troupe.add(wild);
    const hop = troupe.hop(wild, { x: 20, y: 0 }, 0, 1, 4);
    troupe.drop("w0");
    expect(await settled(hop)).toBe(true);
    // Asked of one that has left, a hop is over at once: a moment still running ends, it does not wait.
    expect(await settled(troupe.hop(wild, { x: 40, y: 0 }, 1, 1, 4))).toBe(true);
    expect(wild.x).toBe(0);
  });

  it("settles the first hop when another is asked of the same actor, and lands the one that runs its course", async () => {
    const troupe = new Troupe<Hopper>();
    const a = actor("c1");
    troupe.add(a);
    const first = troupe.hop(a, { x: 10, y: 0 }, 0, 1, 3);
    const second = troupe.hop(a, { x: -10, y: 2 }, 0, 1, 3);
    expect(await settled(first)).toBe(true);
    troupe.step(0.5);
    expect([a.left, a.lift > 0, await settled(second)]).toEqual([true, true, false]);
    troupe.step(1);
    expect([a.x, a.y, a.lift, await settled(second)]).toEqual([-10, 2, 0, true]);
  });
});
