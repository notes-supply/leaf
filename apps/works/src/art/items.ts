/**
 * Every thing the yard gathers and makes, as a tiny picture: small enough to ride a belt, plain
 * enough to know at a glance. Looked up by name once, into a list by the thing's number.
 */

import { ALL_ITEMS, type Item, type ItemName, itemName, type LoadName } from "@sequoia-leaf/factory";
import { INK } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { equipmentRows } from "./outfit.ts";
import { PAL } from "./pal.ts";

/** Every thing's own picture but the loads', typed. Each thing in the tables has one: a new one without a picture does not build. */
const OWN: Readonly<Record<Exclude<ItemName, LoadName>, readonly string[]>> = {
  // A couple of fallen branches, one still in leaf.
  ...equipmentRows,
  deadfall: ["..n...l.", ".nNn.lG.", "..nNn...", "b..nNn..", "nb..nNn.", ".nNn.nb.", "..nb...."],
  stone: ["..tSS..", ".tSSSs.", "tSSSsss", "SSSsssh", "Ssssshh", ".sshhh."],
  ore: ["..sSS..", ".sSyYs.", "sSSsyss", "SYysssh", "sysyshh", ".sshhh."],
  clay: ["..qrr..", ".qrrRR.", "qrrRRRR", "rrRRRRQ", "rRRRRQQ", ".RRQQQ."],
  sand: ["...a....", "..awa...", ".aaaAa..", "aawaaAA.", "aAaAaAAC"],
  resin: ["...Y...", "..YwY..", ".yYYyo.", ".yYyyo.", ".oyyoo.", "..ooo.."],
  // Two sawn boards, the pale side up.
  plank: [".aaaaaaa", "aaaAaaAC", "ACCCCCCn", ".aaaaaaa", "aaAaaaAC", "ACCCCCCn"],
  brick: ["qqqqqqqq", "rrrRrrrR", "RRRRRRRR", "rRrrrRrr", "RQQQQQQQ"],
  ingot: [".twwwwt.", "twwwtttS", "ttttttSs", "SSSSSSsh"],
  pot: [".RrrrrR.", "..QQQQ..", ".qrrRRR.", "qrrRRRRQ", "rrRRRRRQ", ".RRRRQQ."],
  glass: ["UUUUUUU", "UwUuuuU", "UUwuuuU", "UuuwuuU", "UuuuuuU", "UUUUUUU"],
  // A stoppered flask of lamp oil.
  oil: ["..nn...", "..cc...", ".cccc..", "cyYyyc.", "cyyyoc.", ".cooc.."],
  // A hammer.
  tool: [".tSSSs..", "tSSSSs..", ".Ss.Nn..", "....nNn.", ".....nNn", "......nb"],
  gear: ["..y.y..", ".yYyyy.", "yyo.oyy", ".y...y.", "yyo.oyy", ".yyyoo.", "..o.o.."],
  // A square of timber, braced corner to corner.
  frame: ["NNNNNNN", "Nn...nn", "N.n.n.n", "N..n..n", "N.n.n.n", "Nn...nn", "Nnnnnnb"],
  hamper: ["..NNNN..", ".N....N.", "cwcwcwcw", "NnNnNnNn", "nNnNnNnb", ".nNnNnb."],
  // A whorled shell under a sea-green glaze.
  shell: ["..UUU..", ".UwUuU.", "UUuuUuu", "UuUUuum", "Uuuuumm", ".ummmm."],
  lantern: ["..x..", ".xxx.", "xYwYx", "xYwYx", "xYYYx", ".xxx."],
  // A boiler block with a brass flywheel.
  engine: [".h..yyy.", ".h.yoooy", "SSSyo.oy", "StSyoooy", "SSSSyyy.", "hshshsh."],
  pole: [".y.....", ".Npppp.", ".Npvppp", ".Npppp.", ".N.p...", ".N.....", ".N.....", "sNs...."],
  // A pack with its flap buckled down.
  kit: ["..bbbb..", ".GGGGGG.", "GlGGGGGg", "GGGyyGGg", "GGGGGGgg", ".gggggg."],
  beacon: ["Y..w..Y", ".YwwwY.", "..YwY..", "..xYx..", "...N...", "...N...", "..sNs.."],
  // A crab in brass, with the key to wind it.
  crab: ["....S....", "yy.SSS.yy", "y.w.S.w.y", ".yyyyyyy.", "yyyoyoyyy", ".oyyyyyo.", "o.o...o.o"],
  // A folio: a bound book lying shut, its pages showing along two edges and a ribbon out of them.
  // The Timber folio is bound in bark with a leaf on its cover, the Brass folio in brass with a boss.
  timber: ["bNNNNN.", "bNNlNNc", "bNlGlNc", "bNNlNNc", "bNNNNNc", "bCCCCrc", ".....r."],
  brass: ["oyyyyy.", "oyyYyyc", "oyYwYyc", "oyyYyyc", "oyyyyyc", "bCCCCrc", ".....r."],
  // A length of iron pipe with a brass collar at each end.
  pipe: [".y....y.", "tYtttYts", "SySSSySs", "soshsosh", ".o....o."],
  // A clay rocket on its stick, a spark off its tip.
  firework: ["Y...w", "..q..", ".qrR.", ".wwR.", ".rRQ.", ".RRQ.", "..N..", "..N.."],
  // A brass spyglass drawn out, its lens to the right.
  spyglass: ["......YYU", "...YYYyyU", "YYYyyyyyU", "oooyyyooU", "...oooooU"],
  // A round clock in a brass rim, its hands at three.
  clock: ["..yyy..", ".ycxcy.", "ycwxwcy", "ycwxxxy", "ycwwwCy", ".yCcCo.", "..ooo.."],
  // A brass ring round the sun on a stand, a world on the ring and one beyond it.
  orrery: [
    "..l......",
    "...oyyyo.",
    ".oy..u..y",
    "y..YwY..y",
    "y..YYY..y",
    ".yo...oy.",
    "..oyyyo..",
    "....o....",
    "..ooooo..",
  ],
  // Tier 5. Salvage: a bent iron rail, a loop of copper and a shard of glass, out of the old workings.
  salvage: ["J.....j", "jJ...jJ", ".jJ.jJ.", "..jJJ..", ".iJr.w.", "iJ...J.", "J.....i"],
  // A twist of copper scrap, green at one end.
  copper: ["gg.....", "gRr....", ".rRq...", "..RrRq.", "...rRRq", "....QRQ"],
  // Dull dark clinker with two dim embers in it.
  slag: ["..ijj..", ".iIjiI.", "jIQIijj", "iIjIQIi", ".IIiII.", "..III.."],
  // A low heap of grey chips.
  gravel: ["...t...", "..tSs..", ".tSsSh.", "tSsShsh", "SshSshh"],
  // A coil of copper wire seen from the side, one end loose.
  wire: [".rrrr..", "rR..Rr.", "R.rr.R.", "rR..Rr.", ".RQQR..", "....QQq"],
  // Copper windings on an iron core: a spool.
  coil: ["j.....j", "JrRrRrJ", "jRrRrRj", "JrRrRrJ", "jRrRrRj", "i.....i"],
  // A glass bulb with a cream filament and a brass cap.
  bulb: ["..CCC..", ".CcwcC.", "CcwYwcC", ".CcwcC.", "..CcC..", "..yoy..", "..ooo.."],
  // The Spark folio, bound in copper, a cream zigzag on its cover.
  spark: ["QRRRRR.", "QRwRRRc", "QRRwRRc", "QRwRRRc", "QRRwRRc", "bCCCCrc", ".....r."],
  // A telegraph key on its board: a brass arm, a dark knob, two copper posts.
  telegraph: ["....x..", "..yyyx.", ".r.o..r", ".r....r", "NNNNNNN", "nnnnnnb"],
  // Three small bulbs on a sagging dark line.
  lights: ["I.....I", ".I...I.", ".cIIIc.", ".w.c.w.", "...w..."],
  // A near-black puddle with one pale glint.
  tar: ["..TTT..", ".TTjTT.", "TTjwTTT", "TTTTTjT", ".TTTTT."],
  // A black lump with a hard pale edge on top.
  pitch: ["..ttt..", ".tKKKt.", "tKKIKKj", "KKIKKKK", "KKKKKIK", ".KKKKK."],
  // A small drum, dark brown, one lighter band.
  creosote: [".EEEEE.", "EffffFx", "fffffFx", "EEEEEEx", "fffffFx", "fffffFx", ".xxxxx."],
  // A square can with a spout, pale straw.
  spirit: [".....t.", "....t..", ".LLLL..", ".cLLLC.", ".cLLLC.", ".LLLLC.", ".CCCCC."],
  // A black slab with a pale edge line.
  tarmac: ["ttttttt", "IIiIIiI", "KKKKKKK", "KKKKKKK"],
  // A squared beam, dark brown, a darker end grain.
  sleeper: ["EEEEEE.", "FFFFFFb", "FFFFFFx", "ffffffb"],
  // A small pot with a brush handle standing in it, amber.
  varnish: ["....n..", "...n...", "..xn...", ".oooooo", ".MoMMMB", ".MMMMMB", "..BBBB."],
  // Three pale lilac shards in dark rock, one with a cream glint.
  crystal: ["...w...", "..PO..P", "P.PO.PO", "PO.HOPO", "OHiHiOH", "iIIIIIi"],
  // A sack with a pale green-grey spill at its mouth.
  feed: [".tgt...", "..n....", ".CccC..", "CcccCC.", "CcccCCt", ".CCCC.t"],
  // A square plate crossed by fine teal lines, on dark.
  lattice: ["WWWWWWW", "WKKWKKW", "WKKWKKW", "WWWWWWW", "WKKWKKW", "WWWWWWW"],
  // The Star folio, bound in dark lilac, one cream star on its cover.
  star: ["XHHHHH.", "XHHwHHc", "XHwwwHc", "XHHwHHc", "XHwHwHc", "bCCCCOc", ".....O."],
  // A shallow pale dish on a short mast, tilted up to the left.
  dish: ["t......", "ct.....", "cct....", ".cctt..", "..ccSt.", "....i..", "...iIi."],
  // A short capped tube, dark ends, a dull grey middle, three pips on its cap: none lit for a plain
  // cell, then 1, 2 or 3 lit pale green-cream, 1 pixel each with 1 between; a full one pale inside.
  cell: [".KKKKK.", "KiKiKiK", "J3333Ij", "J3333Ij", "J3333Ij", ".IIIII."],
  charged1: [".KKKKK.", "K1KiKiK", "J3333Ij", "J3333Ij", "J3333Ij", ".IIIII."],
  charged2: [".KKKKK.", "K1K1KiK", "J3333Ij", "J3333Ij", "J3333Ij", ".IIIII."],
  charged3: [".KKKKK.", "K1K1K1K", "J3222Ij", "J3222Ij", "J3333Ij", ".IIIII."],
  // A curved pale plate with a row of rivets.
  hull: ["..4444.", ".44444.", "4j4j4j5", "4444455", ".55555."],
  // A drum in dull red with a pale band.
  fuel: [".6666.", "666667", "cccccC", "666667", "666677", ".7777."],
  // A short pale rocket on three fins.
  testrocket: ["...8...", "..888..", "..889..", "..889..", ".98899.", "9..9..9"],
  // A pale rocket standing on three fins, a cream light at its tip.
  rocket: ["...w...", "..888..", "..889..", "..889..", "..889..", "..889..", ".98899.", "9..9..9"],
  // The rocket, wider, with two small ones strapped to its sides.
  heavyrocket: ["....w....", "...888...", ".8.889.8.", "889889889", "889889889", "889889889", "989888989", "9..9.9..9"],
  // Tier 9. Coal: two dark lumps broken square, a dull facet on each, no shine.
  coal: ["..&@....", ".&@@0.&.", "&@@@0&@0", "@@0@@@@0", ".@@0@@0.", "..0000.."],
  // A tall bottle of oxygen, pale, a stone valve on top.
  oxygen: ["..tt..", "..ss..", ".uUUu.", ".uwUm.", ".uUUm.", ".uUUm.", ".uUUm.", "..mm.."],
  // A short bar of steel, cool blue-grey, a pale edge along its top.
  steel: [".^^^^^^.", "^******+", "++++++++", "========"],
  // A bar of copper bent round into a U, softened in the fire.
  annealed: ["R.....R", "Rr...rR", "Rr...rR", "Rr...rR", "QRr.rRQ", ".QRRRQ."],
  // A steel girder seen end on: its top and bottom flanges and the web between, an I.
  girder: ["^^^^^^^", "+***+==", "..*+...", "..*+...", "..*+...", "^***+==", "======="],
  // A coil of thick cable, sheathed dark, an amber band, a copper end out of it.
  cable: [".@@@@..", "@M..M@.", "@.@@.@.", "@M..M@r", ".@@@@.R"],
  // A turbine from the front: steel blades in a ring round a brass hub.
  turbine: ["..+*+..", ".+.*.+.", "+*.y.*+", "**yoy**", "+*.y.*+", ".+.*.+.", "..+*+.."],
  // The Steel folio, bound in steel, a pale girder on its cover.
  steelfolio: ["=+++++.", "=+^^^+c", "=++^++c", "=++^++c", "=+^^^+c", "bCCCCrc", ".....r."],
  // Tier 10. A steel hull: a curved steel plate, a row of pale rivets, on a girder seen from the side.
  steelhull: ["..^^^^^..", ".^*****+.", "^*******+", "+^+^+^+^+", "=========", ".+.+.+.+.", "========="],
  // A fuel rod: star crystal alight in a steel sleeve, a cap at each end. Spent, its top cap is gone and the sleeve
  // stands open on a dark core, so the two are told apart by their outline as well as their light.
  rod: [".^***+.", "..+P=..", "..+w=..", "..+w=..", "..+P=..", "..+O=..", ".^***+."],
  spent: ["..+.=..", "..+K=..", "..+I=..", "..+K=..", "..+I=..", "..+K=..", ".+***=."],
};

/** A load's picture: what it holds, bound across with a rope for each ten past ten (one for 20, two for 30, three for 40). */
function load(rows: readonly string[], ropes: number): readonly string[] {
  const at = new Set(Array.from({ length: ropes }, (_, k) => Math.round(((k + 1) * rows.length) / (ropes + 1) - 0.5)));
  return rows.map((row, y) => (at.has(y) ? row.replace(/[^.]/g, "n") : row));
}

/** Every thing's picture, typed: a load's is what it holds, roped. */
export const ROWS: Readonly<Record<ItemName, readonly string[]>> = {
  ...OWN,
  deadfall20: load(OWN.deadfall, 1),
  deadfall30: load(OWN.deadfall, 2),
  deadfall40: load(OWN.deadfall, 3),
  stone20: load(OWN.stone, 1),
  stone30: load(OWN.stone, 2),
  stone40: load(OWN.stone, 3),
  ore20: load(OWN.ore, 1),
  ore30: load(OWN.ore, 2),
  ore40: load(OWN.ore, 3),
  clay20: load(OWN.clay, 1),
  clay30: load(OWN.clay, 2),
  clay40: load(OWN.clay, 3),
  sand20: load(OWN.sand, 1),
  sand30: load(OWN.sand, 2),
  sand40: load(OWN.sand, 3),
  resin20: load(OWN.resin, 1),
  resin30: load(OWN.resin, 2),
  resin40: load(OWN.resin, 3),
  salvage20: load(OWN.salvage, 1),
  salvage30: load(OWN.salvage, 2),
  salvage40: load(OWN.salvage, 3),
  tar20: load(OWN.tar, 1),
  tar30: load(OWN.tar, 2),
  tar40: load(OWN.tar, 3),
  crystal20: load(OWN.crystal, 1),
  crystal30: load(OWN.crystal, 2),
  crystal40: load(OWN.crystal, 3),
  coal20: load(OWN.coal, 1),
  coal30: load(OWN.coal, 2),
  coal40: load(OWN.coal, 3),
};

/** Each thing's picture with its dark edge, for a belt or a card. */
export type ItemArt = (item: Item) => HTMLCanvasElement;

export function makeItems(): ItemArt {
  const pics = ALL_ITEMS.map((n) => outlined(bitmap(ROWS[itemName(n)], PAL), INK));
  const none = makeCanvas(1, 1).c;
  return (item) => pics[item] ?? none;
}

/** Each thing's picture without its dark edge, for setting on a board that gives it one. */
export function makePlain(): ItemArt {
  const pics = ALL_ITEMS.map((n) => bitmap(ROWS[itemName(n)], PAL));
  const none = makeCanvas(1, 1).c;
  return (item) => pics[item] ?? none;
}

/** A fresh copy of a picture, for putting on the page. */
export function copyOf(src: HTMLCanvasElement): HTMLCanvasElement {
  const { c, g } = makeCanvas(src.width, src.height);
  g.drawImage(src, 0, 0);
  return c;
}
