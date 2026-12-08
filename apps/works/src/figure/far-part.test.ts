/**
 * A drive to a place in a town whose part the page does not hold yet (the second playthrough's N2 and
 * N6): the way by road ends short, at that town's square (`route.ts`). Its part is asked for at the press
 * (`Abroad.wantTown`); come while the trap drives, the way on is planned then, and the count of the way
 * knows its lanes while it is still far off; not come by the time the trap stands at the square, it
 * waits there for it, the bar saying it is finding the way on. Never "can get no nearer" for a part not
 * come: once it comes, the trap drives on to the place.
 */
import { describe, expect, test } from "bun:test";

import type { Place, Solid } from "@sequoia-leaf/factory";

import { routeCountry } from "../../test/route-country.ts";
import { Abroad } from "./abroad.ts";

/** Nothing in the way: the test country's roads are laid straight over whatever land is there, so it is the plan's way that is driven, not the land's. */
const OPEN: Solid = { version: () => 0, at: () => null };
/** The middle of a tile, in the page's pixels. */
const px = (t: { x: number; y: number }): Place => ({ x: t.x * 16 + 8, y: t.y * 16 + 8 });
const far = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * You up in the trap beside the capital's square, sent to a place in the third town, whose part comes once
 * it is asked for, when `comes` says (frames since it was asked, and whether the trap stands waiting for
 * its way on); what was asked for and seen. As on the page: a part nobody asks for never comes.
 */
function driveToFar(comes: (frames: number, standing: boolean) => boolean): {
  asked: number[];
  third: number;
  to: Place;
  said: string[];
  end: Place;
  standingAtOne: number;
} {
  const rc = routeCountry(100);
  const plan = rc.region.layout;
  const [capital, third] = [plan.towns[plan.roads[1]?.from ?? -1], plan.towns[plan.roads[1]?.to ?? -1]];
  if (capital === undefined || third === undefined) throw new Error("No towns");
  const me = new Abroad(rc.region, OPEN, px({ x: capital.x + 6, y: capital.y + 4 }));
  const asked: number[] = [];
  me.wantTown = (town) => void asked.push(town);
  const said: string[] = [];
  me.said = (text) => void said.push(text);
  expect(me.call()).toBe(true);
  for (let k = 0; k < 60 * 20 && me.phase !== "riding"; k++) me.step(1 / 60);
  expect(me.phase).toBe("riding");
  const to = px({ x: third.x, y: third.y + 12 });
  expect(me.tap(to)).toBe(true);
  let [came, still, standingAtOne, since] = [false, 0, 0, 0];
  for (let k = 0; k < 60 * 400; k++) {
    me.step(1 / 60);
    const t = me.trap;
    if (t === null) break;
    since = asked.includes(third.id) ? since + 1 : 0;
    if (!came && since > 0 && comes(since, t.speed === 0 && t.waiting)) {
      came = true;
      rc.addFar();
    }
    // The count the bar says (`Trip`, from `Trap.wayLeft`): at a tile while more than three tiles of the way are left, it stands.
    const left = t.wayLeft;
    if (left !== null && left <= 16 && far(t, t.bound ?? t) > 48) standingAtOne++;
    still = t.speed === 0 && t.goingTo === null ? still + 1 : 0;
    if (still > 60) break;
  }
  const t = me.trap;
  return { asked, third: third.id, to, said, end: t === null ? me.place : { x: t.x, y: t.y }, standingAtOne };
}

describe("a drive to a town whose part the page does not hold yet", () => {
  test("asks for its part at the press; come on the way, the trap drives on into the town to the place, the count never standing near the end", () => {
    const d = driveToFar((frames) => frames === 60);
    expect(d.said).toEqual([]);
    expect(far(d.end, d.to)).toBeLessThan(4 * 16);
    expect(d.standingAtOne).toBe(0);
    expect(d.asked).toContain(d.third);
  });

  test("not come by the time it stands at that town's square, it waits there for it, and once it comes drives on: never 'can get no nearer'", () => {
    const d = driveToFar((_, standing) => standing);
    expect(d.said).toEqual([]);
    expect(far(d.end, d.to)).toBeLessThan(4 * 16);
    expect(d.asked).toContain(d.third);
  });
});
