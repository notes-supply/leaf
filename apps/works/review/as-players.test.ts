/**
 * Whether a page measured is as a player's (`as-players.ts`): one as a player's passes; each thing
 * that is not is said, alone and together; a scene asking for a resting page or a lowered picture has
 * it; and a recording with frames resting or lowered that its scene did not ask for is refused.
 */
import { describe, expect, test } from "bun:test";

import { type Asked, framesNotAsPlayers, notAsPlayers, type PlayerFacts, stateOf } from "./as-players.ts";

const SCREEN = { w: 2560, h: 1440, dpr: 1 } as const;
const ASKED: Asked = { screen: SCREEN };
/** A page as a player's: focused, awake, WebGL on a hardware card, full resolution, the window asked, built by the image's build, its workers answering. */
const PLAYERS: PlayerFacts = {
  focus: true,
  resting: false,
  painter: { webgl: true, renderer: "NVIDIA GeForce RTX 5090", fine: true },
  resolution: { lowered: false, scale: 2, z: 8 },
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
      [{ resolution: { lowered: true, scale: 1, z: 8 } }, "resolution is lowered"],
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

  test("a scene asking for a resting page or a lowered picture has it", () => {
    const resting = { ...PLAYERS, resting: true, resolution: { lowered: true, scale: 1, z: 8 } };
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
});
