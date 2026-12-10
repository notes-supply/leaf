import { describe, expect, test } from "bun:test";

import { blankCanvas, noCanvas } from "@sequoia-leaf/kit/standin.ts";
import { CALLERS, FOLK, folk } from "@sequoia-leaf/town/folk.ts";

describe("the town's own", () => {
  test("every townsperson is drawn as one of the town's own sprites: never the skin figure", async () => {
    blankCanvas();
    const { makeSpritesSliced } = await import("./sprites.ts");
    const { makeCampArt } = await import("./campart.ts");
    const { initFolkArt } = await import("./folkart.ts");
    const { makeFolk } = await import("./actors.ts");
    initFolkArt(makeCampArt(await makeSpritesSliced(async () => undefined)));
    const made = FOLK.map((t) => makeFolk(t, 0, 0));
    expect(made.map((a) => [a.body, a.folk?.t.id])).toEqual(FOLK.map((t) => [null, t.id]));
    noCanvas();
  });

  test("each is a creature or a keeper, says what it is, and is nobody's member", () => {
    const sprites = new Set(["gnome", "cat", "glorp", "fox"]);
    for (const t of FOLK) {
      expect(sprites.has(t.kind)).toBe(true);
      expect(t.what.length).toBeGreaterThan(0);
      expect(Object.keys(t)).not.toContain("look");
      expect(Object.keys(t)).not.toContain("rank");
    }
    const names = FOLK.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const id of CALLERS) expect(folk(id).job === "counter" || typeof folk(id).job === "object").toBe(false);
  });

  test("the keepers keep the Treasury and the three stalls, and the rest are about the town or calling", () => {
    expect(folk("cinfy").job).toBe("counter");
    expect([folk("sootpaw").job, folk("bramblewick").job, folk("tindra").job]).toEqual([
      { stall: 0, naps: true },
      { stall: 1, naps: false },
      { stall: 2, naps: false },
    ]);
    expect([folk("pipwick").job, folk("mossback").job, folk("embertoe").job, folk("fox").job]).toEqual([
      "errands",
      "fire",
      "between",
      "calls",
    ]);
    expect(folk("mossback").chatter.every((line) => /glorp/.test(line))).toBe(true);
  });
});
