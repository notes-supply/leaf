/** The sail maker cuts these from folded silk. Digits run from the seam in
 * shadow to the sun on the cloth. A different thread picks out the embroidery. */
import { mix } from "@sequoia-leaf/core";
import { CREAM, GOLD, INK, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { type Kite, stowaway } from "../country/kites.ts";
import { CLAY, PAL } from "./pal.ts";

const fold = (half: string[]) => half.map((s) => s + s.split("").toReversed().join(""));
const CUTS = {
  Whale: [
    ".......UU.....U",
    "......UwwU..UwU",
    "........UwUUwU...........44",
    "..........UwU...........4334...4",
    "...........U............43234.43",
    ".......44444444..........4323432",
    "....444WW33333344.........32332",
    "..44333333333*33344........232",
    ".433333333*333333334.......32",
    "433333333333*33*33334.....332",
    "4333333333333333333334...3322",
    "33333333ww333333322333343332",
    "33333333w#333322232222333322",
    "23333333##3332233322222222",
    "2###22233332223333211111",
    ".www###2222ww23332cca",
    "..wawww####ww2332cc",
    "...wawawawaww212cc",
    ".....ccacaccacc",
  ],
  Owl: fold([
    "...4.........",
    "...34........",
    "...334..44444",
    "....333433433",
    "....333332332",
    "....2wwwww232",
    "...3wwYYYYwww",
    "...3wYY###YYw",
    "..43wYY#w#YYw",
    "..32wYY###YYw",
    ".4322wYYYYwwy",
    ".33232wwwwaao",
    ".323322aaaao2",
    "432*2322wwwww",
    "3223322ww2ww2",
    "232*22wwcwwcw",
    "22222.2ww2ww2",
    ".222..22cwacw",
    ".12....222222",
    "........oyoy.",
  ]),
  Carp: [
    ".............Yyy",
    "............Yoooyy.............4",
    ".........4444444444..........44*",
    "......4443333*3333344......44*32",
    "....4433wwww3333*33334....43*322",
    "...4333www#ww32333*3334..43*3221",
    "..4333ww###ww3*23332333443*3221",
    ".43333ww#w#ww32*2332*233332221",
    "w333333wwwww233323332*2333222",
    "Y3333323333323*233*23332223322",
    "w222223333332232223222212233322",
    ".w22223332222211111111...223*322",
    "..waaa2222222accacc........223*2",
    "...wwwwww3322cacc............222",
    "......ccc332aa.................2",
    ".........22",
  ],
  Swallow: fold([
    "4...............",
    ".44.............",
    "..344...........",
    "..33344.........",
    "...323344.......",
    "...4323334......",
    "....3223334.....",
    "...4*3232334..44",
    "....4*3222334433",
    ".....3*32*23333#",
    "....4.3*2223322y",
    ".....32223322orr",
    "......2221222rww",
    ".........1122www",
    "............22wc",
    ".............2cc",
    ".............221",
    "............22..",
    "...........22...",
    "..........2.....",
  ]),
  Moth: fold([
    "...........Y....",
    ".44.........y...",
    "433444.......y..",
    "43*333444.....y.",
    "4332*233344...y.",
    ".33222233334..oy",
    ".33*WW*233334.oy",
    "..2*W4W*233334oy",
    "..22*WW*223333oy",
    "...3222222*333oy",
    "....3322322*22ow",
    ".....122332211oy",
    ".....443222*32ow",
    "....43*3332332oy",
    "....3322*22332ow",
    "....32*WW*2231.o",
    ".....2*W4*221...",
    ".....322222.....",
    ".....322........",
    ".....23.........",
    "....23..........",
    "....2...........",
  ]),
  Fox: fold([
    "4...........",
    "344.........",
    "33344.......",
    "3w3324......",
    "3ww3324..444",
    "3waw33244333",
    "23aw32233333",
    "23a233333*33",
    ".2223333*3*3",
    ".33333333333",
    "43333w333333",
    "333333#33233",
    "23wwww###233",
    ".2wwwww##233",
    "..cwwwwww233",
    "....cwwwww22",
    "......cwwww#",
    ".......cww##",
    ".........ccw",
    "...........c",
  ]),
  Hare: fold([
    "....44.....",
    "...4334....",
    "...3w334...",
    "...3wr34...",
    "...3rq334..",
    "...2rq334..",
    "...2rq334..",
    "....2rq34..",
    "....2rr334.",
    ".....233344",
    ".....433333",
    "....43333*3",
    "....3333*33",
    "...43333333",
    "...33www333",
    "...33w##233",
    "..433w#w233",
    "..333w##2ww",
    "..33q33wwwr",
    "33*2qqwwwwo",
    ".3232wwwcwo",
    "..22.2ccccc",
  ]),
} satisfies Record<Kite["cut"], string[]>;

const SILKS = [
  ["#73382b", "#af5832", "#e99445", "#ffcb70"],
  ["#354371", "#5064a0", "#7799c7", "#b2e2e7"],
  CLAY,
  ["#463460", "#74529a", "#a886c2", "#dec1e7"],
  ["#235350", "#338273", "#6db497", "#b4e5ac"],
  ["#7f293b", "#b24053", "#e76d76", "#ffc698"],
  ["#5d3852", "#914877", "#d27da0", "#ffd2c9"],
  ["#273764", WATER[1], WATER[2], WATER[3]],
] as const;

export function dye(k: Kite) {
  const thread = mix(k.town, k.n);
  const cloth = SILKS[(k.town + k.n - 1) % SILKS.length] ?? CLAY;
  const accent = [GOLD[2], WATER[3], CLAY[3], CREAM][thread % 4] ?? CREAM;
  return { cloth, thread, accent };
}

export function silk(k: Kite): HTMLCanvasElement {
  const { cloth, accent, thread } = dye(k);
  const [a, b, d, e] = cloth;
  const sail = bitmap(CUTS[k.cut], {
    ...PAL,
    "#": INK,
    1: a,
    2: b,
    3: d,
    4: e,
    "*": accent,
    W: thread % 3 ? CREAM : GOLD[1],
  });
  if (!stowaway(k)) return outlined(sail, INK);
  const cat = bitmap(
    [
      ".n..........n.",
      ".yn........ny.",
      ".yqnNNyyNNnqy.",
      ".yryNynnyNyry.",
      ".yyyNyyyyNyyy.",
      "nyykkkyykkkyyn",
      "nyykwkyykwkyyn",
      "qyykkwwwwkkyyq",
      "nqqwwqRRqwwqqn",
      ".nywwwkkwwwyn.",
      "..NNwwwwwwNN..",
      ".oyywnnnnwyyo.",
      ".ccwc....cwcc.",
    ],
    PAL,
  );
  const { c, g } = makeCanvas(sail.width, sail.height + 9);
  g.drawImage(sail, 0, 9);
  const x = Math.floor(sail.width / 2) - (k.cut === "Whale" ? 2 : 7);
  const perch = { Whale: 3, Carp: 0, Moth: 3, Swallow: 5, Fox: 2, Hare: 1, Owl: 1 };
  g.drawImage(cat, x, perch[k.cut]);
  return outlined(c, INK);
}
