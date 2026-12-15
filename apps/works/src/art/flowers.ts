import { BARK, CREAM, GOLD, GREEN, INK, PAPER, SKY } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined, R } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

/** The first order plants every stall. The street grows a flower every four
 * shops. Every fill rotates the colours along the market. At most nine small sprites. */
const beds = new Map<number, HTMLCanvasElement>();
const petals = [
  [SKY[4], SKY[5], GOLD[2]],
  [GOLD[0], GOLD[1], CREAM],
  [PAPER[0], CREAM, GOLD[0]],
] as const;
const stems = [
  [12, 0],
  [4, 3],
  [20, 2],
  [8, 5],
  [16, 5],
] as const;
export function flowerBox(planting: number, stall: number, shops: number) {
  const size = Math.min(planting, 1 + Math.floor(shops / 4), 3);
  const colour = (planting + stall) % petals.length;
  const key = size * petals.length + colour;
  const kept = beds.get(key);
  if (kept) return kept;
  const { c, g } = makeCanvas(25, 16);
  R(g, 2, 10, 21, 6, BARK[1]);
  R(g, 3, 12, 19, 3, BARK[3]);
  R(g, 1, 10, 23, 2, BARK[4]);
  for (const x of [3, 10, 20]) {
    R(g, x, 12, 2, 4, BARK[2]);
    R(g, x, 12, 1, 1, GOLD[0]);
  }
  g.drawImage(
    bitmap(
      [
        ".ll....G.....l....l...GG.",
        "..GGl.gG.g..lG..lGG.lGg..",
        "g..gGgggGGg.GgGggg.gGg..g",
        "gGgdggdggdgggdgg.GGgg.gGg",
        ".gggdgddggddggdddggddgGg.",
        "....dg...........dg..d...",
      ],
      { d: GREEN[0], g: GREEN[2], G: GREEN[3], l: GREEN[4] },
    ),
    0,
    6,
  );
  for (let i = 0; i < stems.length; i++) {
    const stem = stems[i];
    if (!stem) continue;
    const [x, y] = stem;
    R(g, x, y + 3, 1, 7 - y, GREEN[3]);
    const [shade, face, eye] = petals[(colour + i) % petals.length] ?? petals[0];
    if (i >= size + 2) {
      R(g, x, y + 2, 1, 2, face);
      continue;
    }
    const flower = bitmap(["..f..", ".ffs.", "ffefs", ".sfs.", "..s.."], { s: shade, f: face, e: eye });
    g.drawImage(flower, x - 2, y);
  }
  const bed = outlined(c, INK);
  beds.set(key, bed);
  return bed;
}
