/** The small things of Critters, typed as rows of the town's colours: the jars and their lids, sap, honey, and the dock's pictures. */
import type { Item, Jar } from "@sequoia-leaf/critters/shapes.ts";
import { PAL } from "@sequoia-leaf/figures/pal.ts";
import { INK } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined } from "@sequoia-leaf/kit/pix.ts";

const CORK = ["....nNn....", "...nNNNn...", "..nNNNNNn..", "..bbbbbbb.."];
const KNOB = [".....y.....", "...bBBBb...", "..bBBBBBb..", "..mmmmmmm.."];

const BODIES: Readonly<Record<Jar, readonly string[]>> = {
  clay: [
    "..RrrrrrR..",
    ".RrhhrrrrR.",
    "RrhhrrrrrrR",
    "RrhrrrrrrRR",
    "RcrcrcrcrcR",
    "RrrrrrrrrRR",
    "RrrrrrrrRRR",
    ".RrrrrrRRR.",
    ".RRrrrRRRR.",
    "..RRRRRRR..",
  ],
  glass: [
    "..IiiiiiI..",
    ".IizzziiiI.",
    "IizWziiiiiI",
    "IizziiiiiiI",
    "IiziiiiiiII",
    "IiiiiiiiiII",
    "IiiiiiiiIII",
    ".IiiiiiIII.",
    ".IIiiiIIII.",
    "..IIIIIII..",
  ],
  amber: [
    "..oyyyyyo..",
    ".oyYYyyyyo.",
    "oyYWYyyyyyo",
    "oyYYyyyyyyo",
    "oyYyyyyyyoo",
    "owowowowowo",
    "oyyyyyyyooo",
    ".oyyyyyooo.",
    ".ooyyyoooo.",
    "..ooooooo..",
  ],
};

const SAP = [
  "....l....",
  "....l....",
  "...lLl...",
  "...lLl...",
  "..lLLGl..",
  ".lLLLGGl.",
  ".lLWLGGl.",
  ".lLLGGGl.",
  "..lGGGl..",
  "...lll...",
];
const HONEY = [
  "..yYYYYYy..",
  ".yYYWYYYYy.",
  ".cyyycyyyc.",
  ".ccycccycc.",
  ".cccccccCc.",
  ".cccccccCC.",
  ".ccccccCCC.",
  "..cccccCC..",
  "..CCCCCCC..",
];

const DOCK = {
  walk: [
    ".NNNNNNN..",
    ".NNNNNNNN.",
    ".NNNNNNN..",
    "....BB....",
    "....BB....",
    "....BB....",
    "...gBBg...",
    "..gGGGGg..",
  ],
  hollow: [
    "..llLlll..",
    ".lBNNNNBl.",
    "BNfmmmmfNB",
    "BNmqqqqmNB",
    "BNmqqqqmNB",
    "BNfmymmfNB",
    ".BNNNNNNB.",
    "..BBBBBB..",
  ],
  dex: [".BBBBBBBB.", ".BccccccB.", ".BccgcccB.", ".BcgGLccB.", ".BccgcccB.", ".BccccccB.", ".BBBBBBBB.", ".mmmmmmmm."],
  bag: ["...bbbb...", "..b....b..", ".EEEEEEEE.", "EffffffffE", "EffEyyEffE", "EfffyyfffE", "EffffffffE", ".EEEEEEEE."],
  party: ["..NN..NN..", "..NN..NN..", "NN......NN", "NN.NNNN.NN", "..NNNNNN..", "..NNNNNN..", "...NNNN..."],
  battles: [
    "N........N",
    ".N..yy..N.",
    "..N.yy.N..",
    "...NyyN...",
    "...NyyN...",
    "..N....N..",
    ".BB....BB.",
    "BB......BB",
  ],
  trades: ["..gGGGGg..", ".gG....yy.", "gG....yyyy", "..........", "yyyy....Gg", ".yy....Gg.", "..gGGGGg.."],
  sightings: ["...gGGg...", ".gGGGGGGg.", "gGGGGGGGGg", "gGwkGGwkGg", "gGGGGGGGGg", ".dgggggggd"],
} as const;
export type DockPicture = keyof typeof DOCK;

const made = new Map<string, HTMLCanvasElement>();
function kept(key: string, make: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = made.get(key);
  if (!c) {
    c = make();
    made.set(key, c);
  }
  return c;
}
const pic = (rows: readonly string[]): HTMLCanvasElement => outlined(bitmap(rows, PAL), INK);
const lidRows = (jar: Jar): readonly string[] => (jar === "amber" ? KNOB : CORK);

/** A jar's body, open; its lid; and the two as one, shut. Each has the dark edge. */
export const jarBody = (jar: Jar): HTMLCanvasElement => kept(`body ${jar}`, () => pic(BODIES[jar]));
export const jarLid = (jar: Jar): HTMLCanvasElement => kept(`lid ${jar}`, () => pic(lidRows(jar)));
export const jarShut = (jar: Jar): HTMLCanvasElement =>
  kept(`shut ${jar}`, () => pic([...lidRows(jar), ...BODIES[jar]]));

const isJar = (item: Item): item is Jar => item === "clay" || item === "glass" || item === "amber";
export const itemPic = (item: Item): HTMLCanvasElement =>
  isJar(item) ? jarShut(item) : kept(item, () => pic(item === "sap" ? SAP : HONEY));

export const dockPic = (name: DockPicture): HTMLCanvasElement => kept(`dock ${name}`, () => pic(DOCK[name]));
