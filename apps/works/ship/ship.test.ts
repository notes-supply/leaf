import { expect, test } from "bun:test";
import { BELT, NONE } from "@sequoia-leaf/factory";
import { capacity, CUT, Deck, EAST, RACK, SHELL, tile, WEST, WHEELS } from "./deck.ts";
import { Watch } from "./watch.ts";

function run(deck: Deck, ticks: number) {
  for (let n = 0; n < ticks; n++) deck.tick();
}

test("a cut isolates the gun from fresh shells until both its room and its belt are fixed", () => {
  const d = new Deck();
  run(d, 1200);
  expect([d.ammo(EAST), d.ammo(RACK), d.ammo(WEST)]).toEqual([capacity, capacity, 0]);
  expect(d.patches).toBeGreaterThan(0);
  d.hit(CUT);
  for (let i = 0; i < 6; i++) {
    run(d, 30);
    expect(d.draw(EAST, SHELL, 1)).toBe(1);
  }
  expect(d.live(CUT)).toBeFalse();
  expect(d.live(EAST)).toBeTrue();
  d.damage.get(CUT)!.hole = false;
  run(d, 120);
  expect(d.yard.kind[CUT]).toBe(NONE);
  expect(d.ammo(EAST)).toBe(0);
  d.mend(CUT);
  run(d, 100);
  expect(d.ammo(EAST)).toBe(capacity);
});

test("rerouting along the lower row supplies the west gun after a hit on the direct line", () => {
  const d = new Deck();
  run(d, 900);
  d.metal = 8;
  expect(d.alter(tile(9, 9), BELT, 1)).toBeNull();
  for (let x = 9; x > 4; x--) expect(d.alter(tile(x, 10), BELT, 2)).toBeNull();
  expect(d.alter(tile(4, 10), BELT, 3)).toBeNull();
  expect(d.alter(tile(4, 9), BELT, 2)).toBeNull();
  expect(d.metal).toBe(0);
  d.hit(tile(6, 9));
  d.damage.get(tile(6, 9))!.hole = false;
  run(d, 200);
  expect(d.ammo(WEST)).toBe(capacity);
  d.hit(WHEELS[0]!);
  run(d, 60);
  expect(d.yard.supply).toBeLessThan(d.yard.demand);
});


test("the gun runs out after the first cut and a runner can bring it back without fixing the belt", () => {
  const w = new Watch();
  const [, mechanic, runner, gunner] = w.hands;
  w.press(mechanic!, CUT);
  w.press(gunner!, EAST);
  while (w.phase === "drift" || (w.phase === "fight" && !w.dry)) w.tick();
  expect(w.phase).toBe("fight");
  const fired = w.shots;
  expect(w.deck.live(CUT)).toBeFalse();
  w.press(runner!, RACK);
  for (let n = 0; n < 100; n++) w.tick();
  expect(w.shots).toBeGreaterThan(fired);
  expect(w.deck.damage.get(CUT)?.hole).toBeTrue();
});
