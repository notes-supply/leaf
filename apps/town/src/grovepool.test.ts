import { describe, expect, test } from "bun:test";

import type { Ctx } from "@sequoia-leaf/core";
import { BANNERS, PULLS, type PullsView } from "@sequoia-leaf/pulls";
import type { BannerPerson } from "@sequoia-leaf/pulls/wire.ts";
import { ALL_OPEN, CLOSES } from "@sequoia-leaf/raid/content/releases.ts";

import { poolOnShow } from "./grovepool.ts";
import { GROVE, type Showing, showings } from "./pulls.ts";

const ctxAt = (now: number): Ctx => ({
  now,
  player: { id: "mossback", guest: false },
  seed: 1,
  room: 0,
  awards: [],
  postcards: {},
});
const viewAt = (now: number): PullsView => PULLS.view(PULLS.create(ctxAt(now)), ctxAt(now));
const gaz = BANNERS.find((b) => b.id === "banner-1");
const night = BANNERS.find((b) => b.id === "groot-night");
const NAMED: BannerPerson[] = [gaz, night].flatMap((b, i) =>
  b ? [{ ...b, headliner: { id: `p-${i}`, name: i === 0 ? "Mossback" : "Gazzy" }, called: [], cast: [] }] : [],
);
const NONE: BannerPerson[] = [];
const shownAt = (now: number, people: readonly BannerPerson[]): Showing[] => showings(viewAt(now), people, BANNERS);
const AT = ALL_OPEN + 60_000;

describe("the pool on show", () => {
  test("entered on a view or people not yet confirmed, it follows the banner closing soonest once they are", () => {
    const on = poolOnShow();
    on.enter(shownAt(ALL_OPEN - 60_000, NONE));
    expect(on.now()).toBe(GROVE);
    on.heard(shownAt(AT, NONE));
    expect(on.now()).toBe("penguin-month");
    on.heard(shownAt(AT, NAMED));
    expect(on.now()).toBe("banner-1");
    const old = poolOnShow();
    old.enter(shownAt(ALL_OPEN - 60_000, NAMED));
    old.heard(shownAt(AT, NAMED));
    expect(old.now()).toBe("banner-1");
  });

  test("chosen, it stays: Evergreen, or a banner that is not the soonest, however Leaf's view changes", () => {
    const on = poolOnShow();
    on.enter(shownAt(AT, NONE));
    on.choose(GROVE);
    on.heard(shownAt(AT, NAMED));
    expect(on.now()).toBe(GROVE);
    const later = poolOnShow();
    later.enter(shownAt(AT, NAMED));
    later.choose("up-the-tree");
    later.heard(shownAt(CLOSES["banner-1"], NAMED));
    expect(later.now()).toBe("up-the-tree");
  });

  test("a chosen banner that closes gives way to the always-open pool, as before; entered again, the soonest", () => {
    const on = poolOnShow();
    on.enter(shownAt(AT, NAMED));
    on.choose("banner-1");
    on.heard(shownAt(CLOSES["banner-1"], NAMED));
    expect(on.now()).toBe(GROVE);
    on.enter(shownAt(CLOSES["banner-1"], NAMED));
    expect(on.now()).toBe("groot-night");
    on.heard(shownAt(CLOSES["groot-night"], NAMED));
    expect(on.now()).toBe("penguin-month");
    on.heard(shownAt(CLOSES["up-the-tree"], NAMED));
    expect(on.now()).toBe(GROVE);
  });

  test("a pull goes only to the pool its button was drawn for, while it is still on show: a view between drawing and the press sends nothing", () => {
    const on = poolOnShow();
    on.enter(shownAt(AT, NONE));
    const drawn = on.now();
    expect(drawn).toBe("penguin-month");
    on.heard(shownAt(AT, NAMED));
    expect(on.now()).toBe("banner-1");
    expect(on.pull(drawn)).toBe(false);
    expect(on.now()).toBe("banner-1");
    expect(on.pull(on.now())).toBe(true);
  });

  test("a pull sent chooses its pool: a later view does not move it, so the same pull again stays on it", () => {
    const on = poolOnShow();
    on.enter(shownAt(AT, NONE));
    expect(on.pull("penguin-month")).toBe(true);
    on.heard(shownAt(AT, NAMED));
    expect(on.now()).toBe("penguin-month");
    const closing = poolOnShow();
    closing.enter(shownAt(CLOSES["banner-1"] - 1, NAMED));
    const drawn = closing.now();
    closing.heard(shownAt(CLOSES["banner-1"], NAMED));
    expect([drawn, closing.now(), closing.pull(drawn)]).toEqual(["banner-1", "groot-night", false]);
  });
});
