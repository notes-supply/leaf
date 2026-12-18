import { gearTable, isCoat, isWeapon, type Piece, type Product, type Weapon } from "@sequoia-leaf/core/field.ts";
import { CREAM, INK } from "@sequoia-leaf/kit/palette.ts";

import { PAL } from "./pal.ts";

// Four inks per material. Belts, plans, character sprites and kit cards
// all use the same shade, fabric, piping and bright stitch.
const dye = {
  canvas: "bNaw",
  shell: "dgGy",
  glaze: "muUw",
  silk: "zVpr",
  mantle: "dgWY",
  mesh: "Q6Ny",
  oilskin: "bMyY",
  mirror: "XHOP",
  flight: "321w",
  plate: "=+*^",
  halo: "XOWw",
  work: "xBNL",
  reed: "dgGl",
  spur: "QRrY",
  spring: "XHOy",
  clogs: "bNLU",
  skates: "uvpy",
  grips: "Ikjy",
  skip: "XHOW",
  jets: "32W1",
  piston: "=+*r",
  phase: "=HWw",
} as const;
type Fabric = keyof typeof dye;
const ink = (code: string, at = 0) => PAL[code.charAt(at)] ?? INK;
export const trim = (id: Fabric) => {
  const t = dye[id];
  return [ink(t, 0), ink(t, 1), ink(t, 2), ink(t, 3)] as const;
};

const metal: Record<Weapon, string> = {
  hands: CREAM,
  mallet: ink("y"),
  sling: ink("N"),
  hook: ink("l"),
  bow: ink("Y"),
  blunderbuss: ink("q"),
  pike: ink("r"),
  pistol: ink("y"),
  rifle: ink("S"),
  hammer: ink("U"),
  arc: ink("W"),
  pitchgun: ink("q"),
  prism: ink("P"),
  plasma: ink("1"),
  rail: ink("^"),
  nova: ink("O"),
  sabre: ink("W"),
};
export const glint = (w: Weapon) => metal[w];

// Small enough to read on a moving belt. Leave air inside the bow and
// the sling, and cut different muzzles for the long guns.
const tools: Record<Extract<Weapon, Piece>, string[]> = {
  mallet: ["..aN....", ".aNNn...", "aNyn....", "NnnN....", ".b..N...", ".....N..", "......b."],
  sling: [".bb..bb.", ".aN..aN.", "..N..n..", "..nssn..", "..nwwN..", "...NB...", "...nB...", "...B...."],
  hook: ["....ttt.", "...t..w.", "...Un.t.", "..gy....", "..G.....", ".N......", "b......."],
  bow: [".Nn.....", ".a.Nn...", "..a..N..", "..a..n..", "...ayn..", "....aN..", ".....N..", "......b."],
  blunderbuss: ["......yy", ".....ySS", "....tsSy", "...sSrQ.", ".NyNSS..", "nBnns...", "b..N....", "...b...."],
  pike: ["......Yw", ".....wwY", "....yrY.", "...vr...", "..n..r..", ".n......", "n......."],
  pistol: ["....yyS.", "..StSSs.", "nNyyyob.", "bNn..o..", ".nbooo..", ".Nb.....", ".b......"],
  rifle: [".......t", "...y..t.", "..St.S..", "...yS...", "..NSs...", "nNy.b...", "Nb......", "b......."],
  hammer: ["...yy...", "..yWWy..", ".yWYYWy.", "yWYYWyo.", ".yWWyo..", "..yy.n..", "......n.", ".......b"],
  arc: ["....W..W", "....y.W.", "...jyy..", "..jWy...", "..Wj.i..", ".iJJ....", "j..b...."],
  pitchgun: [".....rY.", "....Rry.", "...FQy..", "..jjLR..", ".Fyry...", "FFRRi...", "b...i..."],
  prism: ["......Pw", ".....PH.", "....PHO.", "..XPOH..", ".jXHX...", "jHH.P...", "X..X...."],
  plasma: ["....11..", "...1.21.", "...121..", "..2WW3..", ".3212...", "j2W3....", "3..3...."],
  rail: ["......^.", ".....*.^", "....*.*.", "...*.*..", "..+W*...", "..*+....", ".*+.+...", "=..+...."],
  nova: [".....PO.", "...P.H.O", "..X.wOH.", "..HHWO..", ".OWHO...", "H.XO....", ".X.H...."],
  sabre: [".......w", "......wW", ".....wW.", "..P.wW..", "...wW...", "..*XP...", ".+..P...", "P......."],
};
const coats = {
  jacket: ["..c..c..", ".cbccbc.", "bbbdbbbb", "acbabaca", "adbdcada", "c.abaa.c", "..cccb.."],
  cloak: ["..cddc..", ".cbccbc.", ".abaabb.", ".acddca.", "abacbaba", "abcabbba", "acaaacba", ".d....d."],
  plate: ["..dccd..", ".cbaabc.", "ccbcdbcc", "abbaabba", "acccccca", "c.abba.c", "..addb.."],
};
const shoes = {
  boots: ["....ccc.", ".ccc.ab.", ".adb.abb", ".acb.abc", ".adb.aaa", ".abbb...", "..accb..", "..aaaa.."],
  skates: ["....ccc.", "ccb..ab.", "adb..abb", "acb.dada", "abbb.ccc", "aaaa....", ".d.d....", "cccc...."],
  power: ["....ccb.", "cccbadb.", "adb.acbc", "acb.aaaa", "adb..d..", "acbb....", "aaca....", ".d......"],
};
function rows(p: Product) {
  if (p === "buggy") return ["..SSSS...", ".sy..y...", "NQy..yNN.", "rrrRRryY.", "hshRRhsh.", "ISI..ISI."];
  if (isWeapon(p)) return tools[p];
  const base = isCoat(p)
    ? p === "mantle" || p === "mirror" || p === "silk"
      ? coats.cloak
      : p === "shell" || p === "plate" || p === "halo" || p === "mesh"
        ? coats.plate
        : coats.jacket
    : p === "skates" || p === "spring" || p === "clogs"
      ? shoes.skates
      : p === "jets" || p === "phase" || p === "piston"
        ? shoes.power
        : shoes.boots;
  return base.map((row) => row.replace(/[abcd]/g, (key) => dye[p].charAt(key.charCodeAt(0) - 97)));
}
export const equipmentRows = gearTable(rows);
export const equipmentHues = gearTable((p) => (p === "buggy" ? ink("r") : isWeapon(p) ? glint(p) : trim(p)[2]));
