/** A small print of each town. One ink for the empty space in the album, full colour for
 * the first letter sent from there, gold paper and a star for the last. */
import { BARK, CREAM, GOLD, GREEN, INK, PAPER, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined, R, rgb } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Town } from "@sequoia-leaf/world";

import { CLAY, LILAC, PAL } from "./pal.ts";

const PRINTS = {
  capital: [
    ".......G.......",
    "......lgg......",
    ".....lGggd.....",
    "....lGGgggd....",
    "......Ggd......",
    "....llGGggd....",
    "...lGGGGgggd...",
    "..lGGggggggdd..",
    ".....GGggd.....",
    "...llGGGgggd...",
    "..lGGGGgggggd..",
    ".lGGggggggggdd.",
    ".....nBBb......",
    ".....nBBb......",
    "....nBBbbb.....",
  ],
  harbour: [
    ".......b.......",
    "......rrr......",
    ".....rrrrr.....",
    "....QQQQQQQ....",
    ".....bYYwb.....",
    ".....bYYwb.....",
    "....bbbbbbb....",
    ".....wwwaa.....",
    ".....rrrRR.....",
    ".....rrrRR.....",
    "....wwwwaaa....",
    "....wwwwaaa....",
    "....rrrRRRR....",
    "....rrDDRRR....",
    "..sshhDDhhhhh..",
  ],
  crossing: [
    "...............",
    "...............",
    "...............",
    "...............",
    ".......y.......",
    "......yYy......",
    ".......b.......",
    "...ttttttttt...",
    ".ttSSSSSSSSStt.",
    "tSSSSSsssssSSSt",
    "SSSsshhhhhsssss",
    "Sssh.......hsss",
    "ssh.........hss",
    "ssh.........hss",
    "hh...........hh",
  ],
  hills: [
    "....w..........",
    "...wwa.........",
    "....wwa.....w..",
    ".....wa....www.",
    "......a...wwa..",
    ".......b.wwa...",
    "......rBrba....",
    ".....rbybr.....",
    "....rRabrRR....",
    "...bbabwcrbb...",
    "..wwa.wwawc....",
    ".wwa.wwcaww....",
    "..a..wwbcaaw...",
    "....cwbBbca....",
    "....aabBbca....",
  ],
  "wood-edge": [
    "....G..........",
    "...lGG.....lG..",
    "..lGGgg...lGGg.",
    ".lGGgggg.lGGggd",
    ".lGGgggd.Gggggd",
    ".GGggggd..gggd.",
    "..Ggggd...gwd..",
    "...gwd.....w...",
    "....wh....hw...",
    "....hw....ww...",
    "....ww....wh...",
    "...hww....ww...",
    "...wwh....hw...",
    "...www...wwh...",
    "..Gwhw..GwwhG..",
  ],
  corn: [
    ".......o.......",
    "......yYy......",
    ".....yYyo......",
    ".....YyyYo..l..",
    ".....yYyyo.lG..",
    ".....YyYyolGg..",
    "..l..yYyyoGgd..",
    "..Gl.YyYygGgd..",
    "..gGl.yygGgg...",
    "..dGGlogGggd...",
    "...gGGggggd....",
    "....ggGggd.....",
    ".....dgdd......",
    "......Gg.......",
    "......Gg.......",
  ],
  wheat: [
    ".......Y.......",
    "......YYy......",
    ".....Y.Yy.Y....",
    "....YYy.yYY....",
    "....oYyyYyo....",
    ".....oyyyo.....",
    "....Y.Yyy.Y....",
    "....YYy.yYY....",
    "....oYyyYyo....",
    ".....oyyyo.....",
    "......oyo......",
    "....G..y..G....",
    "....GGyyyGg....",
    ".....ggygd.....",
    ".......y.......",
  ],
};

export function landmark(town: Town) {
  const kind = town.kind === "open" ? (town.id % 2 === 1 ? "corn" : "wheat") : town.kind;
  return outlined(bitmap(PRINTS[kind], PAL), INK);
}

function landscape(g: Ctx, town: Town): void {
  const sea = town.kind === "harbour" || town.kind === "crossing";
  const sunset = town.kind === "capital" || town.kind === "open";
  R(g, 3, 3, 30, 21, sunset ? CLAY[3] : WATER[3]);
  R(g, 3, 10, 30, 7, sunset ? GOLD[2] : PAPER[2]);
  const sun = town.id % 2 ? 6 : 25;
  R(g, sun + 1, 5, 3, 5, CREAM);
  R(g, sun, 6, 5, 3, CREAM);
  for (let x = 0; x < 30; x++) {
    const h = Math.round(3 + 2 * Math.cos((x + town.id * 3) / 4));
    R(g, x + 3, 17 - h, 1, h, sunset ? SKY[4] : WATER[2]);
  }
  R(g, 3, 17, 30, 7, sea ? WATER[1] : GREEN[1]);
  R(g, 3, 17, 30, 1, sea ? WATER[2] : GREEN[3]);
  for (let i = 0; i < 10; i++)
    R(g, 4 + ((i * 13 + town.id) % 25), 18 + (i % 5), (i % 3) + 1, 1, sea ? WATER[3] : GREEN[4]);
  g.drawImage(landmark(town), 9, 4);
  // A pair of gulls over the harbour.
  if (town.kind === "harbour") {
    for (const [x, y] of [
      [24, 6],
      [28, 8],
    ] as const) {
      R(g, x, y, 1, 1, INK);
      R(g, x + 1, y + 1, 1, 1, INK);
      R(g, x + 2, y, 1, 1, INK);
    }
  }
}

type Ink = "empty" | "colour" | "gold";
const stamps = new WeakMap<Town, Partial<Record<Ink, HTMLCanvasElement>>>();
export function printStamp(town: Town, ink: Ink): HTMLCanvasElement {
  const page = stamps.get(town) ?? {};
  const old = page[ink];
  if (old) return old;
  const { c, g } = makeCanvas(36, 27);
  const gold = ink === "gold";
  const paper = gold ? GOLD[2] : PAPER[2];
  R(g, 1, 1, 34, 25, paper);
  for (let n = 1; n < 35; n += 3) R(g, n, 0, 2, 27, paper);
  for (const x of [0, 35]) for (let y = 1; y < 26; y += 3) R(g, x, y, 1, 2, paper);
  R(g, 2, 2, 32, 23, gold ? GOLD[0] : BARK[1]);
  landscape(g, town);
  if (gold)
    g.drawImage(bitmap(["...Y...", "..ywy..", "yywwwyy", ".ywwwy.", "..wwy..", ".yw.ww.", ".y...y."], PAL), 26, 17);
  if (ink === "empty") {
    const data = g.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < data.data.length; i += 4) {
      const value = (data.data[i] ?? 0) + (data.data[i + 1] ?? 0) + (data.data[i + 2] ?? 0);
      const colour = rgb(value > 640 ? LILAC[2] : value > 380 ? LILAC[1] : LILAC[0]);
      data.data[i] = colour[0];
      data.data[i + 1] = colour[1];
      data.data[i + 2] = colour[2];
    }
    g.putImageData(data, 0, 0);
  }
  page[ink] = c;
  stamps.set(town, page);
  return c;
}
