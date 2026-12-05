import { describe, expect, test } from "bun:test";

import { keptRegion, keptTown } from "../src/cache.ts";
import {
  atARun,
  EDGE,
  freshPace,
  IN_THE_WAY,
  inPace,
  MORE,
  PX,
  REGION,
  RUN,
  Solids,
  STARTER,
  THINGS,
  TRUNK,
  WALK,
  WATER,
} from "../src/index.ts";
import { faceBoxes } from "./check.ts";

const game = STARTER;
const region = keptRegion(game, 7);
keptTown(game, region, 0);
const { land, layout } = region;
const town = { x: layout.town.x * PX, y: layout.town.y * PX };
/** What is solid where nothing stands: the land and the town. */
const bare = new Solids(region);

/** A tile of water with dry land to its west: from the first water the land read alone shows going east of the town, back west to its edge. */
function shore(): { x: number; y: number } {
  const middle = layout.town;
  for (let y = middle.y; y < middle.y + 4000; y += 97)
    for (let x = middle.x; x < middle.x + 8000; x += 16) {
      if (land.natural(x, y) !== land.parts.water) continue;
      for (let back = x + 16; back > x - 64; back--)
        if (
          land.at(back, y) === land.parts.water &&
          land.at(back - 1, y) !== land.parts.water &&
          land.at(back - 3, y) !== land.parts.water
        )
          return { x: back, y };
    }
  throw new Error("no water east of the town");
}

describe("what is solid", () => {
  test("water and the region's edge are, and open ground is not", () => {
    expect(bare.at(town.x, town.y)).toBeNull();
    const wet = shore();
    expect(bare.at(wet.x * PX + 8, wet.y * PX + 8)).toBe(WATER);
    expect(bare.at(-1, 100)).toBe(EDGE);
    expect(bare.at(100, REGION * PX)).toBe(EDGE);
    expect(bare.at(Number.NaN, 100)).toBe(EDGE);
  });

  test("each of the town's things is solid at its foot, as wide and as deep as the town's table says, and no further", () => {
    for (const prop of layout.props) {
      const [wide, deep] = THINGS[prop.is].foot;
      const [x, y] = [prop.x * PX, prop.y * PX];
      expect([prop.is, bare.at(x, y - 1)]).toEqual([prop.is, IN_THE_WAY]);
      expect(bare.at(x - wide / 2 + 0.5, y - deep + 0.5)).toBe(IN_THE_WAY);
      // Above its foot is behind it: a figure walks behind a roof, not through a wall.
      expect(bare.at(x, y - deep - 1)).toBeNull();
      expect(bare.at(x, y + 1)).toBeNull();
    }
  });

  test("on a site, whatever the caller says stands is solid over its tiles, and nothing else is", () => {
    const site = layout.homes(0, 1)[0];
    if (site === undefined) throw new Error("the region has no site");
    // A piece of two tiles each way at (20, 20) of the site: what the caller knows stands there.
    const stands = (tx: number, ty: number): boolean =>
      tx >= site.x + 20 && tx < site.x + 22 && ty >= site.y + 20 && ty < site.y + 22;
    const held = new Solids(region, { stands });
    const at = (lx: number, ly: number): string | null => held.at((site.x + lx) * PX + 8, (site.y + ly) * PX + 8);
    expect([at(20, 20), at(21, 20), at(20, 21), at(21, 21)]).toEqual(Array.from({ length: 4 }, () => IN_THE_WAY));
    expect([at(22, 20), at(19, 20), at(20, 22)]).toEqual([null, null, null]);
    // Whoever is told nothing stands knows nothing of it.
    expect(bare.at((site.x + 20) * PX + 8, (site.y + 20) * PX + 8)).toBeNull();
  });
});

describe("a character's pace", () => {
  test("a character's pace lets it run, keeps a moment's going for a late message, and no more", () => {
    const pace = freshPace(0);
    expect(RUN).toBe(2 * WALK);
    // Twenty stretches a second at a run, for a minute: all pass.
    for (let t = 50; t <= 60_000; t += 50) expect(inPace(pace, t, atARun(RUN / 20))).toBe(true);
    // A message a second late brings a second's running at once, and passes.
    expect(inPace(pace, 61_000, atARun(RUN))).toBe(true);
    // A leap of fifty tiles does not, and takes nothing from what is in hand.
    expect(inPace(pace, 61_100, atARun(50 * PX))).toBe(false);
    expect(inPace(pace, 61_200, atARun(RUN / 10))).toBe(true);
    // Standing for an hour banks no more than a moment.
    expect(inPace(pace, 3_661_200, atARun(RUN * 3))).toBe(false);
  });
});

/** The first tile going out from the town whose more says something, by a test of its more's bytes. */
function firstWhere(
  ok: (more: Uint8Array, at: number, x: number, y: number) => boolean,
  from = layout.town,
  most = 3000,
): { x: number; y: number } {
  for (let r = 0; r < most; r += 32)
    for (let k = 0; k < Math.max(1, Math.round(r / 4)); k++) {
      const a = (k / Math.max(1, Math.round(r / 4))) * Math.PI * 2;
      const [cx, cy] = [Math.floor((from.x + Math.cos(a) * r) / 32), Math.floor((from.y + Math.sin(a) * r) / 32)];
      const more = land.more(cx, cy);
      for (let i = 0; i < 1024; i++)
        if (ok(more, i * MORE.bytes, cx * 32 + (i % 32), cy * 32 + Math.floor(i / 32)))
          return { x: cx * 32 + (i % 32), y: cy * 32 + Math.floor(i / 32) };
    }
  throw new Error("found none");
}

/** A rock face on the highest ground, with land that is neither face nor water three tiles below it. */
const isFoot = (x: number, y: number): boolean =>
  land.at(x, y) === land.parts.face && land.at(x, y + 3) !== land.parts.face && land.at(x, y + 3) !== land.parts.water;

describe("trunks and rock faces", () => {
  test("a tree's trunk is solid at its foot, as wide and deep as `TRUNK`, and the tree's crown is not", () => {
    const t = firstWhere((more, at) => ((more[at + MORE.tree] ?? 0) & MORE.trunk.here) !== 0);
    const tree = land.treeAt(t.x * PX + 8, t.y * PX + 8);
    if (tree === null) throw new Error("no tree where the land says one stands");
    expect([tree.tx, tree.ty]).toEqual([t.x, t.y]);
    const [wide, deep] = TRUNK;
    expect(bare.at(tree.fx, tree.fy - 1)).toBe(IN_THE_WAY);
    expect(bare.at(tree.fx - wide / 2, tree.fy - deep)).toBe(IN_THE_WAY);
    expect(bare.at(tree.fx + wide / 2, tree.fy - 1)).toBeNull();
    expect(bare.at(tree.fx, tree.fy)).toBeNull();
    expect(bare.at(tree.fx, tree.fy - deep - 8)).toBeNull();
  });

  test("a rock face is solid", () => {
    let face: { x: number; y: number } | null = null;
    search: for (const [bx, by] of faceBoxes(land, 40))
      for (let y = by; y < by + 96; y++)
        for (let x = bx; x < bx + 96; x++)
          if (isFoot(x, y)) {
            face = { x, y };
            break search;
          }
    if (face === null) throw new Error("no rock face on the highest ground");
    expect(bare.at(face.x * PX + 8, face.y * PX + 8)).toBe(IN_THE_WAY);
  });
});
