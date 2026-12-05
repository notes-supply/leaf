/**
 * The pool the Grove has on show through a visit (`grovepool.ts`), as Leaf's view and its people
 * come in late, as the player chooses, and as a banner closes; and that a pull goes only to the pool
 * its button was drawn for while that pool is still on show.
 */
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
/** Leaf's view of a player's pulls at a moment. */
const viewAt = (now: number): PullsView => PULLS.view(PULLS.create(ctxAt(now)), ctxAt(now));
const gaz = BANNERS.find((b) => b.id === "banner-1");
const night = BANNERS.find((b) => b.id === "groot-night");
/** Leaf's people: gaz's banner and Groot Night named, or (`NONE`) not yet. */
const NAMED: BannerPerson[] = [gaz, night].flatMap((b, i) =>
  b ? [{ ...b, headliner: { id: `p-${i}`, name: i === 0 ? "Mossback" : "Gazzy" }, called: [] }] : [],
);
const NONE: BannerPerson[] = [];
/** What the page can show at a moment, with these people. */
const shownAt = (now: number, people: readonly BannerPerson[]): Showing[] => showings(viewAt(now), people, BANNERS);
/** A minute after the three open: four banners open. */
const AT = ALL_OPEN + 60_000;

describe("the pool on show", () => {
  test("entered on a view or people not yet confirmed, it follows the banner closing soonest once they are", () => {
    // A page whose view is from before the three opened, and whose store has not heard who gaz's member is.
    const on = poolOnShow();
    on.enter(shownAt(ALL_OPEN - 60_000, NONE));
    expect(on.now()).toBe(GROVE);
    // Leaf's next view has the four open; gaz's member is still unnamed: the soonest the page can show.
    on.heard(shownAt(AT, NONE));
    expect(on.now()).toBe("penguin-month");
    // Leaf names gaz's member and the Commodore's: gaz's banner, closing soonest, is on show.
    on.heard(shownAt(AT, NAMED));
    expect(on.now()).toBe("banner-1");
    // Entered on a stale view with only gaz's banner, the refresh keeps it: it still closes soonest.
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
    // Unchosen, the one on show that closes gives way to the next soonest; with none left, Evergreen.
    on.heard(shownAt(CLOSES["groot-night"], NAMED));
    expect(on.now()).toBe("penguin-month");
    on.heard(shownAt(CLOSES["up-the-tree"], NAMED));
    expect(on.now()).toBe(GROVE);
  });

  test("a pull goes only to the pool its button was drawn for, while it is still on show: a view between drawing and the press sends nothing", () => {
    const on = poolOnShow();
    on.enter(shownAt(AT, NONE));
    // The buttons are drawn for Penguin Month; before the press, Leaf names gaz's member and the pool moves.
    const drawn = on.now();
    expect(drawn).toBe("penguin-month");
    on.heard(shownAt(AT, NAMED));
    expect(on.now()).toBe("banner-1");
    expect(on.pull(drawn)).toBe(false);
    expect(on.now()).toBe("banner-1");
    // Drawn again for gaz's banner, the press goes there.
    expect(on.pull(on.now())).toBe(true);
  });

  test("a pull sent chooses its pool: a later view does not move it, so the same pull again stays on it", () => {
    const on = poolOnShow();
    on.enter(shownAt(AT, NONE));
    expect(on.pull("penguin-month")).toBe(true);
    on.heard(shownAt(AT, NAMED));
    expect(on.now()).toBe("penguin-month");
    // A press drawn for a banner that has since closed sends nothing.
    const closing = poolOnShow();
    closing.enter(shownAt(CLOSES["banner-1"] - 1, NAMED));
    const drawn = closing.now();
    closing.heard(shownAt(CLOSES["banner-1"], NAMED));
    expect([drawn, closing.now(), closing.pull(drawn)]).toEqual(["banner-1", "groot-night", false]);
  });
});
