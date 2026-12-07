/**
 * Whether a page measured is as a player's (`as-players.ts`): one as a player's passes; each thing
 * that is not is said, alone and together; a scene asking for a resting page or a lowered picture has
 * it; and a recording with frames resting or lowered that its scene did not ask for is refused.
 */
import { describe, expect, test } from "bun:test";

import { Resolution } from "../src/resolution.ts";
import { type Asked, framesNotAsPlayers, notAsPlayers, type PlayerFacts, stateOf } from "./as-players.ts";

const SCREEN = { w: 2560, h: 1440, dpr: 1 } as const;
const ASKED: Asked = { screen: SCREEN };
/** A page as a player's: focused, awake, WebGL on a hardware card, full resolution, the window asked, built by the image's build, its workers answering. */
const PLAYERS: PlayerFacts = {
  focus: true,
  resting: false,
  painter: { webgl: true, renderer: "NVIDIA GeForce RTX 5090", fine: true },
  resolution: { lowered: false, scale: 8, z: 8, below: null },
  screen: SCREEN,
  guard: true,
  workers: { live: 4, answered: true },
};

describe("a page measured", () => {
  test("as a player's passes", () => {
    expect(notAsPlayers(PLAYERS, ASKED)).toEqual([]);
  });

  test("not as a player's says each thing that is not", () => {
    const cases: [Partial<PlayerFacts>, string][] = [
      [{ focus: false }, "focus"],
      [{ resting: true }, "resting"],
      [{ painter: { webgl: false, renderer: "", fine: false } }, "2D painter"],
      [{ painter: { webgl: true, renderer: "llvmpipe", fine: false } }, "software renderer (llvmpipe)"],
      [{ resolution: { lowered: true, scale: 4, z: 8, below: "lowered" } }, "resolution is lowered"],
      [{ screen: { w: 1920, h: 1080, dpr: 1 } }, "1920x1080@1, not the 2560x1440@1"],
      [{ guard: false }, "not built by the image's build"],
      [{ workers: { live: 0, answered: false } }, "land.worker.js"],
      [{ workers: { live: 4, answered: false } }, "did not answer"],
      [{ workers: null }, "no country"],
    ];
    for (const [change, says] of cases) {
      const wrong = notAsPlayers({ ...PLAYERS, ...change }, ASKED);
      expect(wrong).toHaveLength(1);
      expect(wrong[0]).toContain(says);
    }
    // Together, each said.
    expect(notAsPlayers({ ...PLAYERS, guard: false, workers: { live: 0, answered: false } }, ASKED)).toHaveLength(2);
  });

  test("a scene asking for a page with no land workers has it, and is refused one that has some", () => {
    const none = { ...PLAYERS, workers: { live: 0, answered: false } };
    expect(notAsPlayers(none, { ...ASKED, workers: false })).toEqual([]);
    expect(notAsPlayers(PLAYERS, { ...ASKED, workers: false })).toEqual([
      "it has 4 land workers, where none were asked for",
    ]);
  });

  test("a scene asking for a resting page or a lowered picture has it", () => {
    const resting = {
      ...PLAYERS,
      resting: true,
      resolution: { lowered: true, scale: 1, z: 8, below: "resting" } as const,
    };
    expect(notAsPlayers(resting, { ...ASKED, resting: true, lowered: true })).toEqual([]);
    expect(notAsPlayers(resting, ASKED)).toHaveLength(2);
  });

  test("a recording with frames resting or lowered its scene did not ask for is refused, and says how many", () => {
    const awake = { resting: false, lowered: false };
    const rows = [awake, awake, { resting: true, lowered: false }, { resting: false, lowered: true }];
    expect(framesNotAsPlayers([awake, awake], ASKED)).toEqual([]);
    expect(framesNotAsPlayers(rows, ASKED)).toEqual([
      "1 of its 4 frames rested",
      "1 of its 4 frames were drawn at a lowered resolution",
    ]);
    expect(framesNotAsPlayers(rows, { ...ASKED, resting: true, lowered: true })).toEqual([]);
  });

  test("its state is said in words, as every table of its frames says it", () => {
    expect(stateOf(PLAYERS)).toBe(
      "focused, awake, WebGL on NVIDIA GeForce RTX 5090, the picture at the screen's resolution, 2560x1440@1, built by the image's build, 4 land workers, answering",
    );
  });

  test("at 4K close in, a fresh profile's picture under the standing pixel cap is a player's, and its state says the picture's real resolution; lowered for frames that ran short, it is refused", () => {
    const FOUR_K = { w: 3840, h: 2160, dpr: 1 } as const;
    // A fresh profile at 3840x2160 and 12 screen pixels to an art pixel: 321 by 181 art pixels (a spare one each way).
    const picture = new Resolution();
    picture.fine = true;
    picture.fit(12, 321 * 181);
    const facts = (): PlayerFacts => ({
      ...PLAYERS,
      screen: FOUR_K,
      resolution: { lowered: picture.lowered, scale: picture.scale, z: picture.zoom, below: picture.below },
    });
    expect(notAsPlayers(facts(), { screen: FOUR_K })).toEqual([]);
    expect(stateOf(facts())).toContain("the picture at 6 of 12 pixels to an art pixel (the 5,000,000-pixel cap)");
    // Frames ran short: the budget is lowered below the cap, which no fresh profile has.
    picture.lower();
    picture.fit(12, 321 * 181);
    expect(picture.scale).toBe(4);
    expect(notAsPlayers(facts(), { screen: FOUR_K })).toEqual([
      "its picture's resolution is lowered (for frames that ran short, now or kept in its profile from before)",
    ]);
    expect(stateOf(facts())).toContain(
      "the picture at 4 of 12 pixels to an art pixel (lowered for frames that ran short)",
    );
  });

  test("at the screen's resolution, its state says so", () => {
    const picture = new Resolution();
    picture.fine = true;
    picture.fit(8, 321 * 181);
    expect(picture.below).toBeNull();
    expect(
      stateOf({ ...PLAYERS, resolution: { lowered: false, scale: picture.scale, z: 8, below: picture.below } }),
    ).toContain("the picture at the screen's resolution");
  });
});
